
import sys
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from auth import get_current_user


# Locate the root AI_Module folder
PROJECT_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(PROJECT_ROOT))

from chatbot import answer_question


router = APIRouter(
    prefix="/chat",
    tags=["Chatbot"]
)


# Request requires ONLY the question
class ChatRequest(BaseModel):
    question: str


@router.post("/ask")
def ask_chatbot(
    request: ChatRequest,
    auth_data: dict = Depends(get_current_user)
):

    client = auth_data["client"]
    memberships = auth_data["memberships"]

    if not request.question.strip():
        raise HTTPException(
            status_code=400,
            detail="Question cannot be empty"
        )

    if not memberships:
        raise HTTPException(
            status_code=403,
            detail="You are not associated with any business"
        )

    if len(memberships) > 1:
        raise HTTPException(
            status_code=400,
            detail="You belong to multiple businesses. Please select a business first."
        )

    # Automatically identify the user's business
    business_id = str(memberships[0]["business_id"])

    try:
        response = (
            client.table("knowledge_records")
            .select(
                "id, category, title, decision, reason, "
                "condition_text, exception_text, "
                "previous_experience, risk, advice, related_entity"
            )
            .eq("business_id", business_id)
            .eq("verification_status", "approved")
            .execute()
        )

        approved_records = response.data or []

        if not approved_records:
            return {
                "answer": "No approved business knowledge is available for this business yet.",
                "used_record_ids": []
            }

        result = answer_question(
            request.question,
            approved_records
        )

        return {
            "answer": result["answer"],
            "used_record_ids": result["used_record_ids"]
        }

    except HTTPException:
        raise

    except Exception as error:
        print("Chatbot API error:", repr(error))

        raise HTTPException(
            status_code=500,
            detail="Unable to process chatbot question"
        )