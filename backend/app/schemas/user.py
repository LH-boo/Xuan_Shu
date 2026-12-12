from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    username: str
    email: str
    role: str
    status: int
    created_at: datetime


class UserPage(BaseModel):
    total: int
    items: list[UserOut]


class ProfileUpdate(BaseModel):
    """用户自助修改资料，仅允许改用户名与邮箱。"""

    username: str | None = Field(default=None, min_length=3, max_length=64)
    email: EmailStr | None = None


class PasswordChange(BaseModel):
    old_password: str = Field(min_length=1)
    new_password: str = Field(min_length=8, max_length=72)


class AdminUserUpdate(BaseModel):
    """管理员修改用户，可调整角色与启用状态。"""

    username: str | None = Field(default=None, min_length=3, max_length=64)
    email: EmailStr | None = None
    role: Literal["admin", "user"] | None = None
    status: Literal[0, 1] | None = None


class AdminPasswordReset(BaseModel):
    new_password: str = Field(min_length=8, max_length=72)
