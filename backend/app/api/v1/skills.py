from fastapi import APIRouter, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.schemas.skill import SkillCreate, SkillDocument, SkillOut, SkillUpdate
from app.services.skill_service import SkillService, preview_document

router = APIRouter(prefix="/skills", tags=["skills"])


@router.post("/import-preview", response_model=SkillCreate)
def import_preview(payload: SkillDocument, user: User = Depends(get_current_user)) -> SkillCreate:
    return preview_document(payload.text)


@router.get("", response_model=list[SkillOut])
async def list_skills(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[SkillOut]:
    skills = await SkillService(db).list_skills(user)
    return [SkillOut.model_validate(skill) for skill in skills]


@router.post("", response_model=SkillOut, status_code=status.HTTP_201_CREATED)
async def create_skill(
    payload: SkillCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SkillOut:
    skill = await SkillService(db).create_skill(user, payload)
    return SkillOut.model_validate(skill)


@router.get("/{skill_id}", response_model=SkillOut)
async def get_skill(
    skill_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SkillOut:
    skill = await SkillService(db).get_or_404(user, skill_id)
    return SkillOut.model_validate(skill)


@router.patch("/{skill_id}", response_model=SkillOut)
async def update_skill(
    skill_id: int,
    payload: SkillUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SkillOut:
    skill = await SkillService(db).update_skill(user, skill_id, payload)
    return SkillOut.model_validate(skill)


@router.delete("/{skill_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_skill(
    skill_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    await SkillService(db).delete_skill(user, skill_id)
