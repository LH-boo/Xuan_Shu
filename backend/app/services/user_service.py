from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password, verify_password
from app.models.user import User
from app.repositories.user_repository import UserRepository
from app.schemas.user import (
    AdminPasswordReset,
    AdminUserUpdate,
    PasswordChange,
    ProfileUpdate,
    UserPage,
    UserOut,
)


class UserService:
    """用户资料、密码与管理员侧的用户管理。"""

    def __init__(self, db: AsyncSession) -> None:
        self.users = UserRepository(db)

    async def list_users(
        self,
        *,
        keyword: str | None = None,
        role: str | None = None,
        status: int | None = None,
        page: int = 1,
        page_size: int = 20,
    ) -> UserPage:
        offset = (page - 1) * page_size
        items = await self.users.list_users(
            keyword=keyword, role=role, status=status, offset=offset, limit=page_size
        )
        total = await self.users.count_users(keyword=keyword, role=role, status=status)
        return UserPage(total=total, items=[UserOut.model_validate(user) for user in items])

    async def get_or_404(self, user_id: int) -> User:
        user = await self.users.get_by_id(user_id)
        if user is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "用户不存在")
        return user

    async def update_profile(self, user: User, payload: ProfileUpdate) -> User:
        if payload.username is not None and payload.username != user.username:
            exists = await self.users.get_by_username(payload.username)
            if exists is not None:
                raise HTTPException(status.HTTP_409_CONFLICT, "用户名已存在")
            user.username = payload.username

        if payload.email is not None:
            email = str(payload.email)
            if email != user.email:
                exists = await self.users.get_by_email(email)
                if exists is not None:
                    raise HTTPException(status.HTTP_409_CONFLICT, "邮箱已被注册")
                user.email = email

        return await self.users.save(user)

    async def change_password(self, user: User, payload: PasswordChange) -> None:
        if not verify_password(payload.old_password, user.password_hash):
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "原密码不正确")
        if verify_password(payload.new_password, user.password_hash):
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "新密码不能与原密码相同")
        user.password_hash = hash_password(payload.new_password)
        await self.users.save(user)

    async def admin_update(
        self, actor: User, target: User, payload: AdminUserUpdate
    ) -> User:
        if target.id == actor.id:
            if payload.role is not None and payload.role != target.role:
                raise HTTPException(status.HTTP_400_BAD_REQUEST, "不能修改自己的角色")
            if payload.status is not None and payload.status != target.status:
                raise HTTPException(status.HTTP_400_BAD_REQUEST, "不能修改自己的启用状态")

        if payload.username is not None and payload.username != target.username:
            exists = await self.users.get_by_username(payload.username)
            if exists is not None:
                raise HTTPException(status.HTTP_409_CONFLICT, "用户名已存在")
            target.username = payload.username

        if payload.email is not None:
            email = str(payload.email)
            if email != target.email:
                exists = await self.users.get_by_email(email)
                if exists is not None:
                    raise HTTPException(status.HTTP_409_CONFLICT, "邮箱已被注册")
                target.email = email

        demoting = (
            payload.role is not None and payload.role != "admin" and target.role == "admin"
        )
        if demoting and await self.users.count_admins() <= 1:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "至少要保留一名管理员")

        disabling = (
            payload.status == 0 and target.status == 1 and target.role == "admin"
        )
        if disabling and await self.users.count_admins(active_only=True) <= 1:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "至少要保留一名启用的管理员")

        if payload.role is not None:
            target.role = payload.role
        if payload.status is not None:
            target.status = payload.status

        return await self.users.save(target)

    async def reset_password(self, target: User, payload: AdminPasswordReset) -> None:
        target.password_hash = hash_password(payload.new_password)
        await self.users.save(target)

    async def delete_user(self, actor: User, target: User) -> None:
        if target.id == actor.id:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "不能删除自己的账号")
        if target.role == "admin" and await self.users.count_admins() <= 1:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "至少要保留一名管理员")
        await self.users.delete(target)
