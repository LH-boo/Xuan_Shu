from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator


class SkillDocument(BaseModel):
    text: str = Field(max_length=24000)


class SkillTriggers(BaseModel):
    keywords: str = Field(default="", max_length=500)

    @field_validator("keywords")
    @classmethod
    def normalize_keywords(cls, value: str) -> str:
        words = [word.strip() for word in value.replace("，", ",").split(",") if word.strip()]
        if value.strip() and not words:
            raise ValueError("请填写有效的触发词，或留空")
        return ",".join(dict.fromkeys(words))


class SkillCreate(SkillTriggers):
    name: str = Field(min_length=1, max_length=100)
    description: str = Field(default="", max_length=500)
    content: str = Field(default="", max_length=20000)
    enabled: bool = True

    @field_validator("name")
    @classmethod
    def _strip_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("技能名称不能为空")
        return value


class SkillUpdate(SkillTriggers):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    description: str | None = Field(default=None, max_length=500)
    content: str | None = Field(default=None, max_length=20000)
    enabled: bool | None = None

    @field_validator("name")
    @classmethod
    def _strip_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        if not value:
            raise ValueError("技能名称不能为空")
        return value


class SkillOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    description: str
    content: str
    keywords: str
    enabled: bool
    created_at: datetime
    updated_at: datetime
