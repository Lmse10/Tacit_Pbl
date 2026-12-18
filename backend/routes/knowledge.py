
from datetime import datetime, timezone
import re
import sys
import unicodedata
from uuid import uuid4
from pathlib import Path
from typing import Optional, Literal

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from pydantic import BaseModel, Field

from auth import get_current_user
from audio_translation import detect_audio_language, translate_business_audio

PROJECT_ROOT = Path(__file__).resolve().parents[2]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from extraction import (  # noqa: E402
    analyze_submission_gaps,
    combine_submission_and_answers,
    extract_knowledge,
)
from config import (  # noqa: E402
    GROQ_API_KEY,
    GROQ_MODEL,
    GROQ_WHISPER_MODEL,
    MAX_AUDIO_FILE_SIZE_BYTES,
    SUPPORTED_AUDIO_CONTENT_TYPES,
)
from groq import Groq  # noqa: E402


router = APIRouter(
    prefix="/knowledge",
    tags=["Knowledge"]
)


def _audio_language(transcription, transcript: str) -> tuple[str, str | None]:
    """Classify Whisper output without assuming the recording is Kannada."""
    detected = getattr(transcription, "language", None)
    if isinstance(transcription, dict):
        detected = transcription.get("language", detected)
    detected = detect_audio_language(transcript, str(detected or ""))
    if detected == "mixed":
        return "mixed", None
    if detected == "kn" and any("\u0c80" <= char <= "\u0cff" for char in transcript):
        return "kannada", None
    if detected == "en":
        return "english", None
    if detected == "kn":
        return "kannada", "Whisper detected Kannada but returned no Kannada-script text. Review and correct the transcript before submitting."
    return "uncertain", "Speech language could not be confirmed. Review and correct the transcript before submitting."


def _transcription_confidence(transcription) -> tuple[str, str | None]:
    """Use Whisper segment diagnostics when present; otherwise surface uncertainty."""
    segments = getattr(transcription, "segments", None)
    if isinstance(transcription, dict):
        segments = transcription.get("segments", segments)
    if not segments:
        return "unknown", "Transcription confidence is unavailable. Review names and financial amounts carefully."

    avg_logprobs = []
    no_speech_probs = []
    for segment in segments:
        get = segment.get if isinstance(segment, dict) else lambda key, default=None: getattr(segment, key, default)
        value = get("avg_logprob")
        no_speech = get("no_speech_prob")
        if isinstance(value, (int, float)):
            avg_logprobs.append(float(value))
        if isinstance(no_speech, (int, float)):
            no_speech_probs.append(float(no_speech))

    if not avg_logprobs:
        return "unknown", "Transcription confidence is unavailable. Review names and financial amounts carefully."
    if min(avg_logprobs) < -1.0 or (no_speech_probs and max(no_speech_probs) >= 0.6):
        return "low", "Transcription confidence is low. Check names and every financial amount before submitting."
    if min(avg_logprobs) < -0.6 or (no_speech_probs and max(no_speech_probs) >= 0.35):
        return "medium", "Review the transcript carefully, especially names and financial amounts."
    return "high", None


def _translate_kannada_preserving_numbers(groq_client, transcript: str) -> tuple[str, bool]:
    """Compatibility wrapper for the shared, review-first business translator."""
    return translate_business_audio(groq_client, GROQ_MODEL, transcript)


# ---------------------------------------------------------
# INPUT MODELS
# ---------------------------------------------------------

class KnowledgeSubmission(BaseModel):
    source_type: str = "text"
    raw_text: str
    allow_duplicate: bool = False


class AudioTranslationRequest(BaseModel):
    original_transcript: str = Field(min_length=1, max_length=10000)
    language: Literal["kn", "en", "auto"] = "kn"


class QAItem(BaseModel):
    question: str
    answer: str


class KnowledgeCaptureRequest(BaseModel):
    source_type: str = "text"
    raw_text: str
    qa_history: list[QAItem] = Field(default_factory=list)
    original_transcript: Optional[str] = None
    allow_duplicate: bool = False


class EntityInput(BaseModel):
    entity_type: Literal["customer", "supplier", "product"]
    name: str
    relationship_type: str = "mentioned"
    description: Optional[str] = None
    details: dict = Field(default_factory=dict)


