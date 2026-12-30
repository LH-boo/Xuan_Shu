import yaml
from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.skill import Skill
from app.models.user import User
from app.repositories.skill_repository import SkillRepository
from app.schemas.skill import SkillCreate, SkillUpdate


def preview_document(text: str) -> SkillCreate:
    """Parse text only. File paths and scripts in the document are never opened."""
    lines = text.lstrip("\ufeff").splitlines()
    try:
        if not lines or lines[0].strip() != "---":
            raise ValueError
        end = lines.index("---", 1)
        header = "\n".join(lines[1:end])
        if len(header) > 4000 or any(isinstance(event, yaml.events.AliasEvent)
                                     for event in yaml.parse(header, Loader=yaml.SafeLoader)):
            raise ValueError
        fields = yaml.safe_load(header)
        if not isinstance(fields, dict):
            raise ValueError
        keywords = fields.get("keywords", "")
        if isinstance(keywords, list):
            keywords = ",".join(keywords)
        content = "\n".join(lines[end + 1:]).strip()
        if not content:
            raise ValueError
        return SkillCreate(name=fields.get("name"), description=fields.get("description", ""),
                           content=content, keywords=keywords)
    except (ValueError, TypeError, yaml.YAMLError, RecursionError) as exc:
        raise HTTPException(400, "请检查 SKILL.md 的 YAML 头部、name、触发词和正文，正文须为 1 至 20000 字。") from exc


class SkillService:
    """技能条目的增删改查，按当前用户隔离。"""

    def __init__(self, db: AsyncSession) -> None:
        self.skills = SkillRepository(db)

    async def list_skills(self, user: User) -> list[Skill]:
        return await self.skills.list_by_user(user.id)

    async def get_or_404(self, user: User, skill_id: int) -> Skill:
        skill = await self.skills.get(skill_id)
        if skill is None or skill.user_id != user.id:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "技能不存在")
        return skill

    async def _ensure_name_available(
        self, user: User, name: str, exclude_id: int | None = None
    ) -> None:
        exists = await self.skills.get_by_name(user.id, name)
        if exists is not None and exists.id != exclude_id:
            raise HTTPException(status.HTTP_409_CONFLICT, "已存在同名技能")

    @staticmethod
    def _validate_content(enabled: bool, content: str) -> None:
        if enabled is None or content is None:
            raise HTTPException(400, "技能状态和内容不能为 null")
        if enabled and not content.strip():
            raise HTTPException(400, "请填写技能内容后再启用，或关闭启用以保存草稿")

    async def create_skill(self, user: User, payload: SkillCreate) -> Skill:
        self._validate_content(payload.enabled, payload.content)
        await self._ensure_name_available(user, payload.name)
        return await self.skills.create(
            Skill(
                user_id=user.id,
                name=payload.name,
                description=payload.description,
                content=payload.content,
                keywords=payload.keywords,
                enabled=payload.enabled,
            )
        )

    async def update_skill(
        self, user: User, skill_id: int, payload: SkillUpdate
    ) -> Skill:
        skill = await self.get_or_404(user, skill_id)
        data = payload.model_dump(exclude_unset=True)
        self._validate_content(data.get("enabled", skill.enabled), data.get("content", skill.content))
        if "name" in data and data["name"] != skill.name:
            await self._ensure_name_available(user, data["name"], exclude_id=skill.id)
        for field, value in data.items():
            setattr(skill, field, value)
        return await self.skills.save(skill)

    async def delete_skill(self, user: User, skill_id: int) -> None:
        skill = await self.get_or_404(user, skill_id)
        await self.skills.delete(skill)
