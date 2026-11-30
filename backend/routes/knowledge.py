from datetime import datetime, timezone
import re
from typing import Optional, Literal

from fastapi import APIRouter, Depends, HTTPException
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

    # Entities extracted by the AI member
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
    """
    Creates a consistent name for duplicate detection.

    Example:
    '  SUPPLIER A ' becomes 'supplier a'
    """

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

    owner_memberships = [
        membership
        for membership in memberships
        if membership["role"] == "owner"
    ]

    if not owner_memberships:
        raise HTTPException(
            status_code=403,
            detail="Only business owners can submit knowledge"
        )

    business_id = owner_memberships[0]["business_id"]

    try:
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
        # 1. Confirm that the source belongs to this business.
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

        # 2. Prepare the knowledge record.
        record_data = record.model_dump(
            exclude={"source_id", "entities"}
        )

        record_data.update({
            "business_id": business_id,
            "source_id": record.source_id,
            "verification_status": "pending"
        })

        # 3. Insert the knowledge record.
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

        # 4. Process the entities supplied by the AI member.
        linked_entities = []

        for entity in record.entities:

            normalized_name = normalize_entity_name(entity.name)

            if not normalized_name:
                continue

            # Check whether this entity already exists
            # in the same business.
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
                # Create a new entity if it does not exist.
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

            # 5. Link the entity to the knowledge record.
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
# UPDATE KNOWLEDGE RECORD
# ---------------------------------------------------------

@router.put("/records/{record_id}")
def update_knowledge_record(
    record_id: str,
    update: KnowledgeRecordUpdate,
    auth_data: dict = Depends(get_current_user)
):
    client = auth_data["client"]
    user = auth_data["user"]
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
        # Find the existing record.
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

        old_record = record_response.data[0]

        if old_record["business_id"] not in owner_business_ids:
            raise HTTPException(
                status_code=403,
                detail="You cannot edit this business's knowledge"
            )

        # Prepare updated fields.
        update_data = update.model_dump(
            exclude={"change_reason"},
            exclude_unset=True
        )

        update_data["updated_at"] = datetime.now(
            timezone.utc
        ).isoformat()

        # Update the record.
        response = (
            client.table("knowledge_records")
            .update(update_data)
            .eq("id", record_id)
            .eq("business_id", old_record["business_id"])
            .execute()
        )

        if not response.data:
            raise HTTPException(
                status_code=500,
                detail="Knowledge record could not be updated"
            )

        updated_record = response.data[0]

        # Find the latest version number.
        version_response = (
            client.table("knowledge_versions")
            .select("version_number")
            .eq("knowledge_record_id", record_id)
            .order("version_number", desc=True)
            .limit(1)
            .execute()
        )

        if version_response.data:
            next_version = (
                version_response.data[0]["version_number"] + 1
            )
        else:
            next_version = 1

        # Save the updated snapshot.
        client.table("knowledge_versions").insert({
            "knowledge_record_id": record_id,
            "version_number": next_version,
            "record_snapshot": updated_record,
            "changed_by": str(user.id),
            "change_reason": update.change_reason
        }).execute()

        return {
            "message": "Knowledge record updated successfully",
            "record": updated_record,
            "version_number": next_version
        }

    except HTTPException:
        raise

    except Exception as error:
        print("Knowledge update error:", error)

        raise HTTPException(
            status_code=500,
            detail="Unable to update knowledge record"
        )

@router.get("/entities")
def get_business_entities(auth_data: dict = Depends(get_current_user)):
    client = auth_data["client"]
    memberships = auth_data["memberships"]

    business_ids = list({
        membership["business_id"]
        for membership in memberships
    })

    try:
        response = (
            client.table("business_entities")
            .select("*")
            .in_("business_id", business_ids)
            .order("created_at", desc=True)
            .execute()
        )

        return {
            "message": "Business entities retrieved successfully",
            "entities": response.data or []
        }

    except Exception as error:
        print("Entity retrieval error:", error)
        raise HTTPException(
            status_code=500,
            detail="Unable to retrieve business entities"
        )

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

    # Only business owners can verify or reject entities.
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
        # Find the entity.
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

        # Confirm that the entity belongs to the owner's business.
        if entity["business_id"] not in owner_business_ids:
            raise HTTPException(
                status_code=403,
                detail="You cannot modify this business's entity"
            )

        # Update the verification status.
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
