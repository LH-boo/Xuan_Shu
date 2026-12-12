import asyncio
from datetime import datetime

import httpx
from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import decrypt_secret
from app.db.session import SessionLocal
from app.models.task import Task, TaskEvent
from app.models.user import User
from app.repositories.agent_repository import AgentRepository
from app.repositories.provider_repository import ProviderRepository
from app.repositories.task_repository import TaskRepository
from app.schemas.task import TaskCreate
from app.services.agent_service import build_system_prompt

TERMINAL_STATUSES = ("completed", "failed")

# 持有后台任务引用，避免被垃圾回收
_running: set[asyncio.Task] = set()


class TaskService:
    """Agent 任务的创建、查询与调度，按当前用户隔离。"""

    def __init__(self, db: AsyncSession) -> None:
        self.tasks = TaskRepository(db)
        self.agents = AgentRepository(db)
        self.providers = ProviderRepository(db)

    async def list_tasks(
        self, user: User, status_filter: str | None = None, limit: int = 100
    ) -> list[Task]:
        return await self.tasks.list_by_user(user.id, status=status_filter, limit=limit)

    async def get_or_404(self, user: User, task_id: int) -> Task:
        task = await self.tasks.get(task_id)
        if task is None or task.user_id != user.id:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "任务不存在")
        return task

    async def create_task(self, user: User, payload: TaskCreate) -> Task:
        agent = await self.agents.get(payload.agent_id)
        if agent is None or agent.user_id != user.id:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Agent 不存在")
        if not agent.enabled:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Agent 已停用")
        if agent.model_id is None:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Agent 未绑定模型，请先配置默认模型")

        model = await self.providers.get_model(agent.model_id)
        if model is None or not model.enabled:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Agent 绑定的模型不存在或已停用")
        if model.provider is None or not model.provider.enabled:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "模型所属服务商不可用")

        title = payload.title.strip()
        if not title:
            first_line = payload.input.strip().splitlines()[0]
            title = first_line[:30]

        task = await self.tasks.create(
            Task(
                user_id=user.id,
                agent_id=agent.id,
                title=title,
                input=payload.input,
                status="pending",
            )
        )
        background = asyncio.create_task(run_task(task.id))
        _running.add(background)
        background.add_done_callback(_running.discard)
        return task

    async def delete_task(self, user: User, task_id: int) -> None:
        task = await self.get_or_404(user, task_id)
        if task.status not in TERMINAL_STATUSES:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "任务执行中，无法删除")
        await self.tasks.delete(task)


async def _fail(tasks: TaskRepository, task: Task, message: str) -> None:
    task.status = "failed"
    task.error = message[:1000]
    task.finished_at = datetime.now()
    await tasks.save(task)
    await tasks.add_event(TaskEvent(task_id=task.id, type="error", message=message))
    await tasks.add_event(
        TaskEvent(
            task_id=task.id,
            type="status",
            message="任务失败",
            payload={"node": "error", "status": "failed"},
        )
    )


async def run_task(task_id: int) -> None:
    """后台执行一次 Agent 任务：组装系统提示词与输入，调用模型并落库结果。"""
    async with SessionLocal() as db:
        tasks = TaskRepository(db)
        task = await tasks.get(task_id)
        if task is None or task.status != "pending":
            return

        task.status = "running"
        task.started_at = datetime.now()
        await tasks.save(task)
        await tasks.add_event(
            TaskEvent(
                task_id=task.id,
                type="status",
                message="任务开始执行",
                payload={"node": "input", "status": "running"},
            )
        )

        agent = await AgentRepository(db).get(task.agent_id)
        if agent is None:
            await _fail(tasks, task, "Agent 不存在")
            return

        model = (
            await ProviderRepository(db).get_model(agent.model_id)
            if agent.model_id is not None
            else None
        )
        if (
            model is None
            or not model.enabled
            or model.provider is None
            or not model.provider.enabled
        ):
            await _fail(tasks, task, "Agent 绑定的模型不可用")
            return

        messages: list[dict[str, str]] = []
        system_prompt = build_system_prompt(agent)
        if system_prompt:
            messages.append({"role": "system", "content": system_prompt})
        messages.append({"role": "user", "content": task.input})

        await tasks.add_event(
            TaskEvent(
                task_id=task.id,
                type="status",
                message="调用模型",
                payload={"node": "model", "model": model.model_name},
            )
        )

        url = model.provider.base_url.rstrip("/") + "/chat/completions"
        headers = {"Content-Type": "application/json"}
        api_key = decrypt_secret(model.provider.api_key_encrypted)
        if api_key:
            headers["Authorization"] = f"Bearer {api_key}"
        body = {
            "model": model.model_name,
            "messages": messages,
            "temperature": model.default_temperature,
            "stream": False,
        }
        timeout = httpx.Timeout(connect=10.0, read=300.0, write=30.0, pool=10.0)

        try:
            async with httpx.AsyncClient(timeout=timeout) as client:
                response = await client.post(url, json=body, headers=headers)
        except httpx.HTTPError as exc:
            await _fail(tasks, task, f"请求模型服务失败：{exc}")
            return

        if response.status_code >= 400:
            raw = response.text[:300]
            await _fail(tasks, task, f"模型服务返回 {response.status_code}：{raw}")
            return

        try:
            data = response.json()
            content = (data["choices"][0]["message"]["content"] or "").strip()
            usage = data.get("usage")
        except (ValueError, KeyError, IndexError, TypeError):
            await _fail(tasks, task, "模型返回格式异常")
            return

        if not content:
            await _fail(tasks, task, "模型未返回内容")
            return

        task.status = "completed"
        task.result = content
        task.finished_at = datetime.now()
        await tasks.save(task)
        await tasks.add_event(
            TaskEvent(
                task_id=task.id,
                type="answer",
                message="模型输出完成",
                payload={"usage": usage} if usage else None,
            )
        )
        await tasks.add_event(
            TaskEvent(
                task_id=task.id,
                type="status",
                message="任务已完成",
                payload={"node": "answer", "status": "completed"},
            )
        )
