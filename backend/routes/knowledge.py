
import sys
import re
from pathlib import Path
from datetime import datetime, timezone
from typing import Optional, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from auth import get_current_user


# ---------------------------------------------------------
# IMPORT GROQ EXTRACTION MODULE
# ---------------------------------------------------------

AI_MODULE_DIR = Path(__file__).resolve().parents[2]

if str(AI_MODULE_DIR) not in sys.path:
    sys.path.insert(0, str(AI_MODULE_DIR))

from extraction import extract_knowledge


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
# SUBMIT ORIGINAL KNOWLEDGE SOURCE AND EXTRACT RECORDS
# ---------------------------------------------------------

@router.post("/submit")
def submit_knowledge(
    submission: KnowledgeSubmission,
    auth_data: dict = Depends(get_current_user)
):
    user = auth_data["user"]
    client = auth_data["client"]
    memberships = auth_data["memberships"]

    if not submission.raw_text or not submission.raw_text.strip():
        raise HTTPException(
            status_code=400,
            detail="Knowledge submission cannot be empty"
        )

    # Allow owners and successors to submit knowledge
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

    print("DEBUG USER ID:", user.id)
    print("DEBUG BUSINESS ID:", business_id)
    print("DEBUG ROLE:", allowed_memberships[0]["role"])

    try:
        # Check Supabase submission permission
        permission_check = client.rpc(
            "can_submit_knowledge",
            {"target_business_id": business_id}
        ).execute()

        print("DEBUG RLS PERMISSION CHECK:", permission_check.data)

        # Check authenticated Supabase user
        auth_uid_check = client.rpc(
            "debug_current_user_id",
            {}
        ).execute()

        print("DEBUG AUTH UID:", auth_uid_check.data)

        # STEP 1: Save original knowledge source
        source_response = client.table(
            "knowledge_sources"
        ).insert({
            "business_id": business_id,
            "submitted_by": str(user.id),
            "source_type": submission.source_type,
            "raw_text": submission.raw_text,
            "processing_status": "pending"
        }).execute()

        if not source_response.data:
            raise HTTPException(
                status_code=500,
                detail="Knowledge source could not be saved"
            )

        source = source_response.data[0]
        source_id = source["id"]

        print("Knowledge source saved:", source_id)

        # STEP 2: Extract knowledge using Groq
        extracted_records = extract_knowledge(
            submission.raw_text,
            source_id
        )

        print(
            f"Groq extracted {len(extracted_records)} records"
        )

        # STEP 3: Prepare extracted records for Supabase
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
            "related_entity"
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
                "verification_status": "pending"
            })

            records_to_insert.append(record_data)

        # STEP 4: Insert extracted records
        saved_records = []

        if records_to_insert:
            records_response = client.table(
                "knowledge_records"
            ).insert(records_to_insert).execute()

            saved_records = records_response.data or []

            if len(saved_records) != len(records_to_insert):
                raise Exception(
                    "Not all extracted records were saved"
                )

        print(
            f"Successfully saved {len(saved_records)} knowledge records"
        )

        # STEP 5: Return result
        return {
            "message": "Knowledge submitted and processed successfully",
            "source_id": source_id,
            "extraction_count": len(extracted_records),
            "saved_count": len(saved_records),
            "records": saved_records
        }

    except HTTPException:
        raise

    except Exception as error:
        print(
            "Knowledge submission error:",
            repr(error)
        )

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

            client.table("knowledge_record_entities").insert({
                "business_id": business_id,
                "knowledge_record_id": record_id,
                "entity_id": entity_id,
                "relationship_type": entity.relationship_type
            }).execute()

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

    if not business_ids:
        return {
            "message": "No business memberships found",
            "records": []
        }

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
