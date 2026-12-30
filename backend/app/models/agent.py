from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.session import Base
from app.models.skill import Skill, agent_skills


from sqlalchemy import Table, Column
from app.models.mcp import McpTool

agent_tools = Table(
    "agent_mcp_tools", Base.metadata,
    Column("agent_id", ForeignKey("agents.id", ondelete="CASCADE"), primary_key=True),
    Column("tool_id", ForeignKey("mcp_tools.id", ondelete="CASCADE"), primary_key=True),
)


class Agent(Base):
    tools: Mapped[list[McpTool]] = relationship(
        secondary=agent_tools, lazy="selectin", order_by=McpTool.id
    )

    @property
    def tool_ids(self) -> list[int]:
        return [tool.id for tool in self.tools]

    __tablename__ = "agents"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    name: Mapped[str] = mapped_column(String(100))
    description: Mapped[str] = mapped_column(String(500), default="")
    system_prompt: Mapped[str] = mapped_column(Text, default="")
    model_id: Mapped[int | None] = mapped_column(ForeignKey("models.id"), nullable=True)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    skill_limit: Mapped[int | None] = mapped_column(nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), onupdate=func.now()
    )

    skills: Mapped[list[Skill]] = relationship(
        secondary=agent_skills, order_by=Skill.id
    )

    @property
    def skill_ids(self) -> list[int]:
        return [skill.id for skill in self.skills]
