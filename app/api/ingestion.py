import uuid
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from app.core.database import get_db
from app.models.models import DataSource, Organization
from app.schemas.ingestion import (
    UploadURLRequest,
    UploadURLResponse,
    IngestionTriggerRequest,
    IngestionJobResponse
)
from app.services.storage import storage_service
from app.workers.tasks import process_ingestion

router = APIRouter(prefix="/ingestion", tags=["ingestion"])

@router.post("/get-upload-url", response_model=UploadURLResponse)
async def get_upload_url(payload: UploadURLRequest, db: AsyncSession = Depends(get_db)):
    """
    Step 1: Get upload target. Returns S3 pre-signed URL (or local mock URL)
    and registers an ingestion job in the database.
    """
    # Verify organization exists
    org_res = await db.execute(select(Organization).where(Organization.id == payload.organization_id))
    org = org_res.scalar_one_or_none()
    if not org:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Organization {payload.organization_id} not found."
        )
    
    data_source_id = str(uuid.uuid4())
    s3_key = f"{payload.organization_id}/uploads/{data_source_id}/{payload.filename}"
    
    # Generate upload url (S3 pre-signed URL or local endpoint)
    upload_url = storage_service.generate_upload_url(s3_key)
    
    # Register job metadata
    job = DataSource(
        id=data_source_id,
        organization_id=payload.organization_id,
        filename=payload.filename,
        s3_key=s3_key,
        status="QUEUED",
        schema_mapping={}, # Set at trigger step
        uploaded_by=str(uuid.UUID("00000000-0000-0000-0000-000000000000")) # System/Mock User for now
    )
    db.add(job)
    await db.commit()
    
    return UploadURLResponse(
        upload_url=upload_url,
        s3_key=s3_key,
        data_source_id=data_source_id
    )

@router.put("/local-upload")
async def local_upload(s3_key: str, request: Request):
    """
    Utility route for local development. Receives file binary directly and saves
    to the mock local S3 directory. Simulates direct PUT S3 upload.
    """
    if storage_service.use_s3:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Local uploads not allowed in S3 mode."
        )
    
    body = await request.body()
    if not body:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="File content is empty."
        )
    
    storage_service.save_file_locally(s3_key, body)
    return {"message": "Local upload successful", "s3_key": s3_key}

@router.post("/trigger", response_model=IngestionJobResponse)
async def trigger_ingestion(payload: IngestionTriggerRequest, db: AsyncSession = Depends(get_db)):
    """
    Step 2: Client triggers file processing once upload to S3/local is complete.
    Enqueues processing task into Celery worker queue.
    """
    # Fetch job from db
    result = await db.execute(select(DataSource).where(DataSource.id == payload.data_source_id))
    job = result.scalar_one_or_none()
    if not job:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Ingestion job not found."
        )
        
    if job.status == "PROCESSING":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Job is already processing."
        )
        
    # Validate mapping fields
    required_keys = {"facility", "scope", "category", "original_value", "original_unit", "start_date", "end_date"}
    missing = required_keys - set(payload.schema_mapping.values())
    if missing:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Schema mapping is missing required target fields: {list(missing)}"
        )

    # Save mapping and update status to QUEUED
    job.schema_mapping = payload.schema_mapping
    job.status = "QUEUED"
    await db.commit()
    await db.refresh(job)
    
    # Trigger async celery task
    process_ingestion.delay(job.id)
    
    return job

@router.get("/jobs/{job_id}", response_model=IngestionJobResponse)
async def get_job_status(job_id: str, db: AsyncSession = Depends(get_db)):
    """
    Check the current status and errors of an ingestion job.
    """
    result = await db.execute(select(DataSource).where(DataSource.id == job_id))
    job = result.scalar_one_or_none()
    if not job:
        raise HTTPException(
            status_code=status.HTTP_440_NOT_FOUND if hasattr(status, 'HTTP_440_NOT_FOUND') else 404,
            detail="Ingestion job not found."
        )
    return job
