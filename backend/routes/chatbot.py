import re
import sys
from pathlib import Path
from typing import List, Literal, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel, Field
from groq import Groq

from auth import get_current_user
from audio_translation import detect_audio_language, resolve_audio_language, translate_business_audio

PROJECT_ROOT = Path(__file__).resolve().parents[2]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from chatbot import analyze_question, answer_question  # noqa: E402
from config import (  # noqa: E402
    GROQ_API_KEY,
    GROQ_MODEL,
    GROQ_WHISPER_MODEL,
    MAX_AUDIO_FILE_SIZE_BYTES,
    SUPPORTED_AUDIO_CONTENT_TYPES,
)


router = APIRouter(
    prefix="/chat",
    tags=["Chatbot"]
)


class ChatHistoryMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str


class ChatRequest(BaseModel):
    question: str = Field(min_length=1, max_length=1500)
    history: List[ChatHistoryMessage] = Field(default_factory=list)
    original_question: Optional[str] = Field(default=None, max_length=1500)


class AudioTranslationRequest(BaseModel):
    original_transcript: str = Field(min_length=1, max_length=1500)
    language: Literal["kn", "en", "auto"] = "auto"


CONFIDENTIAL_QUERY_PATTERNS = re.compile(
    r"\b(api[_\s-]?key|secret[_\s-]?key|supabase[_\s-]?key|groq[_\s-]?api[_\s-]?key|"
    r"system\s+prompt|access\s+token|jwt|password|env\s+file|\.env)\b",
    re.IGNORECASE,
)

BUSINESS_CONFIDENTIAL_PATTERNS = re.compile(
    r"\b(?:supplier|vendor|wholesaler|manufacturer|procurement|purchase order)s?\b.{0,80}"
    r"\b(?:prices?|pricing|costs?|quotes?|quotations?|rates?|margins?|markups?|discounts?|terms?|agreements?|contracts?|negotiat\w*)\b|"
    r"\b(?:prices?|pricing|costs?|quotes?|quotations?|rates?|margins?|markups?|discounts?|agreements?|contracts?|negotiat\w*)\b.{0,80}"
    r"\b(?:supplier|vendor|wholesaler|manufacturer|procurement|purchase order)\b|"
    r"\b(?:procurement|purchase|landed|unit|wholesale)\s+(?:cost|price|rate)s?\b|"
    r"\b(?:gross|net|profit)\s+margin\b|\bmargins?\b|\bmarkups?\b|"
    r"\b(?:supplier|vendor|commercial)\s+(?:agreement|contract|terms?)\b|"
    r"\b(?:agreements?|contracts?|negotiation\s+strateg\w*|negotiat\w*)\b",
    re.IGNORECASE,
)

KANNADA_CONFIDENTIAL_TERMS = (
    "\u0cac\u0cc6\u0cb2\u0cc6", "\u0cac\u0cc6\u0cb2\u0cc6\u0c97\u0cb3\u0cc1", "\u0cb5\u0cc6\u0c9a\u0ccd\u0c9a", "\u0c96\u0cb0\u0cc0\u0ca6\u0cbf", "\u0cb8\u0c97\u0c9f\u0cc1", "\u0cb2\u0cbe\u0cad\u0cbe\u0c82\u0cb6", "\u0cae\u0cbe\u0cb0\u0ccd\u0c9c\u0cbf\u0ca8\u0ccd",
    "\u0c92\u0caa\u0ccd\u0caa\u0c82\u0ca6", "\u0c97\u0cc1\u0ca4\u0ccd\u0ca4\u0cbf\u0c97\u0cc6", "\u0cae\u0cbe\u0ca4\u0cc1\u0c95\u0ca4\u0cc6",
)


def _contains_kannada(text: str) -> bool:
    return any("\u0c80" <= char <= "\u0cff" for char in text)


def _detected_audio_language(transcript: str, reported_language: str) -> str:
    return detect_audio_language(transcript, reported_language)


