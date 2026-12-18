
import os
import json
from typing import Optional, List

from dotenv import load_dotenv
from groq import Groq
from pydantic import BaseModel


# Load environment variables
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
load_dotenv(os.path.join(BASE_DIR, ".env"))
load_dotenv(os.path.join(BASE_DIR, "backend", ".env"))

API_KEY = os.getenv("GROQ_API_KEY")

MODEL_NAME = os.getenv(
    "GROQ_MODEL",
    "openai/gpt-oss-20b"
)

if not API_KEY:
    raise ValueError("GROQ_API_KEY is missing from .env")


# Connect to Groq
client = Groq(api_key=API_KEY)


# Structure of a generated business rule
class GeneratedRule(BaseModel):
    title: str
    decision: str
    reason: Optional[str] = None
    condition_text: Optional[str] = None
    exception_text: Optional[str] = None
    previous_experience: Optional[str] = None
    risk: Optional[str] = None
    advice: Optional[str] = None
    related_entity: Optional[str] = None


class RuleGenerationResponse(BaseModel):
    rules: List[GeneratedRule]


def generate_business_rules(knowledge_records: list):

    if not knowledge_records:
        raise ValueError("No knowledge records provided")

    prompt = """
You are TACIT, a business rule generation assistant.

Your task is to analyse structured business knowledge
and generate clear, actionable business rules.

IMPORTANT RULES:

1. Generate rules ONLY from the provided knowledge.
2. Never invent business policies.
3. Preserve the original meaning.
4. Do not turn a simple observation into a strict
   restriction unless the information supports it.
5. Make rules clear enough for employees to follow.
6. Separate different decisions into separate rules.
7. Include conditions and exceptions when available.
8. Use null for information that is not available.
9. Do not approve rules. All generated rules must be
   reviewed by a human business owner.

Each rule must contain:

title
decision
reason
condition_text
exception_text
previous_experience
risk
advice
related_entity

Return the result in the specified JSON structure.
"""

    try:
        print("Generating business rules using Groq...", flush=True)

        response = client.chat.completions.create(
            model=MODEL_NAME,
            messages=[
                {
                    "role": "system",
                    "content": prompt
                },
                {
                    "role": "user",
                    "content": (
                        "Generate business rules from "
                        "these structured knowledge records:\n\n"
                        + json.dumps(knowledge_records)
                    )
                }
            ],
            response_format={
                "type": "json_schema",
                "json_schema": {
                    "name": "business_rule_generation",
                    "strict": False,
                    "schema": RuleGenerationResponse.model_json_schema()
                }
            }
        )

        response_text = response.choices[0].message.content

        if not response_text:
            raise ValueError("Groq returned an empty response")

        result = RuleGenerationResponse.model_validate_json(
            response_text
        )

        generated_rules = [
            rule.model_dump()
            for rule in result.rules
        ]

        print(
            f"Generated {len(generated_rules)} business rules!",
            flush=True
        )

        return generated_rules

    except Exception as error:
        print("Rule generation failed:", repr(error), flush=True)
        raise
