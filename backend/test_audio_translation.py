import re
import unittest
from types import SimpleNamespace

from audio_translation import detect_audio_language, resolve_audio_language, translate_business_audio


class MockGroqClient:
    def __init__(self, response_builder):
        self.response_builder = response_builder
        self.last_request = None
        self.chat = SimpleNamespace(completions=SimpleNamespace(create=self.create))

    def create(self, **request):
        self.last_request = request
        content = self.response_builder(request["messages"][1]["content"])
        return SimpleNamespace(
            choices=[SimpleNamespace(message=SimpleNamespace(content=content))]
        )


class AudioTranslationTests(unittest.TestCase):
    def test_detects_pure_kannada(self):
        self.assertEqual(detect_audio_language("ಗ್ರಾಹಕರಿಗೆ ಪಾವತಿ ಯಾವಾಗ ಮಾಡಬೇಕು?", "kn"), "kn")

    def test_detects_english(self):
        self.assertEqual(detect_audio_language("When is the supplier payment due?", "en"), "en")

    def test_detects_mixed_kannada_and_english(self):
        self.assertEqual(
            detect_audio_language("ಗ್ರಾಹಕರ purchase amount ₹50,000 ಆಗಿದೆ", "kn"),
            "mixed",
        )

    def test_selected_kannada_is_used_when_detection_is_unknown(self):
        self.assertEqual(resolve_audio_language("Raviyavar purchase amount issue", None, "kn"), "kn")

    def test_selected_english_is_used_when_detection_is_unknown(self):
        self.assertEqual(resolve_audio_language("Raviyavar purchase amount issue", None, "en"), "en")

    def test_preserves_numbers_and_english_business_terms(self):
        transcript = "ರವಿಯವರ purchase amount ₹50,000 supplier payment stock customer"

        def mock_translation(prepared):
            tokens = re.findall(r"TACITKEEP\d+TOKEN", prepared)
            self.assertEqual(len(tokens), 1)
            self.assertIn("purchase amount", prepared)
            self.assertIn("supplier payment stock customer", prepared)
            return f"Ravi's purchase amount is {tokens[0]} for the supplier payment, stock, and customer."

        client = MockGroqClient(mock_translation)
        translated, valid = translate_business_audio(client, "mock-model", transcript)

        self.assertTrue(valid)
        self.assertIn("purchase amount", translated)
        self.assertIn("₹50,000", translated)
        self.assertIn("supplier", translated)
        self.assertIn("payment", translated)
        self.assertIn("stock", translated)
        self.assertIn("customer", translated)
        self.assertIn("names", client.last_request["messages"][0]["content"])

    def test_returns_original_when_mock_translation_drops_protected_values(self):
        transcript = "Supplier owes ₹12,500 for stock"
        client = MockGroqClient(lambda _: "The supplier owes a payment.")

        translated, valid = translate_business_audio(client, "mock-model", transcript)

        self.assertFalse(valid)
        self.assertEqual(translated, transcript)

    def test_accepts_preserved_kannada_name_when_numeric_tokens_survive(self):
        transcript = "ಗ್ರಾಹಕರಿಗೆ ಪಾವತಿ ಯಾವಾಗ?"
        client = MockGroqClient(lambda _: "ರವಿಯವರ customer payment is due.")

        translated, valid = translate_business_audio(client, "mock-model", transcript)

        self.assertTrue(valid)
        self.assertIn("ರವಿಯವರ", translated)


if __name__ == "__main__":
    unittest.main()
