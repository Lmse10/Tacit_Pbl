import os
from dotenv import load_dotenv
from google import genai

load_dotenv()

client = genai.Client(
    api_key=os.getenv("GEMINI_API_KEY")
)

models_to_test = [
    "antigravity-preview-latest",
    "deep-research-preview-04-2026"
]

for model_name in models_to_test:

    print(f"\nTesting: {model_name}")

    try:
        response = client.models.generate_content(
            model=model_name,
            contents="Reply with exactly: AI connection successful"
        )

        print("SUCCESS!")
        print(response.text)
        print("Working model:", model_name)
        break

    except Exception as error:
        print("FAILED:", repr(error))

