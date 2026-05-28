import datetime
from typing import Dict, List, Optional
from pydantic import BaseModel, Field

# --- Ingestion Request/Response Schemas ---

class UploadURLRequest(BaseModel):
    filename: str = Field(..., example="carbon_tracker_q1_2026.csv")
    organization_id: str = Field(..., example="e28e4693-832d-45db-9a86-778619623be8")

class UploadURLResponse(BaseModel):
    upload_url: str = Field(..., description="Destination URL to PUT file binary")
    s3_key: str = Field(..., description="S3 Key/Path of the file")
    data_source_id: str = Field(..., description="Database UUID for this upload job")

class IngestionTriggerRequest(BaseModel):
    data_source_id: str = Field(..., description="ID returned from upload URL generation")
    schema_mapping: Dict[str, str] = Field(
        ..., 
        description="Maps raw headers to normalized fields. Must map: facility, scope, category, original_value, original_unit, start_date, end_date",
        example={
            "facility_name": "facility",
            "scope": "scope",
            "fuel_or_utility": "category",
            "usage_amount": "original_value",
            "unit_of_measure": "original_unit",
            "billing_start": "start_date",
            "billing_end": "end_date"
        }
    )

class IngestionJobResponse(BaseModel):
    id: str
    organization_id: str
    filename: str
    s3_key: str
    status: str
    error_summary: Optional[str] = None
    created_at: datetime.datetime
    updated_at: datetime.datetime

    class Config:
        from_attributes = True


# --- Records, Flags, and Workflows Schemas ---

class SuspiciousFlagResponse(BaseModel):
    id: str
    flag_type: str
    reason: str
    severity: str
    status: str
    resolved_by: Optional[str] = None
    resolved_at: Optional[datetime.datetime] = None
    resolution_note: Optional[str] = None
    created_at: datetime.datetime

    class Config:
        from_attributes = True

class NormalizedRecordResponse(BaseModel):
    id: str
    organization_id: str
    facility_id: str
    facility_name: Optional[str] = None
    data_source_id: str
    raw_record_id: str
    scope: str
    metric_category: str
    original_value: float
    original_unit: str
    normalized_value: float
    normalized_unit: str
    emission_factor_id: Optional[str] = None
    calculated_co2e: Optional[float] = None
    reporting_period_start: datetime.date
    reporting_period_end: datetime.date
    status: str
    analyst_notes: Optional[str] = None
    dynamic_attributes: Optional[Dict] = None
    suspicious_flags: List[SuspiciousFlagResponse] = []
    created_at: datetime.datetime

    class Config:
        from_attributes = True

class RecordEditRequest(BaseModel):
    normalized_value: float = Field(..., description="The corrected numeric value")
    analyst_notes: str = Field(..., min_length=5, description="Auditable justification for the modification")

class OverrideRequest(BaseModel):
    resolution_note: str = Field(..., min_length=5, description="Auditable justification for overriding the outlier flag")

class RejectRequest(BaseModel):
    analyst_notes: str = Field(..., min_length=5, description="Reason for rejecting this record")

# --- Audit Logs Schemas ---

class AuditLogResponse(BaseModel):
    id: str
    timestamp: datetime.datetime
    actor_id: str
    action_type: str
    target_entity: str
    target_id: str
    before_state: Optional[Dict] = None
    after_state: Optional[Dict] = None
    justification: Optional[str] = None
    ip_address: str
    user_agent: Optional[str] = None

    class Config:
        from_attributes = True
