
from pydantic import BaseModel
from typing import Optional, List


class KnowledgeRecord(BaseModel):
    category: str
    title: str
    decision: str

    reason: Optional[str] = None
    condition_text: Optional[str] = None
    exception_text: Optional[str] = None
    previous_experience: Optional[str] = None
    risk: Optional[str] = None
    advice: Optional[str] = None
    related_entity: Optional[str] = None


class KnowledgeExtractionResponse(BaseModel):
    records: List[KnowledgeRecord]
