from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import settings
from app.core.init_db import init_db

from app.api.ingestion import router as ingestion_router
from app.api.records import router as records_router

# AUTH ROUTER IMPORT
from app.auth.routes import router as auth_router


@asynccontextmanager
async def lifespan(app: FastAPI):

    # Startup phase
    print("Startup: Initializing database schema and seeding data...")

    try:
        await init_db()

    except Exception as e:
        print(f"Startup: Database initialization failed: {str(e)}")
        print("Continuing startup... Ensure database is accessible and running.")

    yield

    # Shutdown phase
    print("Shutdown: Closing application...")


app = FastAPI(
    title=settings.PROJECT_NAME,
    version="1.0.0",
    description="Engineered REST API backend for high-volume ESG data normalization, calculations, and compliance auditing.",
    lifespan=lifespan
)

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# MAIN API ROUTES
app.include_router(
    ingestion_router,
    prefix=settings.API_V1_STR
)

app.include_router(
    records_router,
    prefix=settings.API_V1_STR
)

# AUTH ROUTES
app.include_router(
    auth_router,
    prefix="/auth",
    tags=["Auth"]
)

@app.get("/")
def read_root():
    return {
        "status": "online",
        "service": settings.PROJECT_NAME,
        "docs_url": "/docs"
    }