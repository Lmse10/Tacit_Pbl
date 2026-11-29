
import sys
from pathlib import Path
from datetime import datetime, timezone
from typing import Optional

from dotenv import load_dotenv
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from auth import get_current_user

# ==========================================
# AI MODULE CONFIGURATION
# ==========================================

PROJECT_ROOT = Path(__file__).resolve().parents[2]

# Find the folder containing extraction.py
possible_paths = [
    PROJECT_ROOT,
    PROJECT_ROOT / "AI_Module"
]

AI_MODULE_DIR = next(
    (
        path for path in possible_paths
        if (path / "extraction.py").is_file()
    ),
    None
)

if AI_MODULE_DIR is None:
    raise FileNotFoundError(
        "Could not find extraction.py. Check your AI_Module folder."
    )

load_dotenv(AI_MODULE_DIR / ".env")

sys.path.insert(0, str(AI_MODULE_DIR))

from extraction import extract_knowledge
from rule_generation import generate_business_rules


router = APIRouter(
    prefix="/knowledge",
    tags=["Knowledge"]
)


# ==========================================
# REQUEST MODELS
# ==========================================

class KnowledgeSubmission(BaseModel):
    source_type: str = "text"
    raw_text: str


class RuleGenerationRequest(BaseModel):
    source_id: str


class KnowledgeRecordInput(BaseModel):
    source_id: str
    category: Optional[str] = None
    title: Optional[str] = None
    decision: Optional[str] = None
    reason: Optional[str] = None
    condition_text: Optional[str] = None
    exception_text: Optional[str] = None
    previous_experience: Optional[str] = None
    risk: Optional[str] = None
    advice: Optional[str] = None
    related_entity: Optional[str] = None


class KnowledgeRecordUpdate(BaseModel):
    category: Optional[str] = None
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


# ==========================================
# SUBMIT KNOWLEDGE AND AUTOMATICALLY EXTRACT
# ==========================================

@router.post("/submit")
def submit_knowledge(
    submission: KnowledgeSubmission,
    auth_data: dict = Depends(get_current_user)
):
    user = auth_data["user"]
    client = auth_data["client"]
    memberships = auth_data["memberships"]

    if not submission.raw_text.strip():
        raise HTTPException(
            status_code=400,
            detail="Submission text cannot be empty"
        )

    owner_memberships = [
        membership for membership in memberships
        if membership["role"] == "owner"
    ]

    if not owner_memberships:
        raise HTTPException(
            status_code=403,
            detail="Only business owners can submit knowledge"
        )

    business_id = owner_memberships[0]["business_id"]

    try:
        # 1. Save original submission
        source_response = (
            client.table("knowledge_sources")
            .insert({
                "business_id": business_id,
                "submitted_by": str(user.id),
                "source_type": submission.source_type,
                "raw_text": submission.raw_text
            })
            .execute()
        )

        if not source_response.data:
            raise HTTPException(
                status_code=500,
                detail="Unable to save knowledge source"
            )

        source = source_response.data[0]
        source_id = str(source["id"])

        # 2. Extract structured knowledge using Groq
        extracted_records = extract_knowledge(
            submission.raw_text,
            source_id
        )

        # 3. Prepare records for Supabase
        records_to_insert = []

        for record in extracted_records:
            record_data = {
                **record,
                "business_id": business_id,
                "source_id": source_id,
                "verification_status": "pending"
            }

            record_data.pop("status", None)
            records_to_insert.append(record_data)

        # 4. Save extracted records
        saved_records = []

        if records_to_insert:
            records_response = (
                client.table("knowledge_records")
                .insert(records_to_insert)
                .execute()
            )

            saved_records = records_response.data or []

        return {
            "message": "Knowledge submitted and processed successfully",
            "source": source,
            "extracted_count": len(saved_records),
            "records": saved_records
        }

    except HTTPException:
        raise

    except Exception as error:
        print("Knowledge submission error:", repr(error))

        raise HTTPException(
            status_code=500,
            detail="Knowledge submission or AI extraction failed"
        )


# ==========================================
# MANUAL KNOWLEDGE RECORD CREATION
# ==========================================

