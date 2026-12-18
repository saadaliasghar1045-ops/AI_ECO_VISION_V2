import os
from dotenv import load_dotenv
from supabase import create_client
import base64
import json

load_dotenv()

supabase = create_client(
    os.getenv("SUPABASE_URL"),
    os.getenv("SUPABASE_PUBLISHABLE_KEY")
)

email = input("Enter test user email: ")
password = input("Enter test user password: ")

response = supabase.auth.sign_in_with_password({
    "email": email,
    "password": password
})

print("\nLogin successful!")
token = response.session.access_token

payload_part = token.split(".")[1]
payload_part += "=" * (-len(payload_part) % 4)

claims = json.loads(
    base64.urlsafe_b64decode(payload_part)
)

print("\nJWT diagnostics:")
print("Role:", claims.get("role"))
print("Subject:", claims.get("sub"))
print("Issuer:", claims.get("iss"))
print("Algorithm:", json.loads(
    base64.urlsafe_b64decode(
        token.split(".")[0] + "=" * (-len(token.split(".")[0]) % 4)
    )
).get("alg"))
print("User ID:", response.user.id)
print("\nAccess Token:\n")
print(response.session.access_token)

# "eyJhbGciOiJFUzI1NiIsImtpZCI6ImI0ZWJlNmFiLTY2NTctNDJmMC04NzdkLTM5ZTcwNzMzMWRlZCIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJodHRwczovL29xdmRsb2lyaHpueHhxZWd4bXZsLnN1cGFiYXNlLmNvL2F1dGgvdjEiLCJzdWIiOiJiNzRjMTgyMy02NjdiLTQ2ZjUtYWM2YS1mMzQ1MTJhZmI4YmMiLCJhdWQiOiJhdXRoZW50aWNhdGVkIiwiZXhwIjoxNzk3NjAwODI2LCJpYXQiOjE3OTc1OTcyMjYsImVtYWlsIjoic2FhZGFsaWFzZ2hhcjEwNDVAZ21haWwuY29tIiwicGhvbmUiOiIiLCJhcHBfbWV0YWRhdGEiOnsicHJvdmlkZXIiOiJlbWFpbCIsInByb3ZpZGVycyI6WyJlbWFpbCJdfSwidXNlcl9tZXRhZGF0YSI6eyJlbWFpbF92ZXJpZmllZCI6dHJ1ZX0sInJvbGUiOiJhdXRoZW50aWNhdGVkIiwiYWFsIjoiYWFsMSIsImFtciI6W3sibWV0aG9kIjoicGFzc3dvcmQiLCJ0aW1lc3RhbXAiOjE3OTc1OTcyMjZ9XSwic2Vzc2lvbl9pZCI6Ijc0ODZiYzc4LWE0YmYtNDA2MS04OGYzLWNiMDRkN2RkZGMyZiIsImlzX2Fub255bW91cyI6ZmFsc2V9.KJBszR-9zrL7dfUFzxxkT6TckBbF2j84IHMDjzV0KSgtaQB6YF4bQgwJvpW4PapiEoEpLJl0jD8sVCowCCrFgw"

