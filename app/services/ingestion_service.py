import io
import uuid
import datetime
import math
from typing import Dict, List, Optional, Tuple
import pandas as pd
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func
from app.models.models import (
    DataSource,
    Facility,
    RawRecord,
    NormalizedRecord,
    EmissionFactor,
    SuspiciousFlag
)
from app.services.storage import storage_service

# Unit conversion multipliers to standard metrics
# Standard targets:
# - electricity: kWh
# - natural_gas: Therm
# - diesel: Gallon
# - water_withdrawal: m3
# - non_hazardous_waste / hazardous_waste: Metric Tonnes
UNIT_CONVERSIONS = {
    "electricity": {
        "kwh": 1.0,
        "wh": 0.001,
        "mwh": 1000.0,
    },
    "natural_gas": {
        "therm": 1.0,
        "mmbtu": 10.0,
        "mcf": 10.37,
    },
    "diesel": {
        "gallon": 1.0,
        "liters": 0.264172,
        "l": 0.264172,
    },
    "water_withdrawal": {
        "m3": 1.0,
        "cubic_meters": 1.0,
        "gallons": 0.00378541,
        "liters": 0.001,
        "l": 0.001,
    },
    "non_hazardous_waste": {
        "metric_tonnes": 1.0,
        "tonnes": 1.0,
        "kg": 0.001,
        "lbs": 0.000453592,
    },
    "hazardous_waste": {
        "metric_tonnes": 1.0,
        "tonnes": 1.0,
        "kg": 0.001,
        "lbs": 0.000453592,
    }
}

STANDARD_UNITS = {
    "electricity": "kWh",
    "natural_gas": "Therm",
    "diesel": "Gallon",
    "water_withdrawal": "m3",
    "non_hazardous_waste": "Metric Tonnes",
    "hazardous_waste": "Metric Tonnes"
}

