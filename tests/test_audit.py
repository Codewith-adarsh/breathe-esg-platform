import pytest
import uuid
import datetime
from sqlalchemy import text, select
from sqlalchemy.exc import ProgrammingError
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession
from app.core.config import settings
from app.models.models import Base, AuditLog

@pytest.mark.asyncio
async def test_audit_log_immutability():
    """
    Integration test asserting that PostgreSQL rules block UPDATE and DELETE queries 
    on the audit_logs table, maintaining an immutable ledger.
    """
    # Connect to the development/test database
    engine = create_async_engine(settings.DATABASE_URL)
    AsyncSessionLocal = async_sessionmaker(bind=engine, class_=AsyncSession, expire_on_commit=False)
    
    # Check if database is running and accessible (if not, skip the test gracefully)
    try:
        async with engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
    except Exception:
        pytest.skip("Local PostgreSQL database is not running or accessible. Skipping DB rule tests.")

    # Run tests on DB session
    async with AsyncSessionLocal() as session:
        # Create a test audit log row
        audit_id = str(uuid.uuid4())
        log = AuditLog(
            id=audit_id,
            actor_id=str(uuid.uuid4()),
            action_type="TEST_ACTION",
            target_entity="normalized_records",
            target_id=str(uuid.uuid4()),
            ip_address="127.0.0.1",
            timestamp=datetime.datetime.utcnow()
        )
        session.add(log)
        await session.commit()

        # 1. Attempt to UPDATE the row
        # Under PostgreSQL 'DO INSTEAD NOTHING' rules, updates should not raise errors, 
        # but the database will silently discard the change.
        await session.execute(
            text("UPDATE audit_logs SET action_type = 'TAMPERED_ACTION' WHERE id = :id"),
            {"id": audit_id}
        )
        await session.commit()

        # Fetch the row again and verify it was NOT updated
        res = await session.execute(select(AuditLog).where(AuditLog.id == audit_id))
        fresh_log = res.scalar_one()
        assert fresh_log.action_type == "TEST_ACTION", "Audit log was updated! DB Rule failed."

        # 2. Attempt to DELETE the row
        # Under PostgreSQL 'DO INSTEAD NOTHING' rules, deletes should be silently discarded.
        await session.execute(
            text("DELETE FROM audit_logs WHERE id = :id"),
            {"id": audit_id}
        )
        await session.commit()

        # Fetch the row and verify it STILL exists
        res = await session.execute(select(AuditLog).where(AuditLog.id == audit_id))
        recalled_log = res.scalar_one_or_none()
        assert recalled_log is not None, "Audit log was deleted! DB Rule failed."

        # Cleanup (For test hygiene, we drop rules temporarily to cleanup or delete using a raw statement, 
        # but since this is a test row we can keep it or delete it by dropping table or rule).
        # We can drop the rule, delete, and recreate the rule to keep database clean.
        await session.execute(text("DROP RULE no_deletes_audit_logs ON audit_logs"))
        await session.execute(text("DELETE FROM audit_logs WHERE id = :id"), {"id": audit_id})
        await session.execute(text("CREATE RULE no_deletes_audit_logs AS ON DELETE TO audit_logs DO INSTEAD NOTHING"))
        await session.commit()
    
    await engine.dispose()
