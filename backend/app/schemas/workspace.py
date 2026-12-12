from typing import Literal

from pydantic import BaseModel


class WorkspaceEntry(BaseModel):
    name: str
    path: str
    type: Literal["dir", "file"]
    size: int = 0


class WorkspaceTree(BaseModel):
    path: str
    entries: list[WorkspaceEntry]


class WorkspaceFile(BaseModel):
    path: str
    size: int
    content: str
