
from pydantic import BaseModel, Field
from typing import Optional, List, Literal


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


QuestionIntent = Literal[
    "Policies",
    "Rules and Conditions",
    "Procedures and Workflows",
    "Decisions",
    "Reasons and Explanations",
    "Exceptions",
    "Risks and Warnings",
    "Historical Experiences",
    "Recommendations and Advice",
    "Entity and Relationship Queries",
]

KnowledgeField = Literal[
    "decision",
    "reason",
    "condition_text",
    "exception_text",
    "previous_experience",
    "risk",
    "advice",
    "title",
    "category",
    "related_entity",
]


class QuestionAnalysis(BaseModel):
    """Structured question-understanding output for the TACIT chatbot."""

    intents: List[QuestionIntent] = Field(default_factory=list)
    keywords: List[str] = Field(default_factory=list)
    entities: List[str] = Field(default_factory=list)
    conditions: List[str] = Field(default_factory=list)
    relevant_business_concepts: List[str] = Field(default_factory=list)
    required_knowledge_fields: List[KnowledgeField] = Field(default_factory=list)
    is_ambiguous: bool = False
    ambiguity_reason: Optional[str] = None
    clarification_needed: bool = False
    clarification_question: Optional[str] = None
