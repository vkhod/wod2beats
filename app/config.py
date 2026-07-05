from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # Anthropic
    anthropic_api_key: str
    curator_model: str = "claude-haiku-4-5-20251001"

    # Google / YouTube
    google_client_id: str
    google_client_secret: str
    # Production values live in the server .env, not here.
    google_oauth_redirect: str = "http://localhost:8232/api/youtube/callback"
    frontend_url: str = "http://localhost:8231"

    # Cognito
    cognito_region: str = "eu-central-1"
    cognito_user_pool_id: str = ""
    cognito_app_client_id: str = ""

    # Access control
    allowed_emails: str = ""
    app_password: str = ""
    app_api_key: str = ""
    allowed_origins: str = "http://localhost:5173"

    # App
    target_region: str = "IL"
    db_path: str = "./wod2beats.db"

    @property
    def allowed_email_set(self) -> set[str]:
        return {e.strip().lower() for e in self.allowed_emails.split(",") if e.strip()}

    @property
    def allowed_origin_list(self) -> list[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]


settings = Settings()
