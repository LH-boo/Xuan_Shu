from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import create_access_token, hash_password, verify_password
from app.models.user import User
from app.repositories.user_repository import UserRepository
from app.schemas.auth import LoginRequest, RegisterRequest


class AuthService:
    def __init__(self, db: AsyncSession) -> None:
        self.users = UserRepository(db)

    async def register(self, payload: RegisterRequest) -> User:
        if await self.users.get_by_username(payload.username):
            raise HTTPException(status.HTTP_409_CONFLICT, "用户名已存在")
        if await self.users.get_by_email(payload.email):
            raise HTTPException(status.HTTP_409_CONFLICT, "邮箱已被注册")

        # 首个注册用户自动成为管理员，避免系统没有可用管理员
        role = "admin" if await self.users.count() == 0 else "user"
        user = User(
            username=payload.username,
            email=payload.email,
            password_hash=hash_password(payload.password),
            role=role,
        )
        return await self.users.create(user)

    async def login(self, payload: LoginRequest) -> str:
        user = await self.users.get_by_username(payload.username)
        if not user or not verify_password(payload.password, user.password_hash):
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "用户名或密码错误")
        if not user.status:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "账号已被禁用")
        return create_access_token(str(user.id))
