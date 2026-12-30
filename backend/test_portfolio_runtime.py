"""Run with python test_portfolio_runtime.py. No network, no persistent DB."""
import asyncio
import json
import os
from unittest.mock import patch, AsyncMock

if __name__ == "__main__":
    os.environ["DATABASE_URL"] = "sqlite+aiosqlite:///:memory:"

from app.db.session import init_db, SessionLocal, engine
from app.models import User, McpServer, McpTool, Conversation, Message
from app.services.agent_service import AgentService
from app.schemas.agent import AgentCreate, AgentUpdate
from app.services import runtime, compression
from app.services.chat_service import ChatService, ChatContext
from app.repositories.mcp_repository import McpRepository
from fastapi import HTTPException
import httpx


async def main():
    assert engine.url.database == ":memory:"
    await init_db()
    async with SessionLocal() as db:
        u = User(username="test", email="test@example.org", password_hash="test")
        db.add(u)
        await db.flush()
        tool = McpTool(name="get_stock", description="stock")
        server = McpServer(name="demo", user_id=u.id, tools=[tool])
        db.add(server)
        await db.commit()
        tid = tool.id
        service = AgentService(db)
        agent = await service.create_agent(u, AgentCreate(name="agent", tool_ids=[tid]))
        assert agent.tool_ids == [tid]
        try:
            await service._resolve_tools(User(id=u.id+1), [tid])
            raise AssertionError("ownership check")
        except HTTPException:
            pass
        await McpRepository(db).replace_tools(server, [McpTool(name="get_stock")])
        assert server.tools[0].id == tid
        convo = Conversation(user_id=u.id, title="test", agent_id=agent.id)
        db.add(convo)
        await db.flush()
        for i in range(41):
            db.add(Message(conversation_id=convo.id, role="user", content=str(i)))
        await db.commit()
        prev, older, tail = await compression.context(db, convo.id)
        assert len(older) == 21 and len(tail) == 20
        ctx = ChatContext(convo.id, "https://example.invalid", "", "mock", 0,
                          [{"role":"user","content":"40"}], u.id, agent.id, prev, older)
        ctx.context_length = 100
        usage = {"prompt_tokens":10, "completion_tokens":2, "total_tokens":12}
        def respond(request):
            body = json.loads(request.content)
            if not body["stream"]:
                return httpx.Response(200, json={"choices":[{"message":{"content":"summary"}}],"usage":usage})
            assert body["tools"][0]["function"]["name"] == f"mcp_{tid}"
            assert "summary" in body["messages"][0]["content"]
            if body["messages"][-1]["role"] == "tool":
                deltas = [{"content":"done"}]
            else:
                deltas = [{"tool_calls":[{"index":0,"id":"a","function":{"name":f"mcp_{tid}","arguments":"{"}}]},
                          {"tool_calls":[{"index":0,"function":{"arguments":"}"}}]}]
            chunks = [{"choices":[{"delta":d}]} for d in deltas]+[{"choices":[], "usage":usage}]
            return httpx.Response(200, text="".join("data: "+json.dumps(c)+"\n\n" for c in chunks)+"data: [DONE]\n\n")
        client = httpx.AsyncClient(transport=httpx.MockTransport(respond))
        with patch("httpx.AsyncClient", return_value=client), patch(
                "app.services.mcp_service._request", AsyncMock(return_value={"stock":3})) as call:
            events = [e async for e in ChatService(db).stream(ctx)]
            assert "event: done" in events[-1] and '"total_tokens": 36' in events[-1], events
            assert call.await_count == 1
            assert any("event: execution" in event and "get_stock" in event for event in events)
        db.expire_all()
        prev, older, tail = await compression.context(db, ctx.conversation_id)
        assert prev == "summary" and not older
        assert "get_stock" in tail[-1].execution[-1]
        assert tail[-1].token_usage["context_input"] == 10
        assert tail[-1].token_usage["context_limit"] == 100
        from app.api.v1.chat import read_summary
        assert await read_summary(ctx.conversation_id, await db.get(User, ctx.user_id), db) == {"summary": "summary"}
        for i in range(22):
            db.add(Message(conversation_id=ctx.conversation_id, role="user", content=str(i)))
        await db.commit()
        prev, older, tail = await compression.context(db, ctx.conversation_id)
        assert prev == "summary" and len(older) == 22 and len(tail) == 20
        tool = await db.get(McpTool, tid)
        tool.enabled = False
        await db.commit()
        assert not await runtime.bindings(db, ctx.user_id, ctx.agent_id)
        tool.enabled = True
        await db.commit()
        owner = await db.get(User, ctx.user_id)
        assert len(await runtime.bindings(db, ctx.user_id, ctx.agent_id)) == 1
        def task_response(request):
            payload = json.loads(request.content)
            if payload["messages"][-1]["role"] == "tool":
                msg = {"content": "task done"}
            else:
                msg = {"tool_calls": [{"id": "t1", "type": "function",
                        "function": {"name": f"mcp_{tid}", "arguments": "{}"}}]}
            return httpx.Response(200, json={"usage": usage, "choices": [{"message": msg}]})
        async with httpx.AsyncClient(transport=httpx.MockTransport(task_response)) as client:
            with patch("app.services.mcp_service._request", AsyncMock(return_value={"stock":3})):
                result, count = await runtime.complete(client, "https://example.invalid", {},
                    {"messages": [{"role": "user", "content": "stock"}]}, db, owner.id, ctx.agent_id)
                assert result == "task done" and count["total_tokens"] == 24

        await service.update_agent(owner, ctx.agent_id, AgentUpdate(tool_ids=[]))
        assert not await runtime.bindings(db, ctx.user_id, ctx.agent_id)
        meter = runtime.Meter()
        meter.record(None)
        assert meter.snapshot() == {"calls":1, "missing":1}
        print("OK: ownership, sync, summary, stream, MCP, usage, unbind")
    await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