class KnowledgeRecordInput(BaseModel):
    source_id: str
    category: Optional[str] = None
    knowledge_type: Optional[str] = "observation"
    title: Optional[str] = None
    decision: Optional[str] = None
    reason: Optional[str] = None
    condition_text: Optional[str] = None
    exception_text: Optional[str] = None
    previous_experience: Optional[str] = None
    risk: Optional[str] = None
    advice: Optional[str] = None
    related_entity: Optional[str] = None
    entities: list[EntityInput] = Field(default_factory=list)


class KnowledgeRecordUpdate(BaseModel):
    category: Optional[str] = None
    knowledge_type: Optional[str] = None
    title: Optional[str] = None
    decision: Optional[str] = None
    reason: Optional[str] = None
    condition_text: Optional[str] = None
    exception_text: Optional[str] = None
    previous_experience: Optional[str] = None
    risk: Optional[str] = None
    advice: Optional[str] = None
    related_entity: Optional[str] = None
    change_reason: str


# ---------------------------------------------------------
# HELPER FUNCTION
# ---------------------------------------------------------

def normalize_entity_name(name: str) -> str:
    return re.sub(r"\s+", " ", name.strip()).casefold()


def _require_submit_business_id(memberships: list) -> str:
    allowed_memberships = [
        membership
        for membership in memberships
        if membership["role"] in ["owner", "successor"]
    ]
    if not allowed_memberships:
        raise HTTPException(
            status_code=403,
            detail="Only business owners and successors can submit knowledge"
        )
    return allowed_memberships[0]["business_id"]


def _normalize_knowledge_text(value: str) -> str:
    normalized = unicodedata.normalize("NFKC", value).casefold()
    return " ".join("".join(char if char.isalnum() else " " for char in normalized).split())


def _reviewed_source_text(value: str | None) -> str:
    if not value:
        return ""
    marker = "Reviewed English translation:\n"
    if marker in value:
        return value.rsplit(marker, 1)[1]
    return value


def _find_duplicate_knowledge(client, business_id: str, submitted_text: str) -> dict | None:
    exact = submitted_text
    normalized = _normalize_knowledge_text(exact)
    if not normalized:
        return None

    records = []
    offset = 0
    page_size = 500
    while True:
        page = (
            client.table("knowledge_records")
            .select("id,source_id,title,decision,reason,condition_text,exception_text,previous_experience,risk,advice,related_entity,verification_status")
            .eq("business_id", business_id)
            .in_("verification_status", ["pending", "approved"])
            .range(offset, offset + page_size - 1)
            .execute()
        ).data or []
        records.extend(page)
        if len(page) < page_size:
            break
        offset += page_size

    source_ids = list({record.get("source_id") for record in records if record.get("source_id")})
    if not source_ids:
        return None

    sources = {}
    for start in range(0, len(source_ids), page_size):
        source_page = (
            client.table("knowledge_sources")
            .select("id,raw_text,created_at")
            .eq("business_id", business_id)
            .in_("id", source_ids[start:start + page_size])
            .execute()
        ).data or []
        sources.update({source["id"]: source for source in source_page})

    for record in records:
        source = sources.get(record.get("source_id"))
        if not source:
            continue
        existing_text = _reviewed_source_text(source.get("raw_text"))
        if existing_text == exact:
            match_type = "exact"
        elif _normalize_knowledge_text(existing_text) == normalized:
            match_type = "normalized"
        else:
            continue
        title = (record.get("title") or "").strip()
        description = next((str(record.get(field) or "").strip() for field in (
            "decision", "reason", "condition_text", "exception_text",
            "previous_experience", "risk", "advice", "related_entity",
        ) if str(record.get(field) or "").strip()), "")
        return {
            "id": record["id"],
            "title": title or description[:160] or "",
            "preview": existing_text[:500],
            "submitted_at": source.get("created_at"),
            "status": record.get("verification_status"),
            "match_type": match_type,
        }
    return None


@router.post("/duplicates/check")
def check_knowledge_duplicate(
    submission: KnowledgeSubmission,
    auth_data: dict = Depends(get_current_user),
):
    if not submission.raw_text or not submission.raw_text.strip():
        raise HTTPException(status_code=400, detail="Knowledge submission cannot be empty")
    business_id = _require_submit_business_id(auth_data["memberships"])
    try:
        duplicate = _find_duplicate_knowledge(auth_data["client"], business_id, submission.raw_text)
        return {"duplicate": duplicate}
    except HTTPException:
        raise
    except Exception as error:
        print("Knowledge duplicate check error:", repr(error))
        raise HTTPException(status_code=500, detail="Unable to check for duplicate knowledge")


