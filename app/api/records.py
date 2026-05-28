import uuid
import datetime
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from sqlalchemy.orm import joinedload
from app.core.database import get_db
from app.models.models import NormalizedRecord, SuspiciousFlag, EmissionFactor, Facility
from app.schemas.ingestion import (
    NormalizedRecordResponse,
    RecordEditRequest,
    OverrideRequest,
    RejectRequest
)
from app.services.audit_service import audit_service

router = APIRouter(prefix="/records", tags=["records"])

# Mock analyst details for compliance tracking
MOCK_ANALYST_ID = "11111111-1111-1111-1111-111111111111"

def serialize_record_to_dict(rec: NormalizedRecord) -> dict:
    """Helper to serialize record state for audit snapshots."""
    return {
        "id": rec.id,
        "scope": rec.scope,
        "metric_category": rec.metric_category,
        "original_value": float(rec.original_value),
        "original_unit": rec.original_unit,
        "normalized_value": float(rec.normalized_value),
        "normalized_unit": rec.normalized_unit,
        "calculated_co2e": float(rec.calculated_co2e) if rec.calculated_co2e is not None else None,
        "reporting_period_start": str(rec.reporting_period_start),
        "reporting_period_end": str(rec.reporting_period_end),
        "status": rec.status,
        "analyst_notes": rec.analyst_notes
    }

@router.get("", response_model=List[NormalizedRecordResponse])
async def list_records(
    organization_id: str,
    status: Optional[str] = None,
    facility_id: Optional[str] = None,
    db: AsyncSession = Depends(get_db)
):
    """
    List normalized records with optional status and facility filters.
    Preloads suspicious flags to optimize serializing payload.
    """
    query = (
        select(NormalizedRecord)
        .options(
            joinedload(NormalizedRecord.suspicious_flags),
            joinedload(NormalizedRecord.facility)
        )
        .where(NormalizedRecord.organization_id == organization_id)
    )
    
    if status:
        query = query.where(NormalizedRecord.status == status)
    if facility_id:
        query = query.where(NormalizedRecord.facility_id == facility_id)
        
    query = query.order_by(NormalizedRecord.reporting_period_start.desc())
    
    result = await db.execute(query)
    records = result.scalars().unique().all()
    
    # Inject facility name helper for UI readability
    output = []
    for r in records:
        schema_rec = NormalizedRecordResponse.model_validate(r)
        schema_rec.facility_name = r.facility.name if r.facility else "Unknown"
        output.append(schema_rec)
        
    return output

@router.post("/{record_id}/override", response_model=NormalizedRecordResponse)
async def override_flag(
    record_id: str,
    payload: OverrideRequest,
    request: Request,
    db: AsyncSession = Depends(get_db)
):
    """
    Action: Override a flagged outlier. Dismisses all active flags on the record
    and transitions the record status to PENDING_APPROVAL.
    """
    # Fetch record
    query = select(NormalizedRecord).options(joinedload(NormalizedRecord.suspicious_flags)).where(NormalizedRecord.id == record_id)
    result = await db.execute(query)
    record = result.scalar_one_or_none()
    
    if not record:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Record not found.")
        
    if record.status != "FLAGGED":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, 
            detail=f"Only flagged records can be overridden. Record is currently: {record.status}"
        )
        
    before_state = serialize_record_to_dict(record)
    
    # Update flags
    for flag in record.suspicious_flags:
        if flag.status == "OPEN":
            flag.status = "RESOLVED"
            flag.resolved_by = MOCK_ANALYST_ID
            flag.resolved_at = datetime.datetime.utcnow()
            flag.resolution_note = payload.resolution_note
            
    # Transition record state
    record.status = "PENDING_APPROVAL"
    record.analyst_notes = f"Flag overridden: {payload.resolution_note}"
    
    await db.flush()
    after_state = serialize_record_to_dict(record)
    
    # Audit log
    await audit_service.log_action(
        db=db,
        actor_id=MOCK_ANALYST_ID,
        action_type="RECORD_OVERRIDE",
        target_entity="normalized_records",
        target_id=record.id,
        before_state=before_state,
        after_state=after_state,
        justification=payload.resolution_note,
        ip_address=request.client.host if request.client else "127.0.0.1",
        user_agent=request.headers.get("User-Agent")
    )
    
    await db.commit()
    await db.refresh(record)
    return record

