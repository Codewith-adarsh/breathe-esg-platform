import os
from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import Field

class Settings(BaseSettings):
    PROJECT_NAME: str = "Breathe ESG Ingestion Platform"
    API_V1_STR: str = "/api/v1"

    # Database
    DATABASE_URL: str = Field(
        default="mysql+aiomysql://root:Adarsh%40123@localhost/esg_platform"
    )

    # Celery & Redis
    CELERY_BROKER_URL: str = Field(
        default="redis://localhost:6379/0"
    )

    CELERY_RESULT_BACKEND: str = Field(
        default="redis://localhost:6379/0"
    )

    # Storage
    S3_BUCKET_NAME: str = Field(default="esg-ingestion-bucket")
    LOCAL_STORAGE_DIR: str = Field(default="./storage")
    USE_S3: bool = Field(default=False)

    # AWS Credentials
    AWS_ACCESS_KEY_ID: str = Field(default="")
    AWS_SECRET_ACCESS_KEY: str = Field(default="")
    AWS_REGION: str = Field(default="us-east-1")

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=True
    )

settings = Settings()