@router.post("/records")
def create_knowledge_record(
    record: KnowledgeRecordInput,
    auth_data: dict = Depends(get_current_user)
):
    client = auth_data["client"]
    memberships = auth_data["memberships"]

    owner_memberships = [
        membership for membership in memberships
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

        record_data = record.model_dump(exclude={"source_id"})

        record_data.update({
            "business_id": business_id,
            "source_id": record.source_id,
            "verification_status": "pending"
        })

        response = (
            client.table("knowledge_records")
            .insert(record_data)
            .execute()
        )

        return {
            "message": "Knowledge record created successfully",
            "record": response.data
        }

    except HTTPException:
        raise

    except Exception as error:
        print("Knowledge record error:", repr(error))

        raise HTTPException(
            status_code=500,
            detail="Unable to create knowledge record"
        )


# ==========================================
# GENERATE BUSINESS RULES USING GROQ AI
# ==========================================

@router.post("/generate-rules")
def generate_rules(
    request: RuleGenerationRequest,
    auth_data: dict = Depends(get_current_user)
):
    client = auth_data["client"]
    memberships = auth_data["memberships"]

    owner_business_ids = [
        str(membership["business_id"])
        for membership in memberships
        if membership["role"] == "owner"
    ]

    if not owner_business_ids:
        raise HTTPException(
            status_code=403,
            detail="Only business owners can generate business rules"
        )

    try:
        # 1. Verify source belongs to an owner's business
        source_response = (
            client.table("knowledge_sources")
            .select("id, business_id")
            .eq("id", request.source_id)
            .execute()
        )

        if not source_response.data:
            raise HTTPException(
                status_code=404,
                detail="Knowledge source not found"
            )

        source = source_response.data[0]
        business_id = str(source["business_id"])

        if business_id not in owner_business_ids:
            raise HTTPException(
                status_code=403,
                detail="You cannot generate rules for this business"
            )

        # 2. Retrieve structured knowledge for this source
        records_response = (
            client.table("knowledge_records")
            .select(
                "id, category, title, decision, reason, "
                "condition_text, exception_text, "
                "previous_experience, risk, advice, related_entity"
            )
            .eq("business_id", business_id)
            .eq("source_id", request.source_id)
            .neq("category", "Business Rule")
            .execute()
        )

        knowledge_records = records_response.data or []

        if not knowledge_records:
            raise HTTPException(
                status_code=404,
                detail="No structured knowledge records found for this source"
            )

        # 3. Generate rules using Groq
        generated_rules = generate_business_rules(knowledge_records)

        if not generated_rules:
            return {
                "message": "AI did not generate any business rules",
                "generated_count": 0,
                "rules": []
            }

        # 4. Prepare rules for Supabase
        rules_to_insert = []

        for rule in generated_rules:
            rule_data = {
                **rule,
                "category": "Business Rule",
                "business_id": business_id,
                "source_id": request.source_id,
                "verification_status": "pending"
            }

            rules_to_insert.append(rule_data)

        # 5. Save rules as pending approval
        saved_response = (
            client.table("knowledge_records")
            .insert(rules_to_insert)
            .execute()
        )

        saved_rules = saved_response.data or []

        return {
            "message": (
                "Business rules generated successfully. "
                "Owner approval is required."
            ),
            "generated_count": len(saved_rules),
            "rules": saved_rules
        }

    except HTTPException:
        raise

    except Exception as error:
        print("Business rule generation error:", repr(error))

        raise HTTPException(
            status_code=500,
            detail="Unable to generate business rules"
        )


# ==========================================
# GET APPROVED KNOWLEDGE
# ==========================================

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
            .order("created_at", desc=True)
            .execute()
        )

        return {
            "message": "Approved knowledge retrieved successfully",
            "records": response.data or []
        }

    except Exception as error:
        print("Knowledge retrieval error:", repr(error))

        raise HTTPException(
            status_code=500,
            detail="Unable to retrieve approved knowledge"
        )


# ==========================================
# UPDATE KNOWLEDGE RECORD
# ==========================================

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

        update_data = update.model_dump(
            exclude={"change_reason"},
            exclude_unset=True
        )

        update_data["updated_at"] = datetime.now(
            timezone.utc
        ).isoformat()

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
        print("Knowledge update error:", repr(error))

        raise HTTPException(
            status_code=500,
            detail="Unable to update knowledge record"
        )
