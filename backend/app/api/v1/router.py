from fastapi import APIRouter

from app.api.v1 import (
    agents,
    auth,
    chat,
    dashboard,
    mcp,
    memory,
    models,
    skills,
    tasks,
    users,
    workspace,
)

api_router = APIRouter()
api_router.include_router(auth.router)
api_router.include_router(users.router)
api_router.include_router(models.router)
api_router.include_router(chat.router)
api_router.include_router(agents.router)
api_router.include_router(skills.router)
api_router.include_router(mcp.router)
api_router.include_router(memory.router)
api_router.include_router(workspace.router)
api_router.include_router(tasks.router)
api_router.include_router(dashboard.router)
