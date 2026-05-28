import datetime
from typing import List, Optional
from sqlalchemy import String, Integer, Numeric, DateTime, ForeignKey, Date, JSON, Text, UniqueConstraint, Index
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.core.database import Base

class Organization(Base):
    __tablename__ = "organizations"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: None) # UUID generated on insertion if not provided
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    created_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(timezone=True), default=datetime.datetime.utcnow
    )
    updated_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(timezone=True), default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow
    )

    # Relationships
    facilities: Mapped[List["Facility"]] = relationship(back_populates="organization", cascade="all, delete-orphan")
    data_sources: Mapped[List["DataSource"]] = relationship(back_populates="organization", cascade="all, delete-orphan")
    normalized_records: Mapped[List["NormalizedRecord"]] = relationship(back_populates="organization", cascade="all, delete-orphan")


class Facility(Base):
    __tablename__ = "facilities"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    organization_id: Mapped[str] = mapped_column(String(36), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    region: Mapped[str] = mapped_column(String(100), nullable=False) # e.g., US-NY, UK-LONDON
    created_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(timezone=True), default=datetime.datetime.utcnow
    )

    # Relationships
    organization: Mapped["Organization"] = relationship(back_populates="facilities")
    normalized_records: Mapped[List["NormalizedRecord"]] = relationship(back_populates="facility")

    __table_args__ = (
        UniqueConstraint("organization_id", "name", name="uq_org_facility"),
    )


class DataSource(Base):
    __tablename__ = "data_sources"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    organization_id: Mapped[str] = mapped_column(String(36), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False)
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    s3_key: Mapped[str] = mapped_column(String(512), nullable=False)
    status: Mapped[str] = mapped_column(String(50), default="QUEUED") # QUEUED, PROCESSING, COMPLETED, PARTIALLY_FAILED, FAILED
    schema_mapping: Mapped[dict] = mapped_column(JSON, nullable=False) # Map uploaded headers to canonical keys
    uploaded_by: Mapped[str] = mapped_column(String(36), nullable=False) # User ID UUID
    error_summary: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(timezone=True), default=datetime.datetime.utcnow
    )
    updated_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(timezone=True), default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow
    )

    # Relationships
    organization: Mapped["Organization"] = relationship(back_populates="data_sources")
    raw_records: Mapped[List["RawRecord"]] = relationship(back_populates="data_source", cascade="all, delete-orphan")
    normalized_records: Mapped[List["NormalizedRecord"]] = relationship(back_populates="data_source", cascade="all, delete-orphan")


class RawRecord(Base):
    __tablename__ = "raw_records"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    data_source_id: Mapped[str] = mapped_column(String(36), ForeignKey("data_sources.id", ondelete="CASCADE"), nullable=False)
    row_number: Mapped[int] = mapped_column(Integer, nullable=False)
    raw_payload: Mapped[dict] = mapped_column(JSON, nullable=False) # Exact parsed row string dict
    created_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(timezone=True), default=datetime.datetime.utcnow
    )

    # Relationships
    data_source: Mapped["DataSource"] = relationship(back_populates="raw_records")
    normalized_record: Mapped[Optional["NormalizedRecord"]] = relationship(back_populates="raw_record", cascade="all, delete-orphan")

    __table_args__ = (
        Index("idx_raw_records_lookup", "data_source_id", "row_number"),
    )


class EmissionFactor(Base):
    __tablename__ = "emission_factors"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    organization_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=True) # Null indicates global default
    source_name: Mapped[str] = mapped_column(String(100), nullable=False) # EPA eGRID, DEFRA
    scope: Mapped[str] = mapped_column(String(50), nullable=False) # SCOPE_1, SCOPE_2, SCOPE_3
    category: Mapped[str] = mapped_column(String(100), nullable=False) # electricity, natural_gas, diesel
    region: Mapped[str] = mapped_column(String(100), nullable=False) # US-NY, GLOBAL
    factor_value: Mapped[float] = mapped_column(Numeric(15, 6), nullable=False)
    factor_unit: Mapped[str] = mapped_column(String(50), nullable=False) # e.g. kWh, Gallon
    valid_from: Mapped[datetime.date] = mapped_column(Date, nullable=False)
    valid_to: Mapped[datetime.date] = mapped_column(Date, nullable=False)


