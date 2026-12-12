from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.task import Task, TaskEvent


class TaskRepository:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def list_by_user(
        self, user_id: int, status: str | None = None, limit: int = 100
    ) -> list[Task]:
        stmt = select(Task).where(Task.user_id == user_id)
        if status:
            stmt = stmt.where(Task.status == status)
        result = await self.db.execute(stmt.order_by(Task.id.desc()).limit(limit))
        return list(result.scalars().all())

    async def get(self, task_id: int) -> Task | None:
        return await self.db.get(Task, task_id)

    async def create(self, task: Task) -> Task:
        self.db.add(task)
        await self.db.commit()
        await self.db.refresh(task)
        return task

    async def save(self, task: Task) -> Task:
        await self.db.commit()
        await self.db.refresh(task)
        return task

    async def delete(self, task: Task) -> None:
        await self.db.execute(
            TaskEvent.__table__.delete().where(TaskEvent.task_id == task.id)
        )
        await self.db.delete(task)
        await self.db.commit()

    async def add_event(self, event: TaskEvent) -> TaskEvent:
        self.db.add(event)
        await self.db.commit()
        await self.db.refresh(event)
        return event

    async def list_events(self, task_id: int, after_id: int = 0) -> list[TaskEvent]:
        result = await self.db.execute(
            select(TaskEvent)
            .where(TaskEvent.task_id == task_id, TaskEvent.id > after_id)
            .order_by(TaskEvent.id)
        )
        return list(result.scalars().all())
