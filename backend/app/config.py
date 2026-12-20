from functools import lru_cache
from urllib.parse import quote

from pydantic_settings import BaseSettings, SettingsConfigDict

# Every HTTP route is served under this prefix, e.g. http://localhost:8000/api/v1/health
API_PREFIX = "/api/v1"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        env_ignore_empty=True,
    )

    app_name: str = "Inour Agent API"
    debug: bool = False
    cors_origins: list[str] = ["http://localhost:5173"]
    # Insert missing agents into the agent_registry table at startup.
    sync_agent_registry: bool = True

    # Auth (session cookie)
    session_cookie_name: str = "inour_session"
    session_ttl_days: int = 30
    session_cookie_secure: bool = False

    # LLM
    llm_base_url: str
    llm_api_key: str
    llm_provider: str
    llm_model_name: str

    # Postgres
    postgres_host: str = "localhost"
    postgres_port: int = 5432
    postgres_user: str = "inour"
    postgres_password: str = "inour"
    postgres_db: str = "inour"

    # Qdrant (vector database)
    qdrant_host: str = "localhost"
    qdrant_port: int = 6333
    qdrant_api_key: str | None = None
    qdrant_https: bool = False

    # RustFS (S3-compatible object storage)
    rustfs_endpoint: str = "http://localhost:9000"
    rustfs_access_key: str = "inour"
    rustfs_secret_key: str = "inour-dev-secret"
    rustfs_bucket: str = "inour"
    rustfs_region: str = "us-east-1"

    # Langfuse (LLM tracing). Defaults match `--profile langfuse` in docker-compose.dev.yml.
    langfuse_enabled: bool = False
    langfuse_public_key: str | None = None
    langfuse_secret_key: str | None = None
    langfuse_base_url: str = "http://localhost:3000"
    langfuse_environment: str = "development"

    def postgres_url(self, scheme: str) -> str:
        user = quote(self.postgres_user, safe="")
        password = quote(self.postgres_password, safe="")
        return (
            f"{scheme}://{user}:{password}@{self.postgres_host}:{self.postgres_port}"
            f"/{self.postgres_db}"
        )

    @property
    def database_url(self) -> str:
        return self.postgres_url("postgresql+psycopg")

    @property
    def postgres_conninfo(self) -> str:
        return self.postgres_url("postgresql")


@lru_cache
def get_settings() -> Settings:
    return Settings()