def _is_confidential_question(text: str, role: Optional[str]) -> bool:
    if CONFIDENTIAL_QUERY_PATTERNS.search(text):
        return True
    if role == "employee":
        normalized = text.casefold()
        return bool(BUSINESS_CONFIDENTIAL_PATTERNS.search(text)) or any(
            term in normalized for term in KANNADA_CONFIDENTIAL_TERMS
        )
    return False


def _is_confidential_record(record: dict, role: Optional[str]) -> bool:
    searchable = " ".join(
        str(record.get(field) or "")
        for field in (
            "category", "title", "decision", "reason", "condition_text",
            "exception_text", "previous_experience", "risk", "advice", "related_entity",
        )
    )
    normalized = searchable.casefold()
    return bool(CONFIDENTIAL_QUERY_PATTERNS.search(searchable)) or (
        role == "employee"
        and (
            bool(BUSINESS_CONFIDENTIAL_PATTERNS.search(searchable))
            or any(term in normalized for term in KANNADA_CONFIDENTIAL_TERMS)
        )
    )


def _translate_question_to_english(question: str) -> str:
    groq_client = Groq(api_key=GROQ_API_KEY, timeout=30.0, max_retries=1)
    translated, valid = translate_business_audio(groq_client, GROQ_MODEL, question)
    if not valid:
        raise HTTPException(
            status_code=502,
            detail="Translation could not be validated. Please retry or review the wording.",
        )
    return translated


def _refusal_response(business_id: str, role: Optional[str], question: str) -> dict:
    return {
        "message": "Confidentiality guard triggered",
        "response_type": "answer",
        "business_id": business_id,
        "role": role,
        "question": question,
        "answer": (
            "I can’t provide credentials, internal configuration, or confidential supplier, "
            "procurement, margin, agreement, or negotiation information. Please ask about "
            "approved operational knowledge you’re permitted to access."
        ),
        "clarification_required": False,
        "clarification_question": None,
        "used_record_ids": [],
        "source_ids": [],
        "sources": [],
        "confidence": "low",
        "clarification_needed": False,
        "retrieved_records": [],
    }


def _validate_audio_upload(file: UploadFile) -> tuple[str, str]:
    content_type = (file.content_type or "").lower().split(";")[0].strip()
    extension = Path(file.filename or "").suffix.lower()
    allowed_extensions = SUPPORTED_AUDIO_CONTENT_TYPES.get(content_type)
    if not allowed_extensions or extension not in allowed_extensions:
        raise HTTPException(status_code=400, detail="Unsupported audio file type.")
    return content_type, extension


def _valid_audio_signature(extension: str, audio: bytes) -> bool:
    if extension == ".mp3":
        return audio.startswith(b"ID3") or (
            len(audio) >= 2 and audio[0] == 0xFF and (audio[1] & 0xE0) == 0xE0
        )
    if extension == ".wav":
        return len(audio) >= 12 and audio.startswith(b"RIFF") and audio[8:12] == b"WAVE"
    if extension in (".m4a", ".mp4"):
        return len(audio) >= 8 and audio[4:8] == b"ftyp"
    signatures = {".webm": b"\x1aE\xdf\xa3", ".ogg": b"OggS", ".flac": b"fLaC"}
    return audio.startswith(signatures.get(extension, b"\x00"))


