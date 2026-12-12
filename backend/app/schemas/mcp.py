from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


class McpServerCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    transport: Literal["http", "stdio"] = "http"
    url: str = Field(default="", max_length=500)
    command: str = Field(default="", max_length=500)
    args: list[str] = Field(default_factory=list)
    enabled: bool = True

    @field_validator("name")
    @classmethod
    def _strip_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Server 名称不能为空")
        return value


class McpServerUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    transport: Literal["http", "stdio"] | None = None
    url: str | None = Field(default=None, max_length=500)
    command: str | None = Field(default=None, max_length=500)
    args: list[str] | None = None
    enabled: bool | None = None


class McpToolOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    description: str
    input_schema: dict | None
    enabled: bool


class McpToolUpdate(BaseModel):
    enabled: bool


class McpServerOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    transport: str
    url: str
    command: str
    args: list[str] = Field(default_factory=list)
    enabled: bool
    status: str
    last_error: str
    created_at: datetime
    updated_at: datetime
    tools: list[McpToolOut] = Field(default_factory=list)


class McpToolCallRequest(BaseModel):
    arguments: dict = Field(default_factory=dict)


class McpToolCallResult(BaseModel):
    ok: bool
    duration_ms: int
    result: dict | None = None
    error: str = ""


class McpCallLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    server_id: int
    tool_name: str
    arguments: dict | None
    status: str
    error: str
    duration_ms: int
    created_at: datetime
