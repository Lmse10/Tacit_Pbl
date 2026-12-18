
from datetime import datetime, timezone
import json
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from auth import get_current_user


router = APIRouter(
    prefix="/approval",
    tags=["Knowledge Approval"]
)


def save_knowledge_version(
    client,
    record,
    user_id,
    change_reason
):
    existing_versions = (
        client.table("knowledge_versions")
        .select("version_number, record_snapshot")
        .eq("knowledge_record_id", record["id"])
        .order("version_number", desc=True)
        .limit(1)
        .execute()
    )

    if existing_versions.data:
        latest_version = existing_versions.data[0]

        latest_snapshot = json.dumps(
            latest_version["record_snapshot"],
            sort_keys=True,
            default=str
        )

        current_snapshot = json.dumps(
            record,
            sort_keys=True,
            default=str
        )

        # Avoid saving an identical snapshot again.
        if latest_snapshot == current_snapshot:
            return

        next_version = latest_version["version_number"] + 1

    else:
        next_version = 1

    client.table("knowledge_versions").insert({
        "knowledge_record_id": record["id"],
        "version_number": next_version,
        "record_snapshot": record,
        "changed_by": user_id,
        "change_reason": change_reason
    }).execute()


class ApprovalInput(BaseModel):
    status: Literal["approved", "rejected"]