def _save_source_and_extract(
    client,
    user_id: str,
    business_id: str,
    source_type: str,
    original_raw_text: str,
    extraction_text: str,
    stored_source_text: Optional[str] = None,
    allow_duplicate: bool = False,
) -> dict:
    duplicate = _find_duplicate_knowledge(client, business_id, original_raw_text)
    if duplicate and not allow_duplicate:
        raise HTTPException(status_code=409, detail={"duplicate": duplicate})

    try:
        permission_check = (
            client.rpc(
                "can_submit_knowledge",
                {"target_business_id": business_id}
            )
            .execute()
        )
        print("DEBUG RLS PERMISSION CHECK:", permission_check.data)
    except Exception as rpc_err:
        print("DEBUG RLS PERMISSION CHECK SKIPPED:", rpc_err)

    # Save original knowledge source (preserving original raw_text)
    source_response = (
        client.table("knowledge_sources")
        .insert({
            "business_id": business_id,
            "submitted_by": user_id,
            "source_type": source_type,
            "raw_text": stored_source_text or original_raw_text,
            "processing_status": "pending"
        })
        .execute()
    )

    if not source_response.data:
        raise HTTPException(
            status_code=500,
            detail="Knowledge source could not be saved"
        )

    source = source_response.data[0]
    source_id = source["id"]

    # Extract structured knowledge records via Groq
    extracted_records = extract_knowledge(
        submission_text=extraction_text,
        source_id=source_id,
    )

    allowed_fields = [
        "category",
        "title",
        "decision",
        "reason",
        "condition_text",
        "exception_text",
        "previous_experience",
        "risk",
        "advice",
        "related_entity",
    ]

    records_to_insert = []
    for record in extracted_records:
        record_data = {
            field: record.get(field)
            for field in allowed_fields
        }
        record_data.update({
            "business_id": business_id,
            "source_id": source_id,
            "verification_status": "pending",
        })
        records_to_insert.append(record_data)

    saved_records = []
    if records_to_insert:
        records_response = (
            client.table("knowledge_records")
            .insert(records_to_insert)
            .execute()
        )
        saved_records = records_response.data or []
        if len(saved_records) != len(records_to_insert):
            raise Exception("Not all extracted records were saved")

    return {
        "message": "Knowledge submitted and processed successfully",
        "source_id": source_id,
        "extraction_count": len(extracted_records),
        "saved_count": len(saved_records),
        "records": saved_records,
    }


# ---------------------------------------------------------
# SUBMIT ORIGINAL KNOWLEDGE SOURCE AND EXTRACT RECORDS
# ---------------------------------------------------------

@router.post("/submit")
def submit_knowledge(
    submission: KnowledgeSubmission,
    auth_data: dict = Depends(get_current_user)
):
    if not submission.raw_text or not submission.raw_text.strip():
        raise HTTPException(
            status_code=400,
            detail="Knowledge submission cannot be empty"
        )

    user = auth_data["user"]
    client = auth_data["client"]
    business_id = _require_submit_business_id(auth_data["memberships"])

    try:
        return _save_source_and_extract(
            client=client,
            user_id=str(user.id),
            business_id=business_id,
            source_type=submission.source_type,
            original_raw_text=submission.raw_text,
            extraction_text=submission.raw_text,
            allow_duplicate=submission.allow_duplicate,
        )

    except HTTPException:
        raise

    except Exception as error:
        print("Knowledge submission error:", repr(error))
        raise HTTPException(
            status_code=500,
            detail="Knowledge submission or extraction failed"
        )


# ---------------------------------------------------------
# CONVERSATIONAL KNOWLEDGE CAPTURE (FOLLOW-UP Q&A)
# ---------------------------------------------------------

