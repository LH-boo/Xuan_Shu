from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator


class ConversationCreate(BaseModel):
    title: str = Field(default="新会话", max_length=255)
    model_id: int | None = None
    agent_id: int | None = None


class ConversationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    model_id: int | None
    agent_id: int | None
    created_at: datetime
    updated_at: datetime


class ConversationUpdate(BaseModel):
    title: str = Field(min_length=1, max_length=255)

    @field_validator("title")
    @classmethod
    def _strip_title(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("会话标题不能为空")
        return value


class MessageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    role: str
    content: str
    token_usage: dict | None = None
    created_at: datetime


class ChatStreamRequest(BaseModel):
    conversation_id: int | None = None
    model_id: int | None = None
    agent_id: int | None = None
    content: str = Field(min_length=1, max_length=32000)