class IngestionService:
    def __init__(self, db: AsyncSession):
        self.db = db
        self.facility_cache: Dict[str, Facility] = {}  # key: lower(name), value: Facility
        self.baseline_cache: Dict[Tuple[str, str], Tuple[float, float, int]] = {} # key: (facility_id, category), value: (mean, stddev, count)

    async def run_ingestion_job(self, job_id: str):
        """
        Executes the file download, parsing, chunked iteration, validation,
        normalization, calculations, and saves records to DB.
        """
        # 1. Load Ingestion Job Meta
        job_result = await self.db.execute(select(DataSource).where(DataSource.id == job_id))
        job = job_result.scalar_one_or_none()
        if not job:
            print(f"Job {job_id} not found in database.")
            return

        job.status = "PROCESSING"
        await self.db.commit()

        try:
            # 2. Warm cache for Facilities
            facilities_result = await self.db.execute(
                select(Facility).where(Facility.organization_id == job.organization_id)
            )
            for f in facilities_result.scalars():
                self.facility_cache[f.name.strip().lower()] = f

            # 3. Stream File from Storage
            file_stream = storage_service.download_file(job.s3_key)
            
            # 4. Check File Extension and Read Chunks
            # For local demo, we stream CSV in chunks. Excel is fully loaded but parsed row by row.
            chunk_size = 1000
            
            if job.filename.endswith((".xlsx", ".xls")):
                df = pd.read_excel(file_stream)
                chunks = [df[i:i + chunk_size] for i in range(0, df.shape[0], chunk_size)]
            else:
                # Text CSV stream wrapper
                file_text_stream = io.StringIO(file_stream.getvalue().decode("utf-8"))
                chunks = pd.read_csv(file_text_stream, chunksize=chunk_size)

            total_rows = 0
            failed_rows = 0
            
            mapping = job.schema_mapping

            for chunk_idx, df_chunk in enumerate(chunks):
                # Clean header names (strip spaces)
                df_chunk.columns = [c.strip() for c in df_chunk.columns]
                
                # Verify mapped columns exist in file
                for file_col in mapping.keys():
                    if file_col not in df_chunk.columns:
                        raise ValueError(f"Mapped column '{file_col}' not found in the file headers.")

                raw_records_to_insert = []
                normalized_records_to_insert = []
                flags_to_insert = []

                for index, row in df_chunk.iterrows():
                    total_rows += 1
                    row_number = total_rows
                    raw_payload = {str(k): str(v) if pd.notna(v) else "" for k, v in row.items()}
                    
                    # Create RawRecord (will be saved regardless of validation errors)
                    raw_id = str(uuid.uuid4())
                    raw_rec = RawRecord(
                        id=raw_id,
                        data_source_id=job.id,
                        row_number=row_number,
                        raw_payload=raw_payload
                    )
                    raw_records_to_insert.append(raw_rec)

                    # Try parsing and normalizing row
                    try:
                        record, flags = await self._process_row(
                            raw_id=raw_id,
                            raw_payload=raw_payload,
                            mapping=mapping,
                            org_id=job.organization_id,
                            data_source_id=job.id
                        )
                        normalized_records_to_insert.append(record)
                        flags_to_insert.extend(flags)
                    except Exception as e:
                        failed_rows += 1
                        # Create a placeholder record flagged with details of the exception
                        norm_id = str(uuid.uuid4())
                        placeholder = NormalizedRecord(
                            id=norm_id,
                            organization_id=job.organization_id,
                            facility_id=list(self.facility_cache.values())[0].id if self.facility_cache else "unknown",
                            data_source_id=job.id,
                            raw_record_id=raw_id,
                            scope="UNKNOWN",
                            metric_category="parsing_failure",
                            original_value=0.0,
                            original_unit="unknown",
                            normalized_value=0.0,
                            normalized_unit="unknown",
                            reporting_period_start=datetime.date.today(),
                            reporting_period_end=datetime.date.today(),
                            status="FLAGGED",
                            analyst_notes=f"Parsing error: {str(e)}"
                        )
                        flag = SuspiciousFlag(
                            id=str(uuid.uuid4()),
                            normalized_record_id=norm_id,
                            flag_type="DATA_TYPE_MISMATCH",
                            reason=f"Failed parsing row {row_number}: {str(e)}",
                            severity="CRITICAL"
                        )
                        normalized_records_to_insert.append(placeholder)
                        flags_to_insert.append(flag)

                # Batch write chunk rows
                self.db.add_all(raw_records_to_insert)
                self.db.add_all(normalized_records_to_insert)
                # Need to commit normalized records first so flags can reference their foreign keys
                await self.db.flush()
                
                if flags_to_insert:
                    self.db.add_all(flags_to_insert)
                    await self.db.flush()

            # 5. Finalize Job Status
            if failed_rows == 0:
                job.status = "COMPLETED"
            elif failed_rows < total_rows:
                job.status = "PARTIALLY_FAILED"
                job.error_summary = f"Completed with errors. {failed_rows} of {total_rows} rows failed parsing."
            else:
                job.status = "FAILED"
                job.error_summary = "All rows failed validation."

            await self.db.commit()
            print(f"Job {job.id} processed successfully. Status: {job.status}")

        except Exception as e:
            await self.db.rollback()
            job.status = "FAILED"
            job.error_summary = f"Job processing crashed: {str(e)}"
            await self.db.commit()
            print(f"Job {job_id} crashed. Error: {str(e)}")

    async def _process_row(
        self,
        raw_id: str,
        raw_payload: Dict[str, str],
        mapping: Dict[str, str],
        org_id: str,
        data_source_id: str
    ) -> Tuple[NormalizedRecord, List[SuspiciousFlag]]:
        """
        Parses a single row, executes normalization, emission calculations,
        and generates outlier flags if issues are found.
        """
        flags: List[SuspiciousFlag] = []
        norm_id = str(uuid.uuid4())

        # Step 1: Mapping & Extract values
        mapped_values = {}
        for file_header, target_field in mapping.items():
            mapped_values[target_field] = raw_payload.get(file_header, "").strip()

        # Step 2: Validate Mandatory Fields Exist
        required = ["facility", "scope", "category", "original_value", "original_unit", "start_date", "end_date"]
        for r in required:
            if not mapped_values.get(r):
                raise ValueError(f"Missing mandatory column mapping for target key '{r}'")

        # Step 3: Resolve Facility
        raw_facility = mapped_values["facility"]
        facility = self.facility_cache.get(raw_facility.lower())
        if not facility:
            # Try basic fuzzy search in cached keys
            best_match = None
            for key in self.facility_cache.keys():
                if key in raw_facility.lower() or raw_facility.lower() in key:
                    best_match = self.facility_cache[key]
                    break
            
            if best_match:
                facility = best_match
            else:
                raise ValueError(f"Facility '{raw_facility}' cannot be resolved to any configured office.")

        # Step 4: Parse Numeric & Date Values
        try:
            orig_val = float(mapped_values["original_value"])
        except ValueError:
            raise ValueError(f"Original value '{mapped_values['original_value']}' is not a valid number.")

        orig_unit = mapped_values["original_unit"]
        scope = mapped_values["scope"].upper()
        category = mapped_values["category"].lower()

        # Normalize Dates
        try:
            start_date = pd.to_datetime(mapped_values["start_date"]).date()
            end_date = pd.to_datetime(mapped_values["end_date"]).date()
        except Exception:
            raise ValueError(f"Dates '{mapped_values['start_date']}' or '{mapped_values['end_date']}' conform to no readable standard format.")

        if start_date > end_date:
            raise ValueError(f"Start date {start_date} is after end date {end_date}.")

        # Step 5: Unit Standardization
        cat_conversions = UNIT_CONVERSIONS.get(category)
        if not cat_conversions:
            raise ValueError(f"Category '{category}' is not supported for automatic conversion.")

        norm_multiplier = cat_conversions.get(orig_unit.lower())
        if not norm_multiplier:
            raise ValueError(f"Unit '{orig_unit}' is not supported for category '{category}'. Available units: {list(cat_conversions.keys())}")

        norm_value = orig_val * norm_multiplier
        norm_unit = STANDARD_UNITS[category]

        # Step 6: Lookup Emission Factors & Calculation
        # Determine year for factor matching
        factor_year = start_date.year
        ef_result = await self.db.execute(
            select(EmissionFactor)
            .where(
                EmissionFactor.category == category,
                (EmissionFactor.region == facility.region) | (EmissionFactor.region == "GLOBAL"),
                EmissionFactor.valid_from <= start_date,
                EmissionFactor.valid_to >= end_date
            )
            .order_index(EmissionFactor.region.desc()) if hasattr(select(EmissionFactor), 'order_index') else
            select(EmissionFactor)
            .where(
                EmissionFactor.category == category,
                (EmissionFactor.region == facility.region) | (EmissionFactor.region == "GLOBAL"),
                EmissionFactor.valid_from <= start_date,
                EmissionFactor.valid_to >= end_date
            )
            .order_by(EmissionFactor.region.desc())  # Sort so regional factors override "GLOBAL" factors
        )
        ef = ef_result.scalars().first()
        
        calculated_co2e = None
        ef_id = None
        if ef:
            calculated_co2e = float(norm_value) * float(ef.factor_value)
            ef_id = ef.id

        # Create Normalized Record base
        record = NormalizedRecord(
            id=norm_id,
            organization_id=org_id,
            facility_id=facility.id,
            data_source_id=data_source_id,
            raw_record_id=raw_id,
            scope=scope,
            metric_category=category,
            original_value=orig_val,
            original_unit=orig_unit,
            normalized_value=norm_value,
            normalized_unit=norm_unit,
            emission_factor_id=ef_id,
            calculated_co2e=calculated_co2e,
            reporting_period_start=start_date,
            reporting_period_end=end_date,
            status="PENDING_APPROVAL",
            dynamic_attributes={k: v for k, v in raw_payload.items() if k not in mapping.keys()}
        )

        # Step 7: Anomaly checks
        
        # 7.1 Negative / Zero Values Check
        if norm_value <= 0:
            flags.append(
                SuspiciousFlag(
                    id=str(uuid.uuid4()),
                    normalized_record_id=norm_id,
                    flag_type="RANGE_VIOLATION",
                    reason=f"Value {orig_val} is zero or negative.",
                    severity="WARNING"
                )
            )

        # 7.2 Missing Emission Factor Check
        if not ef and scope in ["SCOPE_1", "SCOPE_2", "SCOPE_3"]:
            flags.append(
                SuspiciousFlag(
                    id=str(uuid.uuid4()),
                    normalized_record_id=norm_id,
                    flag_type="RANGE_VIOLATION",
                    reason=f"No emission factor matches category '{category}' in region '{facility.region}' for year {factor_year}.",
                    severity="CRITICAL"
                )
            )

        # 7.3 Historic Outlier Anomaly Check (Z-Score)
        # Fetch baseline info
        mean, stddev, count = await self._get_historical_baseline(facility.id, category)
        if count >= 5 and stddev > 0:
            z_score = abs(float(norm_value) - mean) / stddev
            if z_score > 3.0:
                flags.append(
                    SuspiciousFlag(
                        id=str(uuid.uuid4()),
                        normalized_record_id=norm_id,
                        flag_type="Z_SCORE_OUTLIER",
                        reason=f"Statistical anomaly. Normal value {norm_value} is {z_score:.2f} standard deviations away from the historical mean of {mean:.2f} (stddev={stddev:.2f}).",
                        severity="WARNING"
                    )
                )

        # 7.4 Overlapping Period Check
        overlap_check = await self.db.execute(
            select(NormalizedRecord)
            .where(
                NormalizedRecord.facility_id == facility.id,
                NormalizedRecord.metric_category == category,
                NormalizedRecord.status == "APPROVED",
                NormalizedRecord.reporting_period_start < end_date,
                NormalizedRecord.reporting_period_end > start_date
            )
        )
        conflicting_record = overlap_check.scalars().first()
        if conflicting_record:
            flags.append(
                SuspiciousFlag(
                    id=str(uuid.uuid4()),
                    normalized_record_id=norm_id,
                    flag_type="DUP_PERIOD",
                    reason=f"Overlap conflict: A billing period already exists covering {conflicting_record.reporting_period_start} to {conflicting_record.reporting_period_end} for this facility.",
                    severity="WARNING"
                )
            )

        # Update status to FLAGGED if warning/critical flags are generated
        if any(f.severity in ["WARNING", "CRITICAL"] for f in flags):
            record.status = "FLAGGED"

        return record, flags

    async def _get_historical_baseline(self, facility_id: str, category: str) -> Tuple[float, float, int]:
        """
        Calculates and caches the mean, standard deviation, and count of historical
        approved values for a facility-category pair to optimize performance.
        """
        cache_key = (facility_id, category)
        if cache_key in self.baseline_cache:
            return self.baseline_cache[cache_key]

        # Query database for aggregates
        result = await self.db.execute(
            select(
                func.avg(NormalizedRecord.normalized_value).label("mean"),
                func.stddev(NormalizedRecord.normalized_value).label("stddev"),
                func.count(NormalizedRecord.id).label("count")
            )
            .where(
                NormalizedRecord.facility_id == facility_id,
                NormalizedRecord.metric_category == category,
                NormalizedRecord.status == "APPROVED"
            )
        )
        row = result.first()
        
        # Parse output
        mean = float(row.mean) if row and row.mean is not None else 0.0
        stddev = float(row.stddev) if row and row.stddev is not None else 0.0
        count = int(row.count) if row and row.count is not None else 0

        self.baseline_cache[cache_key] = (mean, stddev, count)
        return mean, stddev, count