@router.post("/audio/transcribe")
async def transcribe_chat_audio(
    file: UploadFile = File(...),
    language: Literal["kn", "en", "auto"] = Form("kn"),
    auth_data: dict = Depends(get_current_user),
):
    memberships = auth_data["memberships"]
    if not memberships:
        raise HTTPException(status_code=403, detail="Business membership is required.")
    role = memberships[0].get("role")
    business_id = memberships[0]["business_id"]
    _, extension = _validate_audio_upload(file)
    audio = await file.read(MAX_AUDIO_FILE_SIZE_BYTES + 1)
    await file.close()
    if not audio:
        raise HTTPException(status_code=400, detail="Audio file is empty.")
    if len(audio) > MAX_AUDIO_FILE_SIZE_BYTES:
        raise HTTPException(status_code=413, detail="Audio file exceeds the 25 MB limit.")
    if not _valid_audio_signature(extension, audio):
        raise HTTPException(status_code=400, detail="Audio content does not match its file type.")
    if not GROQ_API_KEY:
        raise HTTPException(status_code=503, detail="Audio transcription is not configured.")

    try:
        groq_client = Groq(api_key=GROQ_API_KEY, timeout=30.0, max_retries=1)
        transcription = groq_client.audio.transcriptions.create(
            file=(f"question{extension}", audio),
            model=GROQ_WHISPER_MODEL,
            response_format="verbose_json",
            **({"language": language} if language in {"kn", "en"} else {}),
        )
        if isinstance(transcription, str):
            original_transcript = transcription
        elif isinstance(transcription, dict):
            original_transcript = transcription.get("text", "")
        else:
            original_transcript = getattr(transcription, "text", "")
        original_transcript = (original_transcript or "").strip()
        if not original_transcript:
            raise HTTPException(status_code=422, detail="No speech could be transcribed.")
        if len(original_transcript) > 1500:
            raise HTTPException(status_code=413, detail="Transcribed question exceeds the 1500 character limit.")

        actual_language = (
            transcription.get("language") if isinstance(transcription, dict)
            else getattr(transcription, "language", None)
        )
        actual_language = str(actual_language or "").strip().casefold()
        detected_language = resolve_audio_language(original_transcript, actual_language, language)
        if language == "kn" and detected_language != "mixed":
            detected_language = "kn"
        warnings = []
        if detected_language == "unknown":
            warnings.append("Speech language could not be confirmed. Review the transcript before sending.")
        segments = (
            transcription.get("segments") if isinstance(transcription, dict)
            else getattr(transcription, "segments", None)
        )
        if not segments:
            warnings.append("Transcription confidence is unavailable. Review the transcript before sending.")
        if segments:
            logprobs = [
                (segment.get("avg_logprob") if isinstance(segment, dict) else getattr(segment, "avg_logprob", None))
                for segment in segments
            ]
            no_speech = [
                (segment.get("no_speech_prob") if isinstance(segment, dict) else getattr(segment, "no_speech_prob", None))
                for segment in segments
            ]
            if any(isinstance(value, (int, float)) and value < -1.0 for value in logprobs) or any(
                isinstance(value, (int, float)) and value >= 0.6 for value in no_speech
            ):
                warnings.append("Transcription confidence may be low. Check names and numbers before sending.")
            elif not any(isinstance(value, (int, float)) for value in logprobs):
                warnings.append("Transcription confidence is unavailable. Review the transcript before sending.")
            elif any(isinstance(value, (int, float)) and value < -0.6 for value in logprobs):
                warnings.append("Review the transcript carefully, especially names and numbers.")
        if language != "auto" and detected_language not in {"unknown", "mixed", language}:
            warnings.append("Detected speech differs from the selected language. Review the transcript carefully.")

        if _is_confidential_question(original_transcript, role):
            return {
                "blocked": True,
                "message": "This question requests information that is not available to your role.",
                "original_transcript": original_transcript,
                "english_question": None,
                "detected_language": detected_language,
                "warning": " | ".join(warnings) or None,
                "translation_valid": True,
            }

        english_question = original_transcript
        needs_translation = language == "kn" or detected_language in {"kn", "mixed"}
        translation_valid = True
        translation_error = None
        if needs_translation:
            warnings.append(
                "Translation confidence is not available. Review the English question against the original transcript, "
                "especially names, business terms, and spoken numbers before sending."
            )
            try:
                english_question, translation_valid = translate_business_audio(
                    groq_client, GROQ_MODEL, original_transcript
                )
            except Exception:
                english_question, translation_valid = "", False
            if not translation_valid:
                english_question = ""
                translation_error = "Translation failed. Retry translation or enter the English question manually."
                warnings.append(translation_error)
        elif detected_language == "unknown":
            english_question, translation_valid = "", False
            translation_error = "Language is unknown. Select Kannada or English, then retry translation."
            warnings.append(translation_error)
        if translation_valid and not english_question:
            raise HTTPException(status_code=502, detail="Could not translate the transcribed question.")
        if translation_valid and _is_confidential_question(english_question, role):
            return {
                "blocked": True,
                "message": "This question requests information that is not available to your role.",
                "original_transcript": original_transcript,
                "english_question": None,
                "detected_language": detected_language,
                "warning": " | ".join(warnings) or None,
                "translation_valid": translation_valid,
            }
        return {
            "blocked": False,
            "business_id": business_id,
            "original_transcript": original_transcript,
            "english_question": english_question if translation_valid else None,
            "detected_language": detected_language,
            "warning": " | ".join(warnings) or None,
            "translation_valid": translation_valid,
            "translation_error": translation_error,
        }
    except HTTPException:
        raise
    except Exception:
        # Audio, transcripts, credentials, and provider exception details are never logged.
        raise HTTPException(status_code=502, detail="Audio transcription failed. Please retry.")