@router.post("/capture/analyze")
def analyze_knowledge_capture(
    payload: KnowledgeCaptureRequest,
    auth_data: dict = Depends(get_current_user)
):
    if not payload.raw_text or not payload.raw_text.strip():
        raise HTTPException(
            status_code=400,
            detail="Knowledge submission cannot be empty"
        )

    _require_submit_business_id(auth_data["memberships"])
    max_questions = 3

    try:
        history_dicts = [item.model_dump() for item in payload.qa_history]
        analysis = analyze_submission_gaps(
            raw_text=payload.raw_text,
            qa_history=history_dicts,
            max_questions=max_questions,
        )
        return {
            "needs_clarification": bool(analysis.get("needs_clarification", False)),
            "follow_up_question": analysis.get("follow_up_question"),
            "missing_fields": analysis.get("missing_fields", []),
            "questions_asked": len(history_dicts),
            "max_questions": max_questions,
        }

    except HTTPException:
        raise

    except Exception as error:
        print("Knowledge capture analysis error:", repr(error))
        raise HTTPException(
            status_code=500,
            detail="Unable to analyze knowledge submission"
        )


@router.post("/capture/complete")
def complete_knowledge_capture(
    payload: KnowledgeCaptureRequest,
    auth_data: dict = Depends(get_current_user)
):
    if not payload.raw_text or not payload.raw_text.strip():
        raise HTTPException(
            status_code=400,
            detail="Knowledge submission cannot be empty"
        )

    user = auth_data["user"]
    client = auth_data["client"]
    business_id = _require_submit_business_id(auth_data["memberships"])

    try:
        history_dicts = [item.model_dump() for item in payload.qa_history]
        combined_text = combine_submission_and_answers(
            raw_text=payload.raw_text,
            qa_history=history_dicts,
        )
        return _save_source_and_extract(
            client=client,
            user_id=str(user.id),
            business_id=business_id,
            source_type=payload.source_type,
            original_raw_text=payload.raw_text,
            extraction_text=combined_text,
            allow_duplicate=payload.allow_duplicate,
            stored_source_text=(
                f"Kannada transcript:\n{payload.original_transcript.strip()}\n\n"
                f"Reviewed English translation:\n{payload.raw_text.strip()}"
                if payload.original_transcript and payload.original_transcript.strip()
                else payload.raw_text
            ),
        )

    except HTTPException:
        raise

    except Exception as error:
        print("Knowledge capture completion error:", repr(error))
        raise HTTPException(
            status_code=500,
            detail="Knowledge submission or extraction failed"
        )


# ---------------------------------------------------------
# CREATE KNOWLEDGE RECORD AND LINK ENTITIES
# ---------------------------------------------------------

@router.post("/records")
def create_knowledge_record(
    record: KnowledgeRecordInput,
    auth_data: dict = Depends(get_current_user)
):
    client = auth_data["client"]
    memberships = auth_data["memberships"]

    owner_memberships = [
        membership
        for membership in memberships
        if membership["role"] == "owner"
    ]

    if not owner_memberships:
        raise HTTPException(
            status_code=403,
            detail="Only business owners can create knowledge records"
        )

    business_id = owner_memberships[0]["business_id"]

    try:
        source_response = (
            client.table("knowledge_sources")
            .select("id")
            .eq("id", record.source_id)
            .eq("business_id", business_id)
            .execute()
        )

        if not source_response.data:
            raise HTTPException(
                status_code=404,
                detail="Knowledge source not found"
            )

        record_data = record.model_dump(
            exclude={"source_id", "entities"}
        )

        record_data.update({
            "business_id": business_id,
            "source_id": record.source_id,
            "verification_status": "pending"
        })

        record_response = (
            client.table("knowledge_records")
            .insert(record_data)
            .execute()
        )

        if not record_response.data:
            raise HTTPException(
                status_code=500,
                detail="Knowledge record could not be created"
            )

        created_record = record_response.data[0]
        record_id = created_record["id"]

        linked_entities = []

        for entity in record.entities:
            normalized_name = normalize_entity_name(entity.name)

            if not normalized_name:
                continue

            existing_entity_response = (
                client.table("business_entities")
                .select("id")
                .eq("business_id", business_id)
                .eq("entity_type", entity.entity_type)
                .eq("normalized_name", normalized_name)
                .limit(1)
                .execute()
            )

            if existing_entity_response.data:
                entity_id = existing_entity_response.data[0]["id"]

            else:
                entity_response = (
                    client.table("business_entities")
                    .insert({
                        "business_id": business_id,
                        "entity_type": entity.entity_type,
                        "name": entity.name.strip(),
                        "normalized_name": normalized_name,
                        "description": entity.description,
                        "details": entity.details,
                        "verification_status": "pending",
                        "created_from_source_id": record.source_id
                    })
                    .execute()
                )

                if not entity_response.data:
                    raise Exception(
                        f"Could not create entity: {entity.name}"
                    )

                entity_id = entity_response.data[0]["id"]

            link_response = (
                client.table("knowledge_record_entities")
                .insert({
                    "business_id": business_id,
                    "knowledge_record_id": record_id,
                    "entity_id": entity_id,
                    "relationship_type": entity.relationship_type
                })
                .execute()
            )

            linked_entities.append({
                "entity_id": entity_id,
                "name": entity.name,
                "entity_type": entity.entity_type,
                "relationship_type": entity.relationship_type
            })

        return {
            "message": "Knowledge record created successfully",
            "record": created_record,
            "linked_entities": linked_entities
        }

    except HTTPException:
        raise

    except Exception as error:
        print("Knowledge record creation error:", error)

        raise HTTPException(
            status_code=500,
            detail="Unable to create knowledge record or link its entities"
        )


