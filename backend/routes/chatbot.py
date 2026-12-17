import sys
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from auth import get_current_user

PROJECT_ROOT = Path(__file__).resolve().parents[2]
AI_MODULE_PATH = PROJECT_ROOT / "AI_Module"

if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

if str(AI_MODULE_PATH) not in sys.path:
    sys.path.insert(0, str(AI_MODULE_PATH))

from chatbot import answer_question


router = APIRouter(
    prefix="/chat",
    tags=["Chatbot"]
)


class ChatRequest(BaseModel):
    question: str


@router.post("/ask")
def ask_chatbot(
    request: ChatRequest,
    auth_data: dict = Depends(get_current_user)
):
    try:
        # Get authenticated user and Supabase client
        user = auth_data["user"]
        client = auth_data["client"]
        memberships = auth_data["memberships"]

        # Each user belongs to one business
        if len(memberships) != 1:
            raise HTTPException(
                status_code=403,
                detail="User must belong to exactly one business."
            )

        business_id = memberships[0]["business_id"]

        # Retrieve only approved, original knowledge records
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

        # Generate an answer using Groq
        result = answer_question(
            request.question,
            knowledge_records
        )

        return {
            "message": "Chatbot response generated successfully",
            "business_id": business_id,
            "question": request.question,
            "answer": result["answer"],
            "used_record_ids": result["used_record_ids"]
        }

    except HTTPException:
        raise

    except Exception as error:
        print("Chatbot error:", error)

        raise HTTPException(
            status_code=500,
            detail="Unable to generate chatbot response."
        )
