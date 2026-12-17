
import os
from dotenv import load_dotenv
from supabase import create_client
from getpass import getpass

# Load Supabase credentials from backend/.env
load_dotenv("backend/.env")

url = os.getenv("SUPABASE_URL")
key = os.getenv("SUPABASE_KEY")

if not url or not key:
    raise ValueError("Supabase credentials missing in backend/.env")

supabase = create_client(url, key)

email = input("Enter your Supabase email: ")
password = getpass("Enter your Supabase password: ")

response = supabase.auth.sign_in_with_password({
    "email": email,
    "password": password
})

print("\nLogin successful!")
print("\nYour access token is:\n")
print(response.session.access_token)