# ---------------------------------------------------------
# GET APPROVED KNOWLEDGE
# ---------------------------------------------------------

@router.get("/approved")
def get_approved_knowledge(
    auth_data: dict = Depends(get_current_user)
):
    client = auth_data["client"]
    memberships = auth_data["memberships"]

    business_ids = [
        membership["business_id"]
        for membership in memberships
    ]

    try:
        response = (
            client.table("knowledge_records")
            .select("*")
            .in_("business_id", business_ids)
            .eq("verification_status", "approved")
            .eq("is_revision", False)
            .order("created_at", desc=True)
            .execute()
        )

        return {
            "message": "Approved knowledge retrieved successfully",
            "records": response.data or []
        }

    except Exception as error:
        print("Knowledge retrieval error:", error)

        raise HTTPException(
            status_code=500,
            detail="Unable to retrieve approved knowledge"
        )


# ---------------------------------------------------------
# CREATE A PENDING REVISION OF APPROVED KNOWLEDGE
# ---------------------------------------------------------

@router.put("/records/{record_id}")
def update_knowledge_record(
    record_id: str,
    update: KnowledgeRecordUpdate,
    auth_data: dict = Depends(get_current_user)
):
    client = auth_data["client"]
    memberships = auth_data["memberships"]

    owner_business_ids = [
        membership["business_id"]
        for membership in memberships
        if membership["role"] == "owner"
    ]

    if not owner_business_ids:
        raise HTTPException(
            status_code=403,
            detail="Only business owners can edit knowledge records"
        )

    try:
        record_response = (
            client.table("knowledge_records")
            .select("*")
            .eq("id", record_id)
            .execute()
        )

        if not record_response.data:
            raise HTTPException(
                status_code=404,
                detail="Knowledge record not found"
            )

        original_record = record_response.data[0]
        business_id = original_record["business_id"]

        if business_id not in owner_business_ids:
            raise HTTPException(
                status_code=403,
                detail="You cannot edit this business's knowledge"
            )

        if original_record["verification_status"] != "approved":
            raise HTTPException(
                status_code=400,
                detail="Only approved knowledge records can be revised"
            )

        if original_record.get("is_revision", False):
            raise HTTPException(
                status_code=400,
                detail="A revision record cannot be revised directly"
            )

        pending_revision = (
            client.table("knowledge_records")
            .select("id")
            .eq("parent_record_id", record_id)
            .eq("is_revision", True)
            .eq("verification_status", "pending")
            .limit(1)
            .execute()
        )

        if pending_revision.data:
            raise HTTPException(
                status_code=409,
                detail="A pending revision already exists for this record"
            )

        update_data = update.model_dump(
            exclude={"change_reason"},
            exclude_unset=True
        )

        if not update_data:
            raise HTTPException(
                status_code=400,
                detail="No knowledge fields were provided for revision"
            )

        revision_fields = [
            "category",
            "knowledge_type",
            "title",
            "decision",
            "reason",
            "condition_text",
            "exception_text",
            "previous_experience",
            "risk",
            "advice",
            "related_entity"
        ]

        revision_data = {
            field: original_record.get(field)
            for field in revision_fields
        }

        revision_data.update(update_data)

        revision_data.update({
            "business_id": business_id,
            "source_id": original_record.get("source_id"),
            "verification_status": "pending",
            "approved_by": None,
            "approved_at": None,
            "parent_record_id": record_id,
            "is_revision": True,
            "revision_reason": update.change_reason,
            "updated_at": datetime.now(timezone.utc).isoformat()
        })

        revision_response = (
            client.table("knowledge_records")
            .insert(revision_data)
            .execute()
        )

        if not revision_response.data:
            raise HTTPException(
                status_code=500,
                detail="Pending revision could not be created"
            )

        revision = revision_response.data[0]

        return {
            "message": "Revision submitted successfully for owner approval",
            "original_record_id": record_id,
            "revision": revision
        }

    except HTTPException:
        raise

    except Exception as error:
        print("Knowledge revision error:", error)

        raise HTTPException(
            status_code=500,
            detail="Unable to submit knowledge revision"
        )


