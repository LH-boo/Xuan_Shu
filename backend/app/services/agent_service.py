from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from sqlalchemy import select
from app.models.agent import Agent
from app.models.mcp import McpTool, McpServer
from app.models.skill import Skill
from app.models.user import User
from app.repositories.agent_repository import AgentRepository
from app.repositories.provider_repository import ProviderRepository
from app.repositories.skill_repository import SkillRepository
from app.schemas.agent import AgentCreate, AgentUpdate


def build_system_prompt(agent: Agent, text: str) -> tuple[str, list[str]]:
    """Return both the model prompt and the names actually included in this turn."""
    parts: list[str] = []
    loaded = []
    query = text.lower()
    if agent.system_prompt.strip():
        parts.append(agent.system_prompt.strip())
    for skill in agent.skills:
        if skill.user_id != agent.user_id or not skill.enabled or not skill.content.strip():
            continue
        if skill.keywords and not any(word.lower() in query for word in skill.keywords.split(",")):
            continue
        loaded.append(skill.name)
        parts.append(f"[技能：{skill.name}]\n{skill.content.strip()}")
    return "\n\n".join(parts), loaded


class AgentService:
    """Agent 配置的增删改查，按当前用户隔离。"""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.agents = AgentRepository(db)
        self.providers = ProviderRepository(db)
        self.skills = SkillRepository(db)

    async def list_agents(self, user: User) -> list[Agent]:
        return await self.agents.list_by_user(user.id)

    async def get_or_404(self, user: User, agent_id: int) -> Agent:
        agent = await self.agents.get(agent_id)
        if agent is None or agent.user_id != user.id:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Agent 不存在")
        return agent

    async def _ensure_name_available(
        self, user: User, name: str, exclude_id: int | None = None
    ) -> None:
        exists = await self.agents.get_by_name(user.id, name)
        if exists is not None and exists.id != exclude_id:
            raise HTTPException(status.HTTP_409_CONFLICT, "已存在同名 Agent")

    async def _ensure_model(self, model_id: int | None) -> None:
        if model_id is None:
            return
        model = await self.providers.get_model(model_id)
        if model is None or not model.enabled or not model.provider or not model.provider.enabled:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "所选模型不存在或已停用")

    async def _resolve_skills(self, user: User, skill_ids: list[int]) -> list[Skill]:
        unique = list(dict.fromkeys(skill_ids))
        skills = await self.skills.get_many(user.id, unique)
        found = {skill.id for skill in skills}
        missing = [skill_id for skill_id in unique if skill_id not in found]
        if missing:
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                f"技能不存在：{', '.join(str(skill_id) for skill_id in missing)}",
            )
        return skills

    async def _resolve_tools(self, user: User, ids: list[int]) -> list[McpTool]:
        if not ids:
            return []
        tools = list(await self.db.scalars(
            select(McpTool).join(McpServer).where(
                McpServer.user_id == user.id, McpTool.id.in_(ids),
                McpTool.enabled.is_(True), McpServer.enabled.is_(True))))
        if len(tools) != len(set(ids)):
            raise HTTPException(400, "工具不存在、未授权或已停用，请刷新后重新选择")
        return tools

    @staticmethod
    def _check_skill_limit(skill_ids: list[int], limit: int | None) -> None:
        if limit is not None and len(set(skill_ids)) > limit:
            raise HTTPException(400, f"该 Agent 最多可绑定 {limit} 个技能，请减少选择或调高上限")

    async def create_agent(self, user: User, payload: AgentCreate) -> Agent:
        self._check_skill_limit(payload.skill_ids, payload.skill_limit)
        await self._ensure_name_available(user, payload.name)
        await self._ensure_model(payload.model_id)
        skills = await self._resolve_skills(user, payload.skill_ids)
        agent = Agent(
            user_id=user.id,
            name=payload.name,
            description=payload.description,
            system_prompt=payload.system_prompt,
            model_id=payload.model_id,
            enabled=payload.enabled,
            skill_limit=payload.skill_limit,
        )
        agent.tools = await self._resolve_tools(user, payload.tool_ids)
        agent.skills = skills
        return await self.agents.create(agent)

    async def update_agent(
        self, user: User, agent_id: int, payload: AgentUpdate
    ) -> Agent:
        agent = await self.get_or_404(user, agent_id)
        data = payload.model_dump(exclude_unset=True)
        self._check_skill_limit(
            data.get("skill_ids", agent.skill_ids) or [],
            data.get("skill_limit", agent.skill_limit),
        )

        if "name" in data and data["name"] != agent.name:
            await self._ensure_name_available(user, data["name"], exclude_id=agent.id)
        if "model_id" in data:
            await self._ensure_model(data["model_id"])
        if "tool_ids" in data:
            agent.tools = await self._resolve_tools(user, data.pop("tool_ids") or [])
        if "skill_ids" in data:
            skill_ids = data.pop("skill_ids") or []
            agent.skills = await self._resolve_skills(user, skill_ids)

        for field, value in data.items():
            setattr(agent, field, value)
        return await self.agents.save(agent)

    async def delete_agent(self, user: User, agent_id: int) -> None:
        agent = await self.get_or_404(user, agent_id)
        if await self.agents.has_tasks(agent.id):
            raise HTTPException(409, "该 Agent 仍有关联任务。可先停用以保留任务记录，或清理关联任务后再删除。")
        await self.agents.delete(agent)
