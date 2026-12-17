
from datetime import datetime, timezone
import re
from uuid import uuid4
from pathlib import Path
from typing import Optional, Literal

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from pydantic import BaseModel, Field

from auth import get_current_user


router = APIRouter(
    prefix="/knowledge",
    tags=["Knowledge"]
)


# ---------------------------------------------------------
# INPUT MODELS
# ---------------------------------------------------------

class KnowledgeSubmission(BaseModel):
    source_type: str = "text"
    raw_text: str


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


# ---------------------------------------------------------
# SUBMIT ORIGINAL KNOWLEDGE SOURCE
# ---------------------------------------------------------

@router.post("/submit")
def submit_knowledge(
    submission: KnowledgeSubmission,
    auth_data: dict = Depends(get_current_user)
):
    user = auth_data["user"]
    client = auth_data["client"]
    memberships = auth_data["memberships"]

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

    business_id = allowed_memberships[0]["business_id"]

   

    try:
        permission_check = (
            client.rpc(
                "can_submit_knowledge",
                {"target_business_id": business_id}
            )
            .execute()
        )

        print("DEBUG RLS PERMISSION CHECK:", permission_check.data)

        auth_uid_check = (
            client.rpc(
                "debug_current_user_id",
                {}
            )
            .execute()
        )

        print("DEBUG AUTH UID:", auth_uid_check.data)

        response = (
            client
            .table("knowledge_sources")
            .insert({
                "business_id": business_id,
                "submitted_by": str(user.id),
                "source_type": submission.source_type,
                "raw_text": submission.raw_text,
                "processing_status": "pending"
            })
            .execute()
        )

        return {
            "message": "Knowledge submitted successfully",
            "source": response.data
        }

    except Exception as error:
        print("Knowledge submission error:", error)

        raise HTTPException(
            status_code=500,
            detail="Unable to submit knowledge"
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



