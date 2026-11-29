import os
from dotenv import load_dotenv
from google import genai

load_dotenv()

client = genai.Client(
    api_key=os.getenv("GEMINI_API_KEY")
)

print("\nAVAILABLE TEXT GENERATION MODELS\n")

try:
    for model in client.models.list():

        actions = model.supported_actions or []

        if "generateContent" in actions:
            print("Model:", model.name)
            print("Supported actions:", actions)
            print("-" * 50)

except Exception as error:
    print("Error:", repr(error))
