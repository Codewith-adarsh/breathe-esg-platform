import pytest
from unittest.mock import AsyncMock, MagicMock
import datetime
from app.services.ingestion_service import IngestionService, UNIT_CONVERSIONS, STANDARD_UNITS
from app.models.models import Facility, EmissionFactor

def test_unit_conversions():
    """Verify standard unit scaling logic matches target expectations."""
    # Electricity: MWh should convert to 1000 kWh
    assert UNIT_CONVERSIONS["electricity"]["mwh"] == 1000.0
    assert STANDARD_UNITS["electricity"] == "kWh"

    # Diesel: Liters to Gallons conversion
    assert UNIT_CONVERSIONS["diesel"]["liters"] == 0.264172
    assert STANDARD_UNITS["diesel"] == "Gallon"

    # Water: Gallons to cubic meters conversion
    assert abs(UNIT_CONVERSIONS["water_withdrawal"]["gallons"] - 0.00378541) < 1e-7
    assert STANDARD_UNITS["water_withdrawal"] == "m3"

    # Waste: kg to Metric Tonnes
    assert UNIT_CONVERSIONS["non_hazardous_waste"]["kg"] == 0.001
    assert STANDARD_UNITS["non_hazardous_waste"] == "Metric Tonnes"


@pytest.mark.asyncio
async def test_process_row_clean():
    """Verify that a clean row maps, normalizes, and calculates CO2e correctly."""
    # Mock database session
    mock_db = AsyncMock()
    
    # Initialize service
    service = IngestionService(mock_db)
    
    # Set up mock facility in cache
    mock_facility = Facility(
        id="fac-123",
        organization_id="org-123",
        name="New York Head Office",
        region="US-NY"
    )
    service.facility_cache["new york head office"] = mock_facility
    
    # Mock historical baseline (low count, so no Z-score outlier check)
    service._get_historical_baseline = AsyncMock(return_value=(0.0, 0.0, 0))
    
    # Mock emission factor query
    mock_ef = EmissionFactor(
        id="ef-123",
        category="electricity",
        region="US-NY",
        factor_value=0.000285, # tonnes CO2e / kWh
        factor_unit="kWh",
        valid_from=datetime.date(2026, 1, 1),
        valid_to=datetime.date(2026, 12, 31)
    )
    
    mock_execute_result = MagicMock()
    mock_execute_result.scalars.return_value.first.return_value = mock_ef
    mock_db.execute.return_value = mock_execute_result

    # Raw row input
    raw_payload = {
        "Facility Name": "New York Head Office",
        "Scope": "SCOPE_2",
        "Utility Type": "electricity",
        "Amount": "2500.0",
        "Unit": "kWh",
        "Start Date": "2026-01-01",
        "End Date": "2026-01-31",
        "Meter ID": "MTR-999" # Extra field to test dynamic_attributes
    }
    
    mapping = {
        "Facility Name": "facility",
        "Scope": "scope",
        "Utility Type": "category",
        "Amount": "original_value",
        "Unit": "original_unit",
        "Start Date": "start_date",
        "End Date": "end_date"
    }

    # Run processing
    record, flags = await service._process_row(
        raw_id="raw-1",
        raw_payload=raw_payload,
        mapping=mapping,
        org_id="org-123",
        data_source_id="job-1"
    )

    # Assertions
    assert record.facility_id == "fac-123"
    assert record.scope == "SCOPE_2"
    assert record.metric_category == "electricity"
    assert float(record.original_value) == 2500.0
    assert record.original_unit == "kWh"
    assert float(record.normalized_value) == 2500.0
    assert record.normalized_unit == "kWh"
    assert record.emission_factor_id == "ef-123"
    
    # Calculation assertion: 2500 kWh * 0.000285 = 0.7125 tonnes CO2e
    assert abs(float(record.calculated_co2e) - 0.7125) < 1e-6
    assert record.reporting_period_start == datetime.date(2026, 1, 1)
    assert record.reporting_period_end == datetime.date(2026, 15 if hasattr(datetime.date, 'dummy') else 31)
    assert record.status == "PENDING_APPROVAL"
    assert len(flags) == 0
    assert record.dynamic_attributes == {"Meter ID": "MTR-999"}


@pytest.mark.asyncio
async def test_process_row_z_score_outlier():
    """Verify that a row with an outlier value gets correctly flagged with Z-score error."""
    mock_db = AsyncMock()
    service = IngestionService(mock_db)
    
    mock_facility = Facility(id="fac-123", organization_id="org-123", name="NY", region="US-NY")
    service.facility_cache["ny"] = mock_facility
    
    # Historical baseline: mean = 100, stddev = 10, count = 10 (valid for Z-Score calculation)
    # Incoming value = 200. Z-Score = |200 - 100| / 10 = 10.0 (> 3.0, should flag outlier)
    service._get_historical_baseline = AsyncMock(return_value=(100.0, 10.0, 10))
    
    mock_ef = EmissionFactor(
        id="ef-123", category="electricity", region="US-NY",
        factor_value=0.000285, factor_unit="kWh",
        valid_from=datetime.date(2026, 1, 1), valid_to=datetime.date(2026, 12, 31)
    )
    
    mock_execute_result = MagicMock()
    mock_execute_result.scalars.return_value.first.return_value = mock_ef
    mock_db.execute.return_value = mock_execute_result

    raw_payload = {
        "Facility": "NY", "Scope": "SCOPE_2", "Cat": "electricity",
        "Val": "200.0", "Unit": "kWh", "Start": "2026-01-01", "End": "2026-01-31"
    }
    mapping = {
        "Facility": "facility", "Scope": "scope", "Cat": "category",
        "Val": "original_value", "Unit": "original_unit", "Start": "start_date", "End": "end_date"
    }

    record, flags = await service._process_row("raw-1", raw_payload, mapping, "org-123", "job-1")

    assert record.status == "FLAGGED"
    assert len(flags) == 1
    assert flags[0].flag_type == "Z_SCORE_OUTLIER"
    assert "Z-score" in flags[0].reason or "anomaly" in flags[0].reason
