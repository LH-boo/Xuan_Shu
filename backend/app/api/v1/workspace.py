from fastapi import APIRouter, Depends, Query

from app.api.deps import get_current_user
from app.schemas.workspace import WorkspaceFile, WorkspaceTree
from app.services.workspace_service import WorkspaceService

router = APIRouter(
    prefix="/workspace", tags=["workspace"], dependencies=[Depends(get_current_user)]
)


@router.get("/tree", response_model=WorkspaceTree)
async def get_tree(path: str | None = Query(default=None)) -> WorkspaceTree:
    """列出工作区某一层目录，path 为相对工作区根目录的路径。"""
    return WorkspaceService().list_tree(path)


@router.get("/file", response_model=WorkspaceFile)
async def get_file(path: str = Query(...)) -> WorkspaceFile:
    """读取工作区内的文本文件，超出大小或非文本时返回 400。"""
    return WorkspaceService().read_file(path)