# ---------------------------------------------------------
# GET BUSINESS ENTITIES
# ---------------------------------------------------------

@router.get("/entities")
def get_business_entities(
    auth_data: dict = Depends(get_current_user)
):
    client = auth_data["client"]
    memberships = auth_data["memberships"]

    try:
        visible_entities = []

        for membership in memberships:
            business_id = membership["business_id"]
            role = membership["role"]

            query = (
                client.table("business_entities")
                .select("*")
                .eq("business_id", business_id)
            )

            if role == "owner":
                pass

            elif role == "successor":
                query = query.eq("verification_status", "verified")

            else:
                continue

            response = (
                query
                .order("created_at", desc=True)
                .execute()
            )

            visible_entities.extend(response.data or [])

        return {
            "message": "Business entities retrieved successfully",
            "entities": visible_entities
        }

    except Exception as error:
        print("Entity retrieval error:", error)

        raise HTTPException(
            status_code=500,
            detail="Unable to retrieve business entities"
        )


# ---------------------------------------------------------
# VERIFY BUSINESS ENTITIES
# ---------------------------------------------------------

class EntityVerificationInput(BaseModel):
    status: Literal["verified", "rejected"]


@router.put("/entities/{entity_id}/verify")
def verify_business_entity(
    entity_id: str,
    verification: EntityVerificationInput,
    auth_data: dict = Depends(get_current_user)
):
    client = auth_data["client"]
    memberships = auth_data["memberships"]

    owner_business_ids = [
        membership["business_id"]
        for membership in memberships
        if membership["role"] == "owner"
    ]

    if not owner_business_ids:
        raise HTTPException(
            status_code=403,
            detail="Only business owners can verify or reject entities"
        )

    try:
        entity_response = (
            client.table("business_entities")
            .select("*")
            .eq("id", entity_id)
            .execute()
        )

        if not entity_response.data:
            raise HTTPException(
                status_code=404,
                detail="Business entity not found"
            )

        entity = entity_response.data[0]

        if entity["business_id"] not in owner_business_ids:
            raise HTTPException(
                status_code=403,
                detail="You cannot modify this business's entity"
            )

        update_response = (
            client.table("business_entities")
            .update({
                "verification_status": verification.status
            })
            .eq("id", entity_id)
            .eq("business_id", entity["business_id"])
            .execute()
        )

        return {
            "message": f"Business entity {verification.status} successfully",
            "entity": update_response.data
        }

    except HTTPException:
        raise

    except Exception as error:
        print("Entity verification error:", error)

        raise HTTPException(
            status_code=500,
            detail="Unable to update entity verification status"
        )


# ---------------------------------------------------------
# UPLOAD KNOWLEDGE FILE
# ---------------------------------------------------------

