import json
import unittest
from types import SimpleNamespace
from unittest.mock import patch

import chatbot
from schemas import QuestionAnalysis


def _mock_groq_response(payload: dict):
    message = SimpleNamespace(content=json.dumps(payload))
    choice = SimpleNamespace(message=message)
    return SimpleNamespace(choices=[choice])


class TestQuestionAnalysis(unittest.TestCase):
    def test_simple_policy_question(self):
        payload = {
            "intents": ["Policies"],
            "keywords": ["refund", "policy"],
            "entities": [],
            "conditions": [],
            "relevant_business_concepts": ["refunds"],
            "required_knowledge_fields": ["title", "category", "decision"],
            "is_ambiguous": False,
            "ambiguity_reason": None,
            "clarification_needed": False,
            "clarification_question": None,
        }
        with patch.object(
            chatbot.client.chat.completions,
            "create",
            return_value=_mock_groq_response(payload),
        ):
            result = chatbot.analyze_question("What is our refund policy?")

        self.assertIsInstance(result, QuestionAnalysis)
        self.assertEqual(result.intents, ["Policies"])
        self.assertIn("decision", result.required_knowledge_fields)
        self.assertFalse(result.is_ambiguous)
        self.assertFalse(result.clarification_needed)

    def test_question_asking_why(self):
        payload = {
            "intents": ["Reasons and Explanations"],
            "keywords": ["why", "credit limit", "reduced"],
            "entities": [],
            "conditions": [],
            "relevant_business_concepts": ["credit management"],
            "required_knowledge_fields": ["reason"],
            "is_ambiguous": False,
            "ambiguity_reason": None,
            "clarification_needed": False,
            "clarification_question": None,
        }
        with patch.object(
            chatbot.client.chat.completions,
            "create",
            return_value=_mock_groq_response(payload),
        ):
            result = chatbot.analyze_question("Why was the credit limit reduced?")

        self.assertIn("Reasons and Explanations", result.intents)
        self.assertIn("reason", result.required_knowledge_fields)

    def test_question_involving_conditions(self):
        payload = {
            "intents": ["Rules and Conditions"],
            "keywords": ["discount", "bulk", "100 units"],
            "entities": [],
            "conditions": ["order >= 100 units"],
            "relevant_business_concepts": ["pricing", "discounts"],
            "required_knowledge_fields": ["condition_text"],
            "is_ambiguous": False,
            "ambiguity_reason": None,
            "clarification_needed": False,
            "clarification_question": None,
        }
        with patch.object(
            chatbot.client.chat.completions,
            "create",
            return_value=_mock_groq_response(payload),
        ):
            result = chatbot.analyze_question(
                "When do we apply a bulk discount on orders over 100 units?"
            )

        self.assertIn("Rules and Conditions", result.intents)
        self.assertIn("condition_text", result.required_knowledge_fields)
        self.assertEqual(result.conditions, ["order >= 100 units"])

    def test_question_asking_about_exceptions(self):
        payload = {
            "intents": ["Exceptions"],
            "keywords": ["exception", "late fee", "waive"],
            "entities": [],
            "conditions": [],
            "relevant_business_concepts": ["billing", "late fees"],
            "required_knowledge_fields": ["exception_text"],
            "is_ambiguous": False,
            "ambiguity_reason": None,
            "clarification_needed": False,
            "clarification_question": None,
        }
        with patch.object(
            chatbot.client.chat.completions,
            "create",
            return_value=_mock_groq_response(payload),
        ):
            result = chatbot.analyze_question(
                "Are there any exceptions to the late fee rule?"
            )

        self.assertIn("Exceptions", result.intents)
        self.assertIn("exception_text", result.required_knowledge_fields)

    def test_question_combining_multiple_intents(self):
        payload = {
            "intents": ["Decisions", "Reasons and Explanations", "Risks and Warnings"],
            "keywords": ["vendor", "switch", "risk"],
            "entities": [],
            "conditions": [],
            "relevant_business_concepts": ["procurement", "risk management"],
            "required_knowledge_fields": [],
            "is_ambiguous": False,
            "ambiguity_reason": None,
            "clarification_needed": False,
            "clarification_question": None,
        }
        with patch.object(
            chatbot.client.chat.completions,
            "create",
            return_value=_mock_groq_response(payload),
        ):
            result = chatbot.analyze_question(
                "What did we decide about switching vendors, why, and what are the risks?"
            )

        self.assertEqual(len(result.intents), 3)
        for field in ("decision", "reason", "risk"):
            self.assertIn(field, result.required_knowledge_fields)

    def test_ambiguous_question(self):
        payload = {
            "intents": ["Policies"],
            "keywords": ["it", "handle"],
            "entities": [],
            "conditions": [],
            "relevant_business_concepts": [],
            "required_knowledge_fields": ["decision"],
            "is_ambiguous": True,
            "ambiguity_reason": "Unclear what 'it' refers to.",
            "clarification_needed": True,
            "clarification_question": "Which process or policy are you asking about?",
        }
        with patch.object(
            chatbot.client.chat.completions,
            "create",
            return_value=_mock_groq_response(payload),
        ):
            result = chatbot.analyze_question("How do we handle it?")

        self.assertTrue(result.is_ambiguous)
        self.assertTrue(result.clarification_needed)
        self.assertIsNotNone(result.clarification_question)

    def test_question_containing_entities(self):
        payload = {
            "intents": ["Entity and Relationship Queries"],
            "keywords": ["Acme Corp", "payment terms"],
            "entities": ["Acme Corp"],
            "conditions": [],
            "relevant_business_concepts": ["customer terms"],
            "required_knowledge_fields": ["related_entity"],
            "is_ambiguous": False,
            "ambiguity_reason": None,
            "clarification_needed": False,
            "clarification_question": None,
        }
        with patch.object(
            chatbot.client.chat.completions,
            "create",
            return_value=_mock_groq_response(payload),
        ):
            result = chatbot.analyze_question(
                "What are our payment terms with Acme Corp?"
            )

        self.assertIn("Entity and Relationship Queries", result.intents)
        self.assertIn("Acme Corp", result.entities)
        self.assertIn("related_entity", result.required_knowledge_fields)

    def test_empty_question_raises(self):
        with self.assertRaises(ValueError):
            chatbot.analyze_question("   ")


if __name__ == "__main__":
    unittest.main()
