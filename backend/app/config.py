"""Runtime settings. Every value comes from the environment (or a local .env file)."""

from functools import lru_cache

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # Supabase project URL, e.g. https://<ref>.supabase.co
    supabase_url: str = ""
    # Only needed for projects that still sign tokens with the legacy shared secret.
    # Leave empty to verify tokens against the project's public signing keys (JWKS).
    supabase_jwt_secret: str = ""
    supabase_jwt_audience: str = "authenticated"

    # Server-side only. Lets the API create users and store sign-up codes. Never expose it to the browser.
    supabase_service_role_key: str = ""

    # Resend sends the sign-up code emails.
    resend_api_key: str = ""
    resend_from_email: str = "Board Playable <noreply@boardplayable.site>"
    # Key for hashing codes. Defaults to the service role key when empty.
    otp_secret: str = ""

    # Local testing without Supabase: a SQLite file and local sign-in. NEVER turn this on in production.
    local_mode: bool = False
    local_db_path: str = "local.db"
    local_jwt_secret: str = "local-dev-secret-not-for-production-use-0123456789"

    # Where the jkw Chess Bot's trained table is. Empty means backend/bots/jkw_chess_bot.pkl.
    custom_bot_path: str = ""
    # Where the Maia chess bot's weights live. Empty means backend/maia2_models/.
    maia_model_dir: str = ""

    # BPT a new player finds in their bank.
    bpt_bank_start: int = 10000
    # The most a player can owe the Bank of Board Playable at once.
    bpt_loan_limit: int = 5000

    # Comma-separated list of front-end origins allowed to call the API.
    cors_origins: str = ""

    @model_validator(mode="after")
    def _local_tokens(self) -> "Settings":
        # In local mode the API signs its own tokens, so it also verifies them with the same secret.
        if self.local_mode and not self.supabase_jwt_secret:
            self.supabase_jwt_secret = self.local_jwt_secret
        return self

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip().rstrip("/") for o in self.cors_origins.split(",") if o.strip()]

    @property
    def jwks_url(self) -> str:
        return f"{self.supabase_url.rstrip('/')}/auth/v1/.well-known/jwks.json"


@lru_cache
def get_settings() -> Settings:
    return Settings()