@router.post("/audio/transcribe")
async def transcribe_knowledge_audio(
    file: UploadFile = File(...),
    auth_data: dict = Depends(get_current_user),
):
    """Transcribe audio with automatic language detection and return reviewable English."""
    _require_submit_business_id(auth_data["memberships"])

    content_type = (file.content_type or "").lower().split(";")[0].strip()
    extension = Path(file.filename or "").suffix.lower()
    allowed_extensions = SUPPORTED_AUDIO_CONTENT_TYPES.get(content_type)
    if not allowed_extensions or extension not in allowed_extensions:
        await file.close()
        raise HTTPException(status_code=400, detail="Unsupported audio file type.")

    audio_bytes = await file.read(MAX_AUDIO_FILE_SIZE_BYTES + 1)
    await file.close()
    if not audio_bytes:
        raise HTTPException(status_code=400, detail="Audio file is empty.")
    if len(audio_bytes) > MAX_AUDIO_FILE_SIZE_BYTES:
        raise HTTPException(status_code=413, detail="Audio file exceeds the 25 MB limit.")

    # Reject obvious MIME/extension spoofing before forwarding content to Groq.
    if extension == ".mp3":
        valid_signature = audio_bytes.startswith(b"ID3") or (
            len(audio_bytes) >= 2
            and audio_bytes[0] == 0xFF
            and (audio_bytes[1] & 0xE0) == 0xE0
        )
    elif extension == ".wav":
        valid_signature = len(audio_bytes) >= 12 and audio_bytes.startswith(b"RIFF") and audio_bytes[8:12] == b"WAVE"
    elif extension in (".m4a", ".mp4"):
        valid_signature = len(audio_bytes) >= 8 and audio_bytes[4:8] == b"ftyp"
    elif extension == ".webm":
        valid_signature = audio_bytes.startswith(b"\x1aE\xdf\xa3")
    elif extension == ".ogg":
        valid_signature = audio_bytes.startswith(b"OggS")
    elif extension == ".flac":
        valid_signature = audio_bytes.startswith(b"fLaC")
    else:
        valid_signature = False
    if not valid_signature:
        raise HTTPException(status_code=400, detail="Audio content does not match the selected file type.")
    if not GROQ_API_KEY:
        raise HTTPException(status_code=503, detail="Audio transcription is not configured.")

    safe_filename = f"audio{extension}"
    try:
        groq_client = Groq(api_key=GROQ_API_KEY)
        transcription = groq_client.audio.transcriptions.create(
            file=(safe_filename, audio_bytes),
            model=GROQ_WHISPER_MODEL,
            response_format="verbose_json",
        )
        if isinstance(transcription, str):
            original_transcript = transcription
        elif isinstance(transcription, dict):
            original_transcript = transcription.get("text", "")
        else:
            original_transcript = getattr(transcription, "text", "")
        original_transcript = (original_transcript or "").strip()
        if not original_transcript:
            raise HTTPException(status_code=422, detail="No speech could be transcribed from this audio.")

        language, language_warning = _audio_language(transcription, original_transcript)
        confidence, confidence_warning = _transcription_confidence(transcription)
        translation_warning = None
        translation_valid = True
        translation_error = None
        if language in {"kannada", "mixed"}:
            try:
                english_translation, translation_valid = _translate_kannada_preserving_numbers(
                    groq_client, original_transcript
                )
            except Exception:
                english_translation, translation_valid = "", False
            translation_warning = "Translation confidence is not available. Compare the English text with the original transcript, especially names, business terms, and spoken numbers."
            if not translation_valid:
                english_translation = ""
                translation_error = "Translation failed. Retry translation or enter the English text manually."
                translation_warning = translation_error
        elif language == "uncertain":
            english_translation, translation_valid = "", False
            translation_error = "Speech language could not be confirmed. Retry translation as Kannada or enter the English text manually."
            translation_warning = translation_error
        else:
            # English text is already the English review text; do not translate it again.
            english_translation = original_transcript
        if translation_valid and not english_translation:
            raise HTTPException(status_code=502, detail="The transcript was created, but translation returned no text.")
        return {
            "original_transcript": original_transcript,
            "english_translation": english_translation if translation_valid else "",
            "language": language,
            "confidence": confidence,
            "warning": " | ".join(
                item for item in (language_warning, confidence_warning, translation_warning) if item
            ) or None,
            "translation_valid": translation_valid,
            "translation_error": translation_error,
        }
    except HTTPException:
        raise
    except Exception:
        # Do not log audio, transcripts, credentials, or provider exception details.
        raise HTTPException(status_code=502, detail="Audio transcription or translation failed. Please retry.")


