import uuid
from typing import Any, Dict, Optional
from sqlalchemy.ext.asyncio import AsyncSession
from app.models.models import AuditLog

class AuditService:
    @staticmethod
    async def log_action(
        db: AsyncSession,
        actor_id: str,
        action_type: str,
        target_entity: str,
        target_id: str,
        before_state: Optional[Dict[str, Any]] = None,
        after_state: Optional[Dict[str, Any]] = None,
        justification: Optional[str] = None,
        ip_address: str = "127.0.0.1",
        user_agent: Optional[str] = None
    ) -> AuditLog:
        """
        Creates an immutable audit log entry recording state transitions or actions.
        """
        audit_entry = AuditLog(
            id=str(uuid.uuid4()),
            actor_id=actor_id,
            action_type=action_type,
            target_entity=target_entity,
            target_id=target_id,
            before_state=before_state,
            after_state=after_state,
            justification=justification,
            ip_address=ip_address,
            user_agent=user_agent
        )
        db.add(audit_entry)
        await db.flush() # Ensure it gets written within the current transaction
        return audit_entry

audit_service = AuditService()
