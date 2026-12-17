
import os
from getpass import getpass
from pathlib import Path
from dotenv import load_dotenv
from supabase import create_client

load_dotenv(Path(__file__).resolve().parent / ".env")

url = os.getenv("SUPABASE_URL")
key = os.getenv("SUPABASE_KEY")

client = create_client(url, key)

email = input("Enter owner/successor email: ")
password = getpass("Enter password: ")

response = client.auth.sign_in_with_password({
    "email": email,
    "password": password
})

print("\nLogin successful!")
print("\nAccess token:\n")
print(response.session.access_token)
