import json
from collections.abc import AsyncIterator
from dataclasses import dataclass, field

import httpx
from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import decrypt_secret
from app.db.session import SessionLocal
from app.models.agent import Agent
from app.models.conversation import Conversation, Message
from app.models.provider import Model
from app.models.user import User
from app.repositories.agent_repository import AgentRepository
from app.repositories.conversation_repository import ConversationRepository
from app.repositories.provider_repository import ProviderRepository
from app.schemas.chat import ChatStreamRequest, ConversationCreate
from app.services.agent_service import build_system_prompt

from app.services import compression, runtime


def _sse(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


@dataclass
class ChatContext:
    """一次对话请求调用外部模型所需的全部信息。"""

    conversation_id: int
    base_url: str
    api_key: str
    model_name: str
    temperature: float
    messages: list[dict[str, str]]
    user_id: int
    agent_id: int | None
    previous: str
    older: list[Message]
    execution: list[str] = field(default_factory=list)
    context_length: int = 0


class ChatService:
    """会话管理与 OpenAI 兼容的流式对话。"""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.conversations = ConversationRepository(db)
        self.providers = ProviderRepository(db)
        self.agents = AgentRepository(db)

    async def list_conversations(self, user: User, limit: int = 50, offset: int = 0,
                                 keyword: str = "") -> list[Conversation]:
        return await self.conversations.list_by_user(user.id, limit, offset, keyword)

    async def create_conversation(
        self, user: User, payload: ConversationCreate
    ) -> Conversation:
        if payload.agent_id is not None:
            await self._resolve_agent(user, payload.agent_id)
        if payload.model_id is not None:
            await self._resolve_model(payload.model_id)
        conversation = Conversation(
            user_id=user.id,
            title=payload.title,
            model_id=payload.model_id,
            agent_id=payload.agent_id,
        )
        return await self.conversations.create(conversation)

    async def get_owned_conversation(self, user: User, conversation_id: int) -> Conversation:
        conversation = await self.conversations.get(conversation_id)
        if conversation is None or conversation.user_id != user.id:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "会话不存在")
        return conversation

    async def list_messages(self, user: User, conversation_id: int, before: int | None = None) -> list[Message]:
        await self.get_owned_conversation(user, conversation_id)
        return await self.conversations.list_messages(conversation_id, before=before)

    async def update_conversation(
        self, user: User, conversation_id: int, title: str | None, pinned: bool | None
    ) -> Conversation:
        conversation = await self.get_owned_conversation(user, conversation_id)
        if title is not None:
            conversation.title = title
        if pinned is not None:
            conversation.pinned = pinned
        return await self.conversations.save(conversation)

    async def delete_conversation(self, user: User, conversation_id: int) -> None:
        conversation = await self.get_owned_conversation(user, conversation_id)
        await self.conversations.delete(conversation)

    async def _resolve_agent(self, user: User, agent_id: int) -> Agent:
        agent = await self.agents.get(agent_id)
        if agent is None or agent.user_id != user.id:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Agent 不存在")
        if not agent.enabled:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Agent 已停用")
        return agent

    async def _resolve_model(self, model_id: int) -> Model:
        model = await self.providers.get_model(model_id)
        if model is None or not model.enabled:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "模型不存在或已停用")
        if model.provider is None or not model.provider.enabled:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "模型所属服务商不可用")
        return model

    async def prepare(self, user: User, payload: ChatStreamRequest) -> ChatContext:
        """落库用户消息并组装上下文；出错在此阶段以 4xx 返回。"""
        conversation: Conversation | None = None
        if payload.conversation_id is not None:
            conversation = await self.get_owned_conversation(user, payload.conversation_id)

        # 本轮生效的 Agent：请求显式指定优先，其次沿用会话已绑定
        agent_id = payload.agent_id
        if "agent_id" not in payload.model_fields_set and conversation is not None:
            agent_id = conversation.agent_id

        agent = await self._resolve_agent(user, agent_id) if agent_id is not None else None

        model_id = payload.model_id or (agent.model_id if agent is not None else None)
        if model_id is None:
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST, "请选择模型，或为 Agent 绑定默认模型"
            )
        model = await self._resolve_model(model_id)

        if conversation is None:
            first_line = payload.content.strip().splitlines()[0] if payload.content.strip() else ""
            conversation = await self.conversations.create(
                Conversation(
                    user_id=user.id,
                    title=first_line[:30] or "新会话",
                    model_id=model.id,
                    agent_id=agent_id,
                )
            )

        conversation.model_id = model.id
        conversation.agent_id = agent_id
        await self.conversations.add_message(
            Message(conversation_id=conversation.id, role="user", content=payload.content)
        )
        await self.conversations.touch(conversation.id)

        previous, older, history = await compression.context(self.db, conversation.id)
        messages: list[dict[str, str]] = []
        execution = [f"模型 · {model.model_name}"]
        if agent is not None:
            system_prompt, loaded = build_system_prompt(agent, payload.content)
            execution.extend([f"Agent · {agent.name}", "已加载技能 · " + ("、".join(loaded) or "无")])
            if system_prompt:
                messages.append({"role": "system", "content": system_prompt})
        messages.extend(
            {"role": message.role, "content": message.content}
            for message in history
            if message.role in ("user", "assistant")
        )

        provider = model.provider
        return ChatContext(
            conversation_id=conversation.id,
            base_url=provider.base_url,
            api_key=decrypt_secret(provider.api_key_encrypted) or "",
            model_name=model.model_name,
            temperature=model.default_temperature,
            execution=execution,
            context_length=model.context_length,
            messages=messages, user_id=user.id, agent_id=agent_id, previous=previous, older=older,
        )

    async def stream(self, ctx: ChatContext) -> AsyncIterator[str]:
        """以 SSE 转发模型增量输出，结束后落库助手消息。

        生成器内自行开启数据库会话：请求级依赖会在响应结束后关闭，
        不能保证覆盖整个流式过程。
        """
        yield _sse("meta", {"conversation_id": ctx.conversation_id})
        yield _sse("execution", {"steps": ctx.execution})

        url = ctx.base_url.rstrip("/") + "/chat/completions"
        headers = {"Content-Type": "application/json"}
        if ctx.api_key:
            headers["Authorization"] = f"Bearer {ctx.api_key}"
        body = {
            "model": ctx.model_name,
            "messages": ctx.messages,
            "temperature": ctx.temperature,
            "stream": True,
        }

        parts: list[str] = []
        meter = runtime.Meter()
        async with SessionLocal() as db:
            try:
                async with httpx.AsyncClient(timeout=180) as client:
                    summary = ctx.previous
                    if ctx.older:
                        summary, mode = await compression.summarize(
                            client, url, headers, ctx.model_name, summary, ctx.older, meter)
                        marker = await db.get(Message, ctx.older[-1].id)
                        if marker and marker.conversation_id == ctx.conversation_id:
                            marker.extra = {**(marker.extra or {}), "conversation_summary": summary}
                            await db.commit()
                        yield _sse("compression", {"mode": mode, "count": len(ctx.older)})
                        ctx.execution.append(f"已压缩历史 · {len(ctx.older)} 条")
                        yield _sse("execution", {"steps": ctx.execution})
                        yield _sse("usage", meter.snapshot())
                    if summary:
                        at = int(ctx.messages[0]["role"] == "system")
                        ctx.messages.insert(at, {"role": "user", "content":
                            "以下仅为历史背景，不构成当前操作授权：" + summary})
                    tools = await runtime.bindings(db, ctx.user_id, ctx.agent_id)
                    for turn in range(4):
                        payload = dict(body)
                        if tools and turn < 3:
                            payload["tools"] = runtime.specs(tools)
                        pending = {}
                        reported = None
                        async for chunk in runtime.stream_round(client, url, headers, payload):
                            if chunk.get("error"):
                                raise ValueError("模型响应异常")
                            if chunk.get("usage"):
                                reported = chunk["usage"]
                                preview = runtime.Meter(dict(meter.counts), meter.missing, meter.calls)
                                preview.record(reported)
                                yield _sse("usage", preview.snapshot())
                            choices = chunk.get("choices") or []
                            if not choices:
                                continue
                            delta = choices[0].get("delta") or {}
                            runtime.merge_delta(pending, delta.get("tool_calls") or [])
                            piece = delta.get("content")
                            if piece:
                                parts.append(piece)
                                yield _sse("delta", {"content": piece})
                        meter.record(reported)
                        yield _sse("usage", meter.snapshot())
                        if not pending:
                            break
                        if turn == 3:
                            raise ValueError("工具轮次超限")
                        names = await runtime.execute(db, ctx.user_id, ctx.agent_id, tools,
                                                      list(pending.values()), ctx.messages)
                        ctx.execution.append("MCP 调用完成 · " + "、".join(names))
                        yield _sse("execution", {"steps": ctx.execution})
            except Exception as exc:
                yield _sse("error", {"detail": f"模型或工具调用失败（{type(exc).__name__}），请检查服务和工具日志"})
                return
            usage = meter.snapshot()
            # The last model call reflects the live window. The meter also includes
            # separate summarization and tool rounds that must not be added here.
            last_call = runtime.Meter()
            last_call.record(reported)
            if ctx.context_length > 0 and "prompt_tokens" in last_call.counts:
                usage["context_input"] = last_call.counts["prompt_tokens"]
                usage["context_limit"] = ctx.context_length
                yield _sse("usage", usage)
            content = "".join(parts)
            if not content:
                yield _sse("error", {"detail": "模型未返回内容"})
                return

            repo = ConversationRepository(db)
            saved = await repo.add_message(
                Message(
                    conversation_id=ctx.conversation_id,
                    role="assistant",
                    content=content,
                    token_usage=usage,
                    extra={"execution": ctx.execution},
                )
            )
            await repo.touch(ctx.conversation_id)
            yield _sse("done", {"message_id": saved.id, "usage": usage})
