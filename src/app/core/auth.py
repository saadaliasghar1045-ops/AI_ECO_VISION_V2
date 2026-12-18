
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials

from supabase import create_client, Client

from app.core.supabase import (
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY
)


# Extract Bearer tokens from Authorization headers
bearer_scheme = HTTPBearer(auto_error=False)


def get_authenticated_supabase(
    credentials: HTTPAuthorizationCredentials = Depends(
        bearer_scheme
    )
):
    # 1. Check whether the request contains a token
    if credentials is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required"
        )

    token = credentials.credentials

    # 2. Create a request-specific Supabase client
    client: Client = create_client(
        SUPABASE_URL,
        SUPABASE_PUBLISHABLE_KEY
    )

    try:
        # 3. Verify the access token with Supabase Auth
        response = client.auth.get_user(token)

        if response.user is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid authentication token"
            )

        # 4. Forward this user's token to PostgREST
        client.postgrest.auth(token)
        client.storage._headers["Authorization"] = f"Bearer {token}"

        # 6. Inspect outgoing Storage requests
        def inspect_storage_request(request):
            if "/storage/v1/object/" in str(request.url):

                authorization = request.headers.get("Authorization", "")

                print("\n--- STORAGE REQUEST DEBUG ---")
                print("Authorization present:", bool(authorization))
                print("Matches user's JWT:", authorization == f"Bearer {token}")
                print("API key present:", bool(request.headers.get("apikey")))

        client.storage.session.event_hooks["request"].append(
            inspect_storage_request
        )

        # Temporary authentication diagnostics
        print(
            "Storage JWT forwarded:",
            client.storage._headers["Authorization"] == f"Bearer {token}"
        )

        print("Authenticated user ID:", response.user.id)

        return response.user, client

    except HTTPException:
        raise

    except Exception as error:
        print("AUTHENTICATION ERROR:", repr(error))

        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication failed"
        )
