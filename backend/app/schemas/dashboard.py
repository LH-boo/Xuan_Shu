from pydantic import BaseModel


class DashboardStats(BaseModel):
    providers: int
    models: int
    conversations: int
    messages: int
    agents: int
    skills: int
    memories: int
    mcp_servers: int
    mcp_tools: int
    pending_tasks: int = 0
    running_tasks: int = 0
    completed_tasks: int = 0
    failed_tasks: int = 0
