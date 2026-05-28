import asyncio
from celery import Celery
from app.core.config import settings

# Initialize Celery app
celery_app = Celery(
    "tasks",
    broker=settings.CELERY_BROKER_URL,
    backend=settings.CELERY_RESULT_BACKEND
)

# Optional Celery worker settings
celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
    worker_prefetch_multiplier=1, # Fetch one task at a time for fair routing
)

@celery_app.task(name="app.workers.tasks.process_ingestion")
def process_ingestion(job_id: str):
    """
    Asynchronous Celery task that resolves the database context, creates
    an IngestionService worker instance, and runs the file processing job.
    """
    from app.core.database import AsyncSessionLocal
    from app.services.ingestion_service import IngestionService

    async def _execute():
        async with AsyncSessionLocal() as db:
            service = IngestionService(db)
            await service.run_ingestion_job(job_id)

    print(f"[Celery] Starting ingestion process for job: {job_id}")
    asyncio.run(_execute())
    print(f"[Celery] Ingestion completed for job: {job_id}")
