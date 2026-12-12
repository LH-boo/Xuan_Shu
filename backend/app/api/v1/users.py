from typing import Literal

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_admin
from app.db.session import get_db
from app.models.user import User
from app.schemas.user import (
    AdminPasswordReset,
    AdminUserUpdate,
    PasswordChange,
    ProfileUpdate,
    UserOut,
    UserPage,
)
from app.services.user_service import UserService

router = APIRouter(prefix="/users", tags=["users"])


@router.get("/me", response_model=UserOut)
async def read_me(user: User = Depends(get_current_user)) -> UserOut:
    return UserOut.model_validate(user)


@router.patch("/me", response_model=UserOut)
async def update_me(
    payload: ProfileUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> UserOut:
    updated = await UserService(db).update_profile(user, payload)
    return UserOut.model_validate(updated)


@router.post("/me/password", status_code=status.HTTP_204_NO_CONTENT)
async def change_my_password(
    payload: PasswordChange,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    await UserService(db).change_password(user, payload)


@router.get("", response_model=UserPage, dependencies=[Depends(require_admin)])
async def list_users(
    keyword: str | None = Query(default=None, max_length=64),
    role: Literal["admin", "user"] | None = None,
    user_status: int | None = Query(default=None, ge=0, le=1, alias="status"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
) -> UserPage:
    return await UserService(db).list_users(
        keyword=keyword, role=role, status=user_status, page=page, page_size=page_size
    )


@router.get("/{user_id}", response_model=UserOut, dependencies=[Depends(require_admin)])
async def read_user(user_id: int, db: AsyncSession = Depends(get_db)) -> UserOut:
    user = await UserService(db).get_or_404(user_id)
    return UserOut.model_validate(user)


@router.patch("/{user_id}", response_model=UserOut)
async def admin_update_user(
    user_id: int,
    payload: AdminUserUpdate,
    actor: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> UserOut:
    service = UserService(db)
    target = await service.get_or_404(user_id)
    updated = await service.admin_update(actor, target, payload)
    return UserOut.model_validate(updated)


@router.post("/{user_id}/password", status_code=status.HTTP_204_NO_CONTENT)
async def admin_reset_password(
    user_id: int,
    payload: AdminPasswordReset,
    _: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> None:
    service = UserService(db)
    target = await service.get_or_404(user_id)
    await service.reset_password(target, payload)


@router.delete("/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_user(
    user_id: int,
    actor: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> None:
    service = UserService(db)
    target = await service.get_or_404(user_id)
    await service.delete_user(actor, target)
