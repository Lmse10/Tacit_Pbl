
import os
from dotenv import load_dotenv
from groq import Groq

# Load environment variables
load_dotenv()

api_key = os.getenv("GROQ_API_KEY")

if not api_key:
    raise ValueError("GROQ_API_KEY not found in .env")

# Connect to Groq
client = Groq(api_key=api_key)

print("Testing Groq connection...")

try:
    response = client.chat.completions.create(
        model="openai/gpt-oss-20b",
        messages=[
            {
                "role": "user",
                "content": "Reply with exactly: Groq connection successful"
            }
        ],
        temperature=0
    )

    print("\nSUCCESS!")
    print(response.choices[0].message.content)

except Exception as error:
    print("\nGROQ ERROR:")
    print(repr(error))
