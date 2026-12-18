
import os

from dotenv import load_dotenv
from supabase import create_client, Client


# Load environment variables from .env
load_dotenv()


# Read Supabase credentials
SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_PUBLISHABLE_KEY = os.getenv(
    "SUPABASE_PUBLISHABLE_KEY"
)


# Check configuration
if not SUPABASE_URL:
    raise ValueError("SUPABASE_URL is missing")

if not SUPABASE_PUBLISHABLE_KEY:
    raise ValueError("SUPABASE_PUBLISHABLE_KEY is missing")


# Create Supabase client
supabase: Client = create_client(
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY
)
