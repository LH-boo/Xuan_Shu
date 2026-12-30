from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class ModelOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    provider_id: int
    model_name: str
    display_name: str
    model_type: str
    context_length: int
    default_temperature: float
    enabled: bool


class ModelIn(BaseModel):
    model_name: str = Field(min_length=1, max_length=128)
    display_name: str = ""
    model_type: str = "chat"
    context_length: int = Field(default=0, ge=0, le=2147483647)
    default_temperature: float = 0.7


class ProviderIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    base_url: str = Field(min_length=1, max_length=500)
    protocol: str = "openai"
    api_key: str = ""
    models: list[ModelIn] = []


class ProviderUpdate(BaseModel):
    name: str | None = None
    base_url: str | None = None
    protocol: str | None = None
    api_key: str | None = None
    enabled: bool | None = None


class ModelUpdate(BaseModel):
    model_name: str | None = Field(default=None, min_length=1, max_length=128)
    display_name: str | None = Field(default=None, max_length=128)
    model_type: str | None = Field(default=None, max_length=32)
    context_length: int = Field(default=0, ge=0, le=2147483647)
    default_temperature: float | None = Field(default=None, ge=0, le=2)
    enabled: bool | None = None


class ProviderOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    base_url: str
    protocol: str
    api_key_masked: str = ""
    enabled: bool
    created_at: datetime
    models: list[ModelOut] = []


class ConnectivityTestRequest(BaseModel):
    base_url: str
    api_key: str = ""
    provider_id: int | None = None


class ConnectivityTestResult(BaseModel):
    ok: bool
    latency_ms: int
    detail: str