class NormalizedRecord(Base):
    __tablename__ = "normalized_records"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    organization_id: Mapped[str] = mapped_column(String(36), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False)
    facility_id: Mapped[str] = mapped_column(String(36), ForeignKey("facilities.id"), nullable=False)
    data_source_id: Mapped[str] = mapped_column(String(36), ForeignKey("data_sources.id", ondelete="CASCADE"), nullable=False)
    raw_record_id: Mapped[str] = mapped_column(String(36), ForeignKey("raw_records.id", ondelete="CASCADE"), nullable=False)
    
    scope: Mapped[str] = mapped_column(String(20), nullable=False) # SCOPE_1, SCOPE_2, SCOPE_3, SOCIAL, WATER, WASTE
    metric_category: Mapped[str] = mapped_column(String(100), nullable=False) # electricity, natural_gas, water_withdrawal
    
    original_value: Mapped[float] = mapped_column(Numeric(18, 4), nullable=False)
    original_unit: Mapped[str] = mapped_column(String(50), nullable=False)
    normalized_value: Mapped[float] = mapped_column(Numeric(18, 4), nullable=False)
    normalized_unit: Mapped[str] = mapped_column(String(50), nullable=False)
    
    emission_factor_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("emission_factors.id"), nullable=True)
    calculated_co2e: Mapped[Optional[float]] = mapped_column(Numeric(18, 6), nullable=True) # Metric Tonnes CO2e
    
    reporting_period_start: Mapped[datetime.date] = mapped_column(Date, nullable=False)
    reporting_period_end: Mapped[datetime.date] = mapped_column(Date, nullable=False)
    
    status: Mapped[str] = mapped_column(String(50), default="PENDING_APPROVAL") # PENDING_APPROVAL, FLAGGED, APPROVED, REJECTED
    analyst_notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    
    dynamic_attributes: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)
    
    created_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(timezone=True), default=datetime.datetime.utcnow
    )
    updated_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(timezone=True), default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow
    )

    # Relationships
    organization: Mapped["Organization"] = relationship(back_populates="normalized_records")
    facility: Mapped["Facility"] = relationship(back_populates="normalized_records")
    data_source: Mapped["DataSource"] = relationship(back_populates="normalized_records")
    raw_record: Mapped["RawRecord"] = relationship(back_populates="normalized_record")
    suspicious_flags: Mapped[List["SuspiciousFlag"]] = relationship(back_populates="normalized_record", cascade="all, delete-orphan")

    __table_args__ = (
        Index("idx_normalized_org_status", "organization_id", "status"),
        Index("idx_normalized_dates", "reporting_period_start", "reporting_period_end"),
        Index("idx_normalized_facility_cat", "facility_id", "metric_category"),
    )


class SuspiciousFlag(Base):
    __tablename__ = "suspicious_flags"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    normalized_record_id: Mapped[str] = mapped_column(String(36), ForeignKey("normalized_records.id", ondelete="CASCADE"), nullable=False)
    flag_type: Mapped[str] = mapped_column(String(50), nullable=False) # RANGE_VIOLATION, Z_SCORE_OUTLIER, DUP_PERIOD, DATA_TYPE_MISMATCH
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    severity: Mapped[str] = mapped_column(String(20), default="WARNING") # INFO, WARNING, CRITICAL
    status: Mapped[str] = mapped_column(String(20), default="OPEN") # OPEN, RESOLVED, DISMISSED
    resolved_by: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    resolved_at: Mapped[Optional[datetime.datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    resolution_note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(timezone=True), default=datetime.datetime.utcnow
    )

    # Relationships
    normalized_record: Mapped["NormalizedRecord"] = relationship(back_populates="suspicious_flags")

    __table_args__ = (
        Index("idx_suspicious_flags_status", "status"),
    )


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    timestamp: Mapped[datetime.datetime] = mapped_column(
        DateTime(timezone=True), default=datetime.datetime.utcnow
    )
    actor_id: Mapped[str] = mapped_column(String(36), nullable=False) # User ID
    action_type: Mapped[str] = mapped_column(String(100), nullable=False) # RECORD_OVERRIDE, RECORD_EDIT, RECORD_APPROVE, etc.
    target_entity: Mapped[str] = mapped_column(String(100), nullable=False) # e.g. "normalized_records"
    target_id: Mapped[str] = mapped_column(String(36), nullable=False) # ID of target record
    before_state: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)
    after_state: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)
    justification: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    ip_address: Mapped[str] = mapped_column(String(45), nullable=False)
    user_agent: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