@router.post("/audio/translate")
def translate_knowledge_audio_transcript(
    request: AudioTranslationRequest,
    auth_data: dict = Depends(get_current_user),
):
    """Retry only translation for an audio transcript retained by the client."""
    _require_submit_business_id(auth_data["memberships"])
    transcript = request.original_transcript.strip()
    detected_language = detect_audio_language(transcript)
    if request.language == "en" and detected_language in {"en", "unknown"}:
        return {
            "original_transcript": transcript,
            "english_translation": transcript,
            "language": "english",
            "translation_valid": True,
            "translation_error": None,
            "warning": None,
        }
    if detected_language == "en" and request.language == "auto":
        return {
            "original_transcript": transcript,
            "english_translation": transcript,
            "language": "english",
            "translation_valid": True,
            "translation_error": None,
            "warning": None,
        }
    if request.language == "auto" and detected_language == "unknown":
        return {
            "original_transcript": transcript,
            "english_translation": "",
            "language": "uncertain",
            "translation_valid": False,
            "translation_error": "Speech language could not be confirmed. Retry translation as Kannada or enter the English text manually.",
            "warning": "Speech language could not be confirmed. Retry translation as Kannada or enter the English text manually.",
        }
    if not GROQ_API_KEY:
        raise HTTPException(status_code=503, detail="Audio translation is not configured.")
    try:
        groq_client = Groq(api_key=GROQ_API_KEY)
        english_translation, valid = translate_business_audio(groq_client, GROQ_MODEL, transcript)
    except Exception:
        english_translation, valid = "", False
    error = None if valid else "Translation failed. Retry translation or enter the English text manually."
    warning = (
        "Translation confidence is not available. Compare the English text with the original transcript, especially names, business terms, and spoken numbers."
        if valid else error
    )
    return {
        "original_transcript": transcript,
        "english_translation": english_translation if valid else "",
        "language": "mixed" if detected_language == "mixed" else "kannada",
        "translation_valid": valid,
        "translation_error": error,
        "warning": warning,
    }


@router.post("/upload")
async def upload_knowledge_file(
    file: UploadFile = File(...),
    auth_data: dict = Depends(get_current_user)
):
    MAX_FILE_SIZE = 50 * 1024 * 1024

    allowed_types = {
        "audio/mpeg": {".mp3"},
        "audio/wav": {".wav"},
        "audio/mp4": {".m4a", ".mp4"},
        "audio/webm": {".webm"},
        "application/pdf": {".pdf"}
    }

    content_type = file.content_type
    extension = Path(file.filename or "").suffix.lower()

    if content_type not in allowed_types:
        raise HTTPException(
            status_code=400,
            detail="Unsupported file type."
        )

    if extension not in allowed_types[content_type]:
        raise HTTPException(
            status_code=400,
            detail="File extension does not match the supported file type."
        )

    file_bytes = await file.read(MAX_FILE_SIZE + 1)
    await file.close()

    if len(file_bytes) > MAX_FILE_SIZE:
        raise HTTPException(
            status_code=400,
            detail="File exceeds the 50 MB limit."
        )

    user = auth_data["user"]
    client = auth_data["client"]
    memberships = auth_data["memberships"]

    authorised_memberships = [
        membership for membership in memberships
        if membership["role"] in ("owner", "successor")
    ]

    if not authorised_memberships:
        raise HTTPException(
            status_code=403,
            detail="Only owners and successors can upload knowledge files."
        )

    business_id = authorised_memberships[0]["business_id"]
    user_id = str(user.id)

    folder = "audio" if content_type.startswith("audio/") else "documents"
    source_type = "voice" if folder == "audio" else "document"

    object_path = (
        f"{business_id}/{user_id}/{folder}/{uuid4()}{extension}"
    )

    print("UPLOAD BUCKET:", "tacit-documents")
    print("UPLOAD PATH:", object_path)
    print("BUSINESS ID:", business_id)
    print("USER ID:", user_id)

    try:
        client.storage.from_("tacit-documents").upload(
            object_path,
            file_bytes,
            file_options={
                "content-type": content_type,
                "upsert": "false"
            }
        )

        source_data = {
            "business_id": business_id,
            "submitted_by": user_id,
            "source_type": source_type,
            "raw_text": None,
            "file_path": object_path,
            "processing_status": "pending"
        }

        result = (
            client.table("knowledge_sources")
            .insert(source_data)
            .execute()
        )

        return {
            "message": "File uploaded successfully.",
            "source": result.data[0] if result.data else None
        }

    except HTTPException:
        raise

    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"File upload failed: {str(e)}"
        )


# ---------------------------------------------------------
# TEMPORARY DEBUG IDENTITY ENDPOINT
# ---------------------------------------------------------