@router.patch("/{record_id}")
def update_knowledge_approval(
    record_id: str,
    approval: ApprovalInput,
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
            detail="Only business owners can approve or reject knowledge"
        )

    try:
        # 1. Retrieve the record awaiting approval.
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

        record = record_response.data[0]
        business_id = record["business_id"]

        if business_id not in owner_business_ids:
            raise HTTPException(
                status_code=403,
                detail="You cannot modify this business's knowledge"
            )

        if record["verification_status"] != "pending":
            raise HTTPException(
                status_code=400,
                detail="This knowledge record has already been reviewed"
            )

        # Use one consistent timestamp throughout this approval.
        now = datetime.now(timezone.utc).isoformat()
        user_id = str(user.id)

        # 2. Handle rejection.
        if approval.status == "rejected":
            response = (
                client.table("knowledge_records")
                .update({
                    "verification_status": "rejected",
                    "updated_at": now,
                    "approved_by": None,
                    "approved_at": None
                })
                .eq("id", record_id)
                .eq("business_id", business_id)
                .execute()
            )

            if not response.data:
                raise HTTPException(
                    status_code=500,
                    detail="Unable to reject knowledge record"
                )

            return {
                "message": "Knowledge record rejected successfully",
                "record": response.data[0]
            }

        # 3. Handle approval of a revision.
        if record.get("is_revision", False):

            parent_id = record.get("parent_record_id")

            if not parent_id:
                raise HTTPException(
                    status_code=400,
                    detail="Revision has no original knowledge record"
                )

            parent_response = (
                client.table("knowledge_records")
                .select("*")
                .eq("id", parent_id)
                .eq("business_id", business_id)
                .execute()
            )

            if not parent_response.data:
                raise HTTPException(
                    status_code=404,
                    detail="Original knowledge record not found"
                )

            original_record = parent_response.data[0]

            if original_record["verification_status"] != "approved":
                raise HTTPException(
                    status_code=400,
                    detail="The original knowledge record is not approved"
                )

            # Preserve the previous state.
            save_knowledge_version(
                client=client,
                record=original_record,
                user_id=user_id,
                change_reason="Previous version before approved revision"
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

            revised_data = {
                field: record.get(field)
                for field in revision_fields
            }

            # Update the original record and its approval details.
            revised_data.update({
                "approved_by": user_id,
                "approved_at": now,
                "updated_at": now
            })

            original_update = (
                client.table("knowledge_records")
                .update(revised_data)
                .eq("id", parent_id)
                .eq("business_id", business_id)
                .execute()
            )

            if not original_update.data:
                raise HTTPException(
                    status_code=500,
                    detail="Unable to update original knowledge record"
                )

            updated_original = original_update.data[0]

            # Save the newly approved state in the original's history.
            save_knowledge_version(
                client=client,
                record=updated_original,
                user_id=user_id,
                change_reason=(
                    "Approved revision: "
                    + (record.get("revision_reason") or "No reason provided")
                )
            )

            # Mark the separate revision record as approved.
            revision_update = (
                client.table("knowledge_records")
                .update({
                    "verification_status": "approved",
                    "approved_by": user_id,
                    "approved_at": now,
                    "updated_at": now
                })
                .eq("id", record_id)
                .eq("business_id", business_id)
                .execute()
            )

            if not revision_update.data:
                raise HTTPException(
                    status_code=500,
                    detail="Original updated, but revision approval could not be recorded"
                )

            return {
                "message": "Knowledge revision approved successfully",
                "original_record": updated_original,
                "revision": revision_update.data[0]
            }

        # 4. Handle approval of a normal, new knowledge record.
        response = (
            client.table("knowledge_records")
            .update({
                "verification_status": "approved",
                "approved_by": user_id,
                "approved_at": now,
                "updated_at": now
            })
            .eq("id", record_id)
            .eq("business_id", business_id)
            .execute()
        )

        if not response.data:
            raise HTTPException(
                status_code=500,
                detail="Unable to approve knowledge record"
            )

        approved_record = response.data[0]

        save_knowledge_version(
            client=client,
            record=approved_record,
            user_id=user_id,
            change_reason="Knowledge record approved"
        )

        return {
            "message": "Knowledge record approved successfully",
            "record": approved_record
        }

    except HTTPException:
        raise

    except Exception as error:
        print("Approval error:", error)

        raise HTTPException(
            status_code=500,
            detail="Unable to update knowledge approval"
        )


@router.get("/history/{record_id}")
def get_knowledge_history(
    record_id: str,
    auth_data: dict = Depends(get_current_user)
):
    client = auth_data["client"]
    memberships = auth_data["memberships"]

    try:
        # Find the knowledge record.
        record_response = (
            client.table("knowledge_records")
            .select("id, business_id, verification_status")
            .eq("id", record_id)
            .execute()
        )

        if not record_response.data:
            raise HTTPException(
                status_code=404,
                detail="Knowledge record not found"
            )

        record = record_response.data[0]
        business_id = record["business_id"]

        # Find the user's membership for this business.
        membership = next(
            (
                item for item in memberships
                if item["business_id"] == business_id
            ),
            None
        )

        if not membership:
            raise HTTPException(
                status_code=403,
                detail="You cannot view this business's knowledge history"
            )

        role = membership["role"]

        # Owners and admins can view all knowledge history.
        if role in ("owner", "admin"):
            pass

        # successors can view history only for approved records.
        elif role == "successor":
            if record["verification_status"] != "approved":
                raise HTTPException(
                    status_code=403,
                    detail="You can only view history of approved knowledge"
                )

        else:
            raise HTTPException(
                status_code=403,
                detail="You are not authorised to view knowledge history"
            )

        # Retrieve the saved versions.
        history_response = (
            client.table("knowledge_versions")
            .select("*")
            .eq("knowledge_record_id", record_id)
            .order("version_number", desc=True)
            .execute()
        )

        return {
            "message": "Knowledge history retrieved successfully",
            "history": history_response.data or []
        }

    except HTTPException:
        raise

    except Exception as error:
        print("Knowledge history error:", error)

        raise HTTPException(
            status_code=500,
            detail="Unable to retrieve knowledge history"
        )


@router.get("/pending")
def get_pending_knowledge(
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
            detail="Only business owners can view pending knowledge"
        )

    try:
        response = (
            client.table("knowledge_records")
            .select("*")
            .in_("business_id", owner_business_ids)
            .eq("verification_status", "pending")
            .order("created_at", desc=True)
            .execute()
        )

        return {
            "message": "Pending knowledge retrieved successfully",
            "records": response.data or []
        }

    except Exception as error:
        print("Pending knowledge retrieval error:", error)

        raise HTTPException(
            status_code=500,
            detail="Unable to retrieve pending knowledge"
        )
