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


class TestAnswerGeneration(unittest.TestCase):
    def test_single_record_answer(self):
        records = [
            {
                "id": "rec-1",
                "source_id": "src-1",
                "title": "Refund Policy",
                "decision": "Refunds are allowed within 30 days.",
            }
        ]
        payload = {
            "answer": "Refunds are allowed within 30 days.",
            "used_record_ids": ["rec-1"],
            "clarification_needed": False,
        }
        with patch.object(
            chatbot.client.chat.completions,
            "create",
            return_value=_mock_groq_response(payload),
        ):
            res = chatbot.answer_question("What is the refund policy?", records)

        self.assertEqual(res["used_record_ids"], ["rec-1"])
        self.assertEqual(res["source_ids"], ["src-1"])
        self.assertEqual(res["confidence"], "medium")
        self.assertFalse(res["clarification_needed"])

    def test_combining_multiple_records(self):
        records = [
            {"id": "rec-1", "source_id": "src-1", "decision": "Standard net-30 terms."},
            {"id": "rec-2", "source_id": "src-2", "exception_text": "VIPs get net-60."},
        ]
        payload = {
            "answer": "Standard terms are net-30, with net-60 for VIPs.",
            "used_record_ids": ["rec-1", "rec-2"],
            "clarification_needed": False,
        }
        with patch.object(
            chatbot.client.chat.completions,
            "create",
            return_value=_mock_groq_response(payload),
        ):
            res = chatbot.answer_question("What are our payment terms?", records)

        self.assertEqual(res["used_record_ids"], ["rec-1", "rec-2"])
        self.assertEqual(res["source_ids"], ["src-1", "src-2"])
        self.assertEqual(res["confidence"], "high")

    def test_insufficient_evidence(self):
        records = [{"id": "rec-1", "source_id": "src-1", "decision": "Net-30 terms."}]
        payload = {
            "answer": "TACIT does not have sufficient recorded information on shipping fees.",
            "used_record_ids": [],
            "clarification_needed": True,
        }
        with patch.object(
            chatbot.client.chat.completions,
            "create",
            return_value=_mock_groq_response(payload),
        ):
            res = chatbot.answer_question("What are our international shipping fees?", records)

        self.assertEqual(res["used_record_ids"], [])
        self.assertEqual(res["source_ids"], [])
        self.assertEqual(res["confidence"], "low")
        self.assertTrue(res["clarification_needed"])

    def test_no_matching_records(self):
        res = chatbot.answer_question("What is our dress code?", [])
        self.assertEqual(res["used_record_ids"], [])
        self.assertEqual(res["source_ids"], [])
        self.assertEqual(res["confidence"], "low")
        self.assertIn("sufficient", res["answer"].lower())

    def test_information_not_stored_in_tacit(self):
        records = [{"id": "rec-1", "source_id": "src-1", "decision": "Net-30 terms."}]
        payload = {
            "answer": "TACIT does not have sufficient recorded information to answer this.",
            "used_record_ids": ["fake-id-999"],  # hallucinated ID must be stripped
            "clarification_needed": False,
        }
        with patch.object(
            chatbot.client.chat.completions,
            "create",
            return_value=_mock_groq_response(payload),
        ):
            res = chatbot.answer_question("Who won the World Cup?", records)

        self.assertEqual(res["used_record_ids"], [])
        self.assertEqual(res["source_ids"], [])
        self.assertEqual(res["confidence"], "low")

    def test_multiple_knowledge_fields_with_analysis(self):
        records = [
            {
                "id": "rec-10",
                "source_id": "src-10",
                "title": "Vendor Switch",
                "decision": "Keep primary vendor.",
                "reason": "Lower defect rate.",
                "condition_text": "Unless lead time exceeds 14 days.",
                "risk": "Supply chain delay.",
            }
        ]
        analysis = QuestionAnalysis(
            intents=["Decisions", "Reasons and Explanations", "Risks and Warnings"],
            required_knowledge_fields=["decision", "reason", "risk"],
        )
        payload = {
            "answer": "Keep primary vendor due to lower defect rate, unless lead time > 14 days (risk: supply chain delay).",
            "used_record_ids": ["rec-10"],
            "clarification_needed": False,
        }
        with patch.object(
            chatbot.client.chat.completions,
            "create",
            return_value=_mock_groq_response(payload),
        ):
            res = chatbot.answer_question(
                "Why did we keep the primary vendor and what are the risks?",
                records,
                analysis=analysis,
            )

        self.assertEqual(res["used_record_ids"], ["rec-10"])
        self.assertEqual(res["source_ids"], ["src-10"])


if __name__ == "__main__":
    unittest.main()
