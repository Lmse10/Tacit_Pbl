
import os
import json
from pathlib import Path

from dotenv import load_dotenv
from groq import Groq


# Load environment variables from AI_Module/.env
BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")

GROQ_API_KEY = os.getenv("GROQ_API_KEY")
GROQ_MODEL = os.getenv(
    "GROQ_MODEL",
    "openai/gpt-oss-20b"
)

if not GROQ_API_KEY:
    raise ValueError(
        "GROQ_API_KEY is missing from AI_Module/.env"
    )

client = Groq(api_key=GROQ_API_KEY)


def answer_question(question, knowledge_records):

    if not question.strip():
        raise ValueError("Question cannot be empty")

    if not knowledge_records:
        return {
            "answer": (
                "I could not find any approved business "
                "knowledge relevant to your question."
            ),
            "used_record_ids": []
        }

    # Convert approved knowledge into JSON
    knowledge_text = json.dumps(
        knowledge_records,
        indent=2,
        default=str
    )

    system_prompt = """
You are TACIT, a business knowledge assistant.

Answer questions ONLY using the approved business
knowledge provided.

Rules:
1. Never invent business policies or decisions.
2. Do not use outside knowledge.
3. If the answer is not supported by the records, say:
   "No relevant approved knowledge was found."
4. Return the IDs of the records used.
5. Return valid JSON with:
   - answer
   - used_record_ids
"""

    response = client.chat.completions.create(
        model=GROQ_MODEL,
        messages=[
            {
                "role": "system",
                "content": system_prompt
            },
            {
                "role": "user",
                "content": f"""
Approved business knowledge:

{knowledge_text}

Question:
{question}
"""
            }
        ],
        response_format={
            "type": "json_object"
        }
    )

    result = json.loads(
        response.choices[0].message.content
    )

    # Only accept IDs that actually exist in the supplied records
    valid_ids = {
        str(record["id"])
        for record in knowledge_records
    }

    used_ids = [
        record_id
        for record_id in result.get("used_record_ids", [])
        if str(record_id) in valid_ids
    ]

    return {
        "answer": result.get(
            "answer",
            "No relevant approved knowledge was found."
        ),
        "used_record_ids": used_ids
    }
