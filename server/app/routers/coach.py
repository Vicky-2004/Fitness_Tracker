"""Authenticated Personal Fitness Coach API routes backed by LangGraph and SQLAlchemy."""

from datetime import timedelta

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.config import get_settings
from app.database import get_db
from app.models import CoachMessage, CoachThread, User, new_document_id, utc_now
from app.schemas import (
    CoachChatRequest,
    CoachChatResponse,
    CoachMessageResponse,
    CoachThreadDetailResponse,
    CoachThreadSummary,
    format_utc_iso,
)
from app.services.coach_service import (
    delete_coach_checkpoint_thread,
    run_coach_turn,
)
from app.utils import (
    GEMINI_SERVICE_EXCEPTIONS,
    SlidingWindowRateLimiter,
    gemini_error_to_http_exception,
    get_owned_record_or_404,
)

router = APIRouter(prefix="/api/coach", tags=["Coach"])

coach_rate_limiter = SlidingWindowRateLimiter(
    limit_message="Too many coach messages. Please wait a minute and try again."
)


def reset_coach_rate_limiter() -> None:
    """Reset in-memory Coach rate-limit state (for automated tests)."""
    coach_rate_limiter.reset()


def _build_thread_title(first_message: str) -> str:
    """Create a concise conversation title from the user's opening prompt."""
    normalized = " ".join(first_message.split())
    if len(normalized) <= 60:
        return normalized or "Fitness Coach Chat"
    return normalized[:57].rstrip() + "..."


def _build_preview(content: str | None) -> str | None:
    """Create a compact single-line preview of the latest message."""
    if not content:
        return None
    normalized = " ".join(content.split())
    if len(normalized) <= 80:
        return normalized
    return normalized[:77].rstrip() + "..."


def _serialize_thread_summary(
    thread: CoachThread,
    *,
    message_count: int,
    last_message_preview: str | None,
) -> CoachThreadSummary:
    return CoachThreadSummary(
        id=thread.id,
        documentId=thread.document_id,
        title=thread.title,
        messageCount=message_count,
        lastMessagePreview=last_message_preview,
        createdAt=format_utc_iso(thread.created_at),
        updatedAt=format_utc_iso(thread.updated_at),
    )


