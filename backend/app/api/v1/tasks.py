import asyncio
import json
from collections.abc import AsyncIterator
from typing import Literal

from fastapi import APIRouter, Depends, Query, status
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.db.session import SessionLocal, get_db
from app.models.user import User
from app.repositories.task_repository import TaskRepository
from app.schemas.task import TaskCreate, TaskOut
from app.services.task_service import TERMINAL_STATUSES, TaskService

router = APIRouter(prefix="/tasks", tags=["tasks"])

TaskStatus = Literal["pending", "running", "completed", "failed"]


def _sse(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


async def _stream_events(task_id: int) -> AsyncIterator[str]:
    """轮询任务事件表，按事件类型推送；任务结束或超时后关闭。"""
    last_id = 0
    for _ in range(620):
        async with SessionLocal() as db:
            repo = TaskRepository(db)
            task = await repo.get(task_id)
            if task is None:
                yield _sse("error", {"detail": "任务不存在"})
                return
            events = await repo.list_events(task_id, after_id=last_id)
            for event in events:
                last_id = event.id
                yield _sse(
                    event.type,
                    {
                        "id": event.id,
                        "message": event.message,
                        "payload": event.payload,
                        "created_at": event.created_at.isoformat(),
                    },
                )
            if task.status in TERMINAL_STATUSES:
                yield _sse(
                    "done",
                    {
                        "task_id": task.id,
                        "status": task.status,
                        "result": task.result,
                        "error": task.error,
                    },
                )
                return
        await asyncio.sleep(0.5)
    yield _sse("error", {"detail": "等待任务超时"})


@router.get("", response_model=list[TaskOut])
async def list_tasks(
    status_filter: TaskStatus | None = Query(default=None, alias="status"),
    limit: int = Query(default=100, ge=1, le=200),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[TaskOut]:
    tasks = await TaskService(db).list_tasks(user, status_filter=status_filter, limit=limit)
    return [TaskOut.model_validate(task) for task in tasks]


@router.post("", response_model=TaskOut, status_code=status.HTTP_202_ACCEPTED)
async def create_task(
    payload: TaskCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> TaskOut:
    task = await TaskService(db).create_task(user, payload)
    return TaskOut.model_validate(task)


@router.get("/{task_id}", response_model=TaskOut)
async def get_task(
    task_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> TaskOut:
    task = await TaskService(db).get_or_404(user, task_id)
    return TaskOut.model_validate(task)


@router.get("/{task_id}/events")
async def stream_task_events(
    task_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> StreamingResponse:
    """SSE 任务日志：event 为 status / answer / error，结束时推送 done。"""
    await TaskService(db).get_or_404(user, task_id)
    return StreamingResponse(
        _stream_events(task_id),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.delete("/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_task(
    task_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    await TaskService(db).delete_task(user, task_id)
