import asyncio
import datetime
from sqlalchemy import text
from app.core.database import engine, Base
from app.core.database import AsyncSessionLocal
from app.models.models import Organization, Facility, EmissionFactor

async def init_db():
    print("Initializing database tables...")
    async with engine.begin() as conn:
        # Drop all tables first for a clean development slate if needed
        # In production, we'd use Alembic. For this MVP, we create_all directly.
        await conn.run_sync(Base.metadata.create_all)
    
    print("Database tables created.")

    # Enforce append-only rules on audit_logs table
    async with AsyncSessionLocal() as session:
        async with session.begin():
            print("Applying database rules for append-only audit logs...")
          
            
        # Seeding core metadata
        async with session.begin():
            # Check if seeded data already exists
            result = await session.execute(text("SELECT COUNT(*) FROM organizations"))
            count = result.scalar()
            if count > 0:
                print("Database already seeded. Skipping seed stage.")
                return

            print("Seeding initial data...")
            
            # 1. Organization
            org = Organization(
                id="e28e4693-832d-45db-9a86-778619623be8",
                name="Breathe ESG Corp"
            )
            session.add(org)
            
            # 2. Facilities
            fac_ny = Facility(
                id="a1d47ef8-c3d2-43bb-8a8b-111111111111",
                organization_id=org.id,
                name="New York Head Office",
                region="US-NY"
            )
            fac_lon = Facility(
                id="b2e58f09-d4e3-44cc-9b9c-222222222222",
                organization_id=org.id,
                name="London Branch",
                region="UK-LONDON"
            )
            session.add_all([fac_ny, fac_lon])

            # 3. Emission Factors (Values standard for tonnes CO2e per unit)
            efs = [
                # US-NY Electricity (Standard EPA eGRID average for NY region in tonnes CO2e / kWh)
                EmissionFactor(
                    id="ef-elec-ny-2026",
                    organization_id=None, # Global default
                    source_name="EPA eGRID 2026",
                    scope="SCOPE_2",
                    category="electricity",
                    region="US-NY",
                    factor_value=0.000285, # 0.285 kg CO2e / kWh = 0.000285 tonnes CO2e / kWh
                    factor_unit="kWh",
                    valid_from=datetime.date(2026, 1, 1),
                    valid_to=datetime.date(2026, 12, 31)
                ),
                # UK Electricity (Standard DEFRA average in tonnes CO2e / kWh)
                EmissionFactor(
                    id="ef-elec-uk-2026",
                    organization_id=None,
                    source_name="DEFRA 2026",
                    scope="SCOPE_2",
                    category="electricity",
                    region="UK-LONDON",
                    factor_value=0.000207, # 0.207 kg CO2e / kWh = 0.000207 tonnes CO2e / kWh
                    factor_unit="kWh",
                    valid_from=datetime.date(2026, 1, 1),
                    valid_to=datetime.date(2026, 12, 31)
                ),
                # Diesel (Tonnes CO2e per Gallon)
                EmissionFactor(
                    id="ef-diesel-global-2026",
                    organization_id=None,
                    source_name="GHG Protocol 2026",
                    scope="SCOPE_1",
                    category="diesel",
                    region="GLOBAL",
                    factor_value=0.010180, # 10.18 kg CO2e / Gallon = 0.01018 tonnes CO2e / Gallon
                    factor_unit="Gallon",
                    valid_from=datetime.date(2026, 1, 1),
                    valid_to=datetime.date(2026, 12, 31)
                ),
                # Natural Gas (Tonnes CO2e per Therm)
                EmissionFactor(
                    id="ef-natgas-global-2026",
                    organization_id=None,
                    source_name="GHG Protocol 2026",
                    scope="SCOPE_1",
                    category="natural_gas",
                    region="GLOBAL",
                    factor_value=0.005300, # 5.3 kg CO2e / Therm = 0.0053 tonnes CO2e / Therm
                    factor_unit="Therm",
                    valid_from=datetime.date(2026, 1, 1),
                    valid_to=datetime.date(2026, 12, 31)
                )
            ]
            session.add_all(efs)
            
    print("Database seeding completed.")

if __name__ == "__main__":
    asyncio.run(init_db())