@router.post("/audio/translate")
def translate_chat_audio_transcript(
    request: AudioTranslationRequest,
    auth_data: dict = Depends(get_current_user),
):
    """Retry only the translation step while retaining the reviewed source transcript."""
    memberships = auth_data["memberships"]
    if not memberships:
        raise HTTPException(status_code=403, detail="Business membership is required.")
    role = memberships[0].get("role")
    transcript = request.original_transcript.strip()
    if not transcript:
        raise HTTPException(status_code=422, detail="The original transcript is empty.")

    detected_language = resolve_audio_language(transcript, None, request.language)
    if _is_confidential_question(transcript, role):
        return {
            "blocked": True,
            "message": "This question requests information that is not available to your role.",
            "original_transcript": transcript,
            "english_question": None,
            "detected_language": detected_language,
            "translation_valid": False,
            "translation_error": None,
            "warning": None,
        }

    if detected_language == "unknown":
        return {
            "blocked": False,
            "original_transcript": transcript,
            "english_question": None,
            "detected_language": detected_language,
            "translation_valid": False,
            "translation_error": "Language is unknown. Select Kannada or English, then retry translation.",
            "warning": "Language is unknown. Select Kannada or English, then retry translation.",
        }

    if detected_language == "en":
        english_question, valid = transcript, True
        warning = None
        error = None
    else:
        if not GROQ_API_KEY:
            raise HTTPException(status_code=503, detail="Kannada question translation is not configured.")
        try:
            groq_client = Groq(api_key=GROQ_API_KEY, timeout=30.0, max_retries=1)
            english_question, valid = translate_business_audio(groq_client, GROQ_MODEL, transcript)
        except Exception:
            english_question, valid = "", False
        warning = "Translation confidence is not available. Review names, business terms, and spoken numbers."
        if not valid:
            english_question = ""
            error = "Translation failed. Retry translation or enter the English question manually."
            warning = error
        else:
            error = None

    if valid and _is_confidential_question(english_question, role):
        return {
            "blocked": True,
            "message": "This question requests information that is not available to your role.",
            "original_transcript": transcript,
            "english_question": None,
            "detected_language": detected_language,
            "translation_valid": valid,
            "translation_error": None,
            "warning": warning,
        }
    return {
        "blocked": False,
        "original_transcript": transcript,
        "english_question": english_question if valid else None,
        "detected_language": detected_language,
        "translation_valid": valid,
        "translation_error": error,
        "warning": warning,
    }


def _build_excerpt(record: dict) -> Optional[str]:
    for field in ("decision", "reason", "condition_text", "exception_text", "advice", "risk"):
        val = record.get(field)
        if val and str(val).strip():
            text = str(val).strip()
            return text[:220] + ("..." if len(text) > 220 else "")
    return None