@router.put("/{record_id}", response_model=NormalizedRecordResponse)
async def edit_record(
    record_id: str,
    payload: RecordEditRequest,
    request: Request,
    db: AsyncSession = Depends(get_db)
):
    """
    Action: Manually correct data values. Calculates new CO2e output automatically
    based on the original emission factor. Resets status to PENDING_APPROVAL.
    """
    query = select(NormalizedRecord).options(joinedload(NormalizedRecord.suspicious_flags)).where(NormalizedRecord.id == record_id)
    result = await db.execute(query)
    record = result.scalar_one_or_none()
    
    if not record:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Record not found.")
        
    if record.status == "APPROVED":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, 
            detail="Approved records are locked and cannot be edited. Reject first if modifications are required."
        )
        
    before_state = serialize_record_to_dict(record)
    
    # Resolve any flags since values are now manually corrected
    for flag in record.suspicious_flags:
        if flag.status == "OPEN":
            flag.status = "RESOLVED"
            flag.resolved_by = MOCK_ANALYST_ID
            flag.resolved_at = datetime.datetime.utcnow()
            flag.resolution_note = f"Corrected to {payload.normalized_value} by analyst. Notes: {payload.analyst_notes}"

    # Apply manual changes
    record.normalized_value = payload.normalized_value
    record.analyst_notes = payload.analyst_notes
    record.status = "PENDING_APPROVAL"
    
    # Re-calculate carbon emissions if emission factor is present
    if record.emission_factor_id:
        ef_res = await db.execute(select(EmissionFactor).where(EmissionFactor.id == record.emission_factor_id))
        ef = ef_res.scalar_one_or_none()
        if ef:
            record.calculated_co2e = float(payload.normalized_value) * float(ef.factor_value)

    await db.flush()
    after_state = serialize_record_to_dict(record)
    
    # Audit log
    await audit_service.log_action(
        db=db,
        actor_id=MOCK_ANALYST_ID,
        action_type="RECORD_EDIT",
        target_entity="normalized_records",
        target_id=record.id,
        before_state=before_state,
        after_state=after_state,
        justification=payload.analyst_notes,
        ip_address=request.client.host if request.client else "127.0.0.1",
        user_agent=request.headers.get("User-Agent")
    )
    
    await db.commit()
    await db.refresh(record)
    return record

@router.post("/{record_id}/approve", response_model=NormalizedRecordResponse)
async def approve_record(
    record_id: str,
    request: Request,
    db: AsyncSession = Depends(get_db)
):
    """
    Action: Approve clean or overridden records, committing them to final ESG reports.
    """
    query = select(NormalizedRecord).options(joinedload(NormalizedRecord.suspicious_flags)).where(NormalizedRecord.id == record_id)
    result = await db.execute(query)
    record = result.scalar_one_or_none()
    
    if not record:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Record not found.")
        
    if record.status == "APPROVED":
        return record # Idempotent call
        
    if record.status == "FLAGGED":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, 
            detail="Cannot approve a record with open warnings. Review and override or correct the flags first."
        )

    before_state = serialize_record_to_dict(record)
    record.status = "APPROVED"
    
    await db.flush()
    after_state = serialize_record_to_dict(record)
    
    # Audit log
    await audit_service.log_action(
        db=db,
        actor_id=MOCK_ANALYST_ID,
        action_type="RECORD_APPROVE",
        target_entity="normalized_records",
        target_id=record.id,
        before_state=before_state,
        after_state=after_state,
        justification="System: Approved record by analyst.",
        ip_address=request.client.host if request.client else "127.0.0.1",
        user_agent=request.headers.get("User-Agent")
    )
    
    await db.commit()
    await db.refresh(record)
    return record

@router.post("/{record_id}/reject", response_model=NormalizedRecordResponse)
async def reject_record(
    record_id: str,
    payload: RejectRequest,
    request: Request,
    db: AsyncSession = Depends(get_db)
):
    """
    Action: Reject record, archiving it and excluding it from carbon calculations.
    """
    query = select(NormalizedRecord).options(joinedload(NormalizedRecord.suspicious_flags)).where(NormalizedRecord.id == record_id)
    result = await db.execute(query)
    record = result.scalar_one_or_none()
    
    if not record:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Record not found.")
        
    if record.status == "REJECTED":
        return record # Idempotent call
        
    before_state = serialize_record_to_dict(record)
    record.status = "REJECTED"
    record.analyst_notes = f"Rejected: {payload.analyst_notes}"
    
    await db.flush()
    after_state = serialize_record_to_dict(record)
    
    # Audit log
    await audit_service.log_action(
        db=db,
        actor_id=MOCK_ANALYST_ID,
        action_type="RECORD_REJECT",
        target_entity="normalized_records",
        target_id=record.id,
        before_state=before_state,
        after_state=after_state,
        justification=payload.analyst_notes,
        ip_address=request.client.host if request.client else "127.0.0.1",
        user_agent=request.headers.get("User-Agent")
    )
    
    await db.commit()
    await db.refresh(record)
    return record