@router.get("/threads", response_model=list[CoachThreadSummary])
def list_coach_threads(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[CoachThreadSummary]:
    """List coaching conversation threads belonging to the authenticated user."""
    threads = list(
        db.scalars(
            select(CoachThread)
            .where(CoachThread.user_id == current_user.id)
            .order_by(CoachThread.updated_at.desc(), CoachThread.id.desc())
        ).all()
    )
    if not threads:
        return []

    thread_ids = [t.id for t in threads]
    agg_rows = db.execute(
        select(
            CoachMessage.thread_id,
            func.count(CoachMessage.id),
            func.max(CoachMessage.id),
        )
        .where(
            CoachMessage.user_id == current_user.id,
            CoachMessage.thread_id.in_(thread_ids),
        )
        .group_by(CoachMessage.thread_id)
    ).all()

    counts: dict[int, int] = {}
    latest_msg_ids: list[int] = []
    thread_by_latest_msg_id: dict[int, int] = {}
    for thread_id, msg_count, max_msg_id in agg_rows:
        counts[thread_id] = int(msg_count or 0)
        if max_msg_id is not None:
            latest_msg_ids.append(int(max_msg_id))
            thread_by_latest_msg_id[int(max_msg_id)] = thread_id

    previews: dict[int, str | None] = {}
    if latest_msg_ids:
        latest_rows = db.execute(
            select(CoachMessage.id, CoachMessage.content).where(
                CoachMessage.id.in_(latest_msg_ids),
                CoachMessage.user_id == current_user.id,
            )
        ).all()
        for msg_id, content in latest_rows:
            previews[thread_by_latest_msg_id[msg_id]] = _build_preview(content)

    return [
        _serialize_thread_summary(
            thread,
            message_count=counts.get(thread.id, 0),
            last_message_preview=previews.get(thread.id),
        )
        for thread in threads
    ]


@router.get("/threads/{thread_id}", response_model=CoachThreadDetailResponse)
def get_coach_thread(
    thread_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CoachThreadDetailResponse:
    """Retrieve a single coaching conversation and all messages owned by the user."""
    thread = get_owned_record_or_404(
        db, CoachThread, thread_id, current_user.id, label="Coach conversation"
    )
    messages = list(
        db.scalars(
            select(CoachMessage)
            .where(
                CoachMessage.thread_id == thread.id,
                CoachMessage.user_id == current_user.id,
            )
            .order_by(CoachMessage.created_at.asc(), CoachMessage.id.asc())
        ).all()
    )
    last_preview = _build_preview(messages[-1].content) if messages else None
    return CoachThreadDetailResponse(
        thread=_serialize_thread_summary(
            thread,
            message_count=len(messages),
            last_message_preview=last_preview,
        ),
        messages=[
            CoachMessageResponse.from_orm_message(msg, thread.document_id)
            for msg in messages
        ],
    )


@router.delete("/threads/{thread_id}")
def delete_coach_thread(
    thread_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, object]:
    """Delete a coaching conversation thread and its memory for the authenticated user."""
    thread = get_owned_record_or_404(
        db, CoachThread, thread_id, current_user.id, label="Coach conversation"
    )
    deleted_id = thread.id
    deleted_document_id = thread.document_id
    db.delete(thread)
    db.commit()
    delete_coach_checkpoint_thread(current_user.id, deleted_document_id)
    return {"deleted": True, "id": deleted_id, "documentId": deleted_document_id}


@router.post("/chat", response_model=CoachChatResponse)
def chat_with_coach(
    payload: CoachChatRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CoachChatResponse:
    """Send a message to the LangGraph Personal Fitness Coach and persist conversation memory."""
    settings = get_settings()
    coach_rate_limiter.check_and_consume(
        user_id=current_user.id,
        max_requests=settings.coach_rate_limit_requests,
        window_seconds=settings.coach_rate_limit_window_seconds,
    )

    thread: CoachThread | None = None
    if payload.threadId is not None:
        thread = get_owned_record_or_404(
            db, CoachThread, payload.threadId, current_user.id, label="Coach conversation"
        )
        target_document_id = thread.document_id
        target_db_id = thread.id
    else:
        target_document_id = new_document_id()
        target_db_id = None

    try:
        turn_result = run_coach_turn(
            db=db,
            user_id=current_user.id,
            thread_document_id=target_document_id,
            thread_db_id=target_db_id,
            user_message=payload.message,
        )
    except GEMINI_SERVICE_EXCEPTIONS as exc:
        raise gemini_error_to_http_exception(exc) from exc

    now = utc_now()
    assistant_time = now + timedelta(microseconds=1)
    if thread is None:
        thread = CoachThread(
            document_id=target_document_id,
            user_id=current_user.id,
            title=_build_thread_title(payload.message),
            created_at=now,
            updated_at=assistant_time,
        )
        db.add(thread)
        db.flush()
    else:
        thread.updated_at = assistant_time
        db.add(thread)

    user_msg = CoachMessage(
        thread_id=thread.id,
        user_id=current_user.id,
        role="user",
        intent=turn_result.intent,
        content=payload.message,
        created_at=now,
    )
    assistant_msg = CoachMessage(
        thread_id=thread.id,
        user_id=current_user.id,
        role="assistant",
        intent=turn_result.intent,
        content=turn_result.reply,
        created_at=assistant_time,
    )
    db.add(user_msg)
    db.add(assistant_msg)
    db.commit()
    db.refresh(thread)
    db.refresh(user_msg)
    db.refresh(assistant_msg)

    message_count = int(
        db.scalar(
            select(func.count(CoachMessage.id)).where(
                CoachMessage.thread_id == thread.id,
                CoachMessage.user_id == current_user.id,
            )
        )
        or 0
    )

    return CoachChatResponse(
        thread=_serialize_thread_summary(
            thread,
            message_count=message_count,
            last_message_preview=_build_preview(assistant_msg.content),
        ),
        userMessage=CoachMessageResponse.from_orm_message(user_msg, thread.document_id),
        assistantMessage=CoachMessageResponse.from_orm_message(assistant_msg, thread.document_id),
        intent=turn_result.intent,
        contextSummary=turn_result.context_snapshot,
    )