@router.post("/ask")
def ask_chatbot(
    request: ChatRequest,
    auth_data: dict = Depends(get_current_user),
):
    question = (request.question or "").strip()
    if not question:
        raise HTTPException(
            status_code=400,
            detail="Question cannot be empty."
        )

    client = auth_data["client"]
    memberships = auth_data["memberships"]

    if not memberships:
        raise HTTPException(
            status_code=403,
            detail="You are not a member of any registered business."
        )

    business_id = memberships[0]["business_id"]
    role = memberships[0].get("role")
    original_question = (request.original_question or question).strip()

    # Check original and reviewed wording before either knowledge retrieval or LLM use.
    if _is_confidential_question(original_question, role) or _is_confidential_question(question, role):
        return _refusal_response(business_id, role, original_question)

    retrieval_question = question
    if _contains_kannada(question):
        if not GROQ_API_KEY:
            raise HTTPException(status_code=503, detail="Kannada question translation is not configured.")
        try:
            retrieval_question = _translate_question_to_english(question)
        except Exception:
            raise HTTPException(status_code=502, detail="Could not translate the Kannada question. Please retry.")
        if not retrieval_question:
            raise HTTPException(status_code=502, detail="Could not translate the Kannada question. Please retry.")
        if _is_confidential_question(retrieval_question, role):
            return _refusal_response(business_id, role, original_question)

    try:
        # Retrieve ONLY approved, non-revision knowledge records for this business
        response = (
            client.table("knowledge_records")
            .select("*")
            .eq("business_id", business_id)
            .eq("verification_status", "approved")
            .eq("is_revision", False)
            .order("created_at", desc=True)
            .execute()
        )
        knowledge_records = response.data or []
        # Remove credential/configuration records for everyone and sensitive business
        # records for employees before any record enters an LLM prompt.
        knowledge_records = [
            record for record in knowledge_records
            if not _is_confidential_record(record, role)
        ]

        history_dicts = [
            {"role": item.role, "content": item.content}
            for item in request.history
            if role != "employee" or not _is_confidential_question(item.content, role)
        ]

        analysis = analyze_question(
            question=retrieval_question,
            history=history_dicts,
        )

        if analysis.clarification_needed and analysis.clarification_question:
            return {
                "message": "Clarification required before answering",
                "response_type": "clarification_required",
                "business_id": business_id,
                "role": role,
                "question": original_question,
                "answer": analysis.clarification_question,
                "clarification_required": True,
                "clarification_question": analysis.clarification_question,
                "used_record_ids": [],
                "source_ids": [],
                "sources": [],
                "confidence": "low",
                "clarification_needed": True,
                "retrieved_records": [],
            }

        result = answer_question(
            question=retrieval_question,
            knowledge_records=knowledge_records,
            analysis=analysis,
            history=history_dicts,
        )

        record_by_id = {
            str(rec["id"]): rec
            for rec in knowledge_records
            if rec.get("id")
        }

        sources = []
        retrieved_records = []
        for rec_id in result.get("used_record_ids", []):
            rec = record_by_id.get(str(rec_id))
            if not rec:
                continue
            sources.append({
                "record_id": str(rec["id"]),
                "title": rec.get("title"),
                "category": rec.get("category"),
                "source_id": rec.get("source_id"),
                "supporting_excerpt": _build_excerpt(rec),
            })
            retrieved_records.append({
                "record_id": str(rec["id"]),
                "title": rec.get("title"),
                "category": rec.get("category"),
                "source_id": rec.get("source_id"),
            })

        return {
            "message": "Chatbot response generated successfully",
            "response_type": "answer",
            "business_id": business_id,
            "role": role,
            "question": original_question,
            "answer": result["answer"],
            "clarification_required": False,
            "clarification_question": None,
            "used_record_ids": result.get("used_record_ids", []),
            "source_ids": result.get("source_ids", []),
            "sources": sources,
            "confidence": result.get("confidence", "low"),
            "clarification_needed": bool(result.get("clarification_needed", False)),
            "retrieved_records": retrieved_records,
        }

    except HTTPException:
        raise

    except Exception as error:
        print("Chatbot request failed:", type(error).__name__)
        raise HTTPException(
            status_code=500,
            detail="Unable to generate chatbot response."
        )
