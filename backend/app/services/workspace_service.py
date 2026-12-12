from pathlib import Path

from fastapi import HTTPException, status

from app.core.config import settings
from app.schemas.workspace import WorkspaceEntry, WorkspaceFile, WorkspaceTree

# 单文件预览上限，避免把大文件读入内存
MAX_FILE_SIZE = 512 * 1024


class WorkspaceService:
    """受限目录内的文件浏览与文本读取。"""

    def __init__(self) -> None:
        if settings.workspace_root:
            root = Path(settings.workspace_root).expanduser()
        else:
            # backend/app/services -> 项目根目录
            root = Path(__file__).resolve().parents[3]
        self.root = root.resolve()

    def _resolve(self, relative: str | None) -> Path:
        raw = (relative or "").strip().replace("\\", "/").lstrip("/")
        target = (self.root / raw).resolve() if raw else self.root
        if target != self.root and self.root not in target.parents:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "路径超出工作区范围")
        return target

    def _relative(self, path: Path) -> str:
        return "" if path == self.root else path.relative_to(self.root).as_posix()

    def list_tree(self, relative: str | None = None) -> WorkspaceTree:
        target = self._resolve(relative)
        if not target.exists():
            raise HTTPException(status.HTTP_404_NOT_FOUND, "路径不存在")
        if not target.is_dir():
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "目标不是目录")

        entries: list[WorkspaceEntry] = []
        for child in sorted(
            target.iterdir(), key=lambda item: (not item.is_dir(), item.name.lower())
        ):
            try:
                resolved = child.resolve()
                if resolved != self.root and self.root not in resolved.parents:
                    continue
                is_dir = child.is_dir()
                size = 0 if is_dir else child.stat().st_size
            except OSError:
                continue
            entries.append(
                WorkspaceEntry(
                    name=child.name,
                    path=self._relative(child),
                    type="dir" if is_dir else "file",
                    size=size,
                )
            )
        return WorkspaceTree(path=self._relative(target), entries=entries)

    def read_file(self, relative: str | None) -> WorkspaceFile:
        if not relative or not relative.strip():
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "缺少文件路径")
        target = self._resolve(relative)
        if not target.exists():
            raise HTTPException(status.HTTP_404_NOT_FOUND, "文件不存在")
        if target.is_dir():
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "目标不是文件")

        size = target.stat().st_size
        if size > MAX_FILE_SIZE:
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                f"文件超过 {MAX_FILE_SIZE // 1024}KB，暂不支持预览",
            )
        try:
            content = target.read_text(encoding="utf-8")
        except (UnicodeDecodeError, OSError):
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST, "无法以文本方式读取该文件"
            )
        return WorkspaceFile(path=self._relative(target), size=size, content=content)
