from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """全局配置，全部来自环境变量或 backend/.env。"""

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "XuanShu AI"
    app_env: str = "development"
    api_prefix: str = "/api/v1"

    secret_key: str = "dev-only-secret-change-me"
    jwt_secret_key: str = "dev-only-jwt-secret-change-me"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 60 * 24

    # 本地默认使用 SQLite，Docker Compose 中通过环境变量切换为 MySQL。
    database_url: str = "sqlite+aiosqlite:///./xuanshu.db"

    redis_url: str = ""

    cors_origins: list[str] = ["http://localhost:5173", "http://127.0.0.1:5173"]

    # 输出给前端展示的默认模型，未配置时为空。
    default_model: str = ""

    # 代码工作区根目录，留空时默认使用项目根目录。
    workspace_root: str = ""


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
