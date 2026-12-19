import asyncio
import inspect
import os

from dotenv import load_dotenv
from supabase import acreate_client

load_dotenv()


async def main():
    client = await acreate_client(
        os.getenv("SUPABASE_URL"),
        os.getenv("SUPABASE_PUBLISHABLE_KEY")
    )

    print("Auth get_user:", inspect.iscoroutinefunction(client.auth.get_user))

    query = client.table("waste_reports").select("*")
    print("Database execute:", inspect.iscoroutinefunction(query.execute))

    storage = client.storage.from_("waste-images")
    print("Storage upload:", inspect.iscoroutinefunction(storage.upload))
    print("Storage remove:", inspect.iscoroutinefunction(storage.remove))

    await client.aclose()


# asyncio.run(main())

# from app.services.gemini import client

# import inspect

# print(
#     "Gemini generate_content:",
#     inspect.iscoroutinefunction(
#         client.aio.models.generate_content
#     )
# )



import asyncio
import inspect
import os

from dotenv import load_dotenv
from supabase import acreate_client

load_dotenv()


async def main():
    client = await acreate_client(
        os.getenv("SUPABASE_URL"),
        os.getenv("SUPABASE_PUBLISHABLE_KEY")
    )

    print("Client with_token:", hasattr(client, "with_token"))
    print("Storage set_auth:", hasattr(client.storage, "set_auth"))
    print("Storage _headers:", hasattr(client.storage, "_headers"))

    print("Client close:", hasattr(client, "close"))
    print("Client aclose:", hasattr(client, "aclose"))

    print(
        "PostgREST auth:",
        inspect.signature(client.postgrest.auth)
    )

    await client.auth.get_user(
        "YOUR_TEST_ACCESS_TOKEN"
    )


asyncio.run(main())