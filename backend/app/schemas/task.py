from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class TaskCreate(BaseModel):
    agent_id: int
    input: str = Field(min_length=1, max_length=32000)
    title: str = Field(default="", max_length=100)


class TaskOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    agent_id: int
    title: str
    input: str
    status: str
    result: str
    error: str
    created_at: datetime
    started_at: datetime | None
    finished_at: datetime | None


class TaskEventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    type: str
    message: str
    payload: dict | None
    created_at: datetime
