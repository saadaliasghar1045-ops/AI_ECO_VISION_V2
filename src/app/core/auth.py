

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials

from supabase import acreate_client, AsyncClient

from app.core.supabase import (
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY,
)


bearer_scheme = HTTPBearer(auto_error=False)


async def get_authenticated_supabase(
    credentials: HTTPAuthorizationCredentials = Depends(
        bearer_scheme
    ),
):
    if credentials is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
        )

    token = credentials.credentials

    try:
        client: AsyncClient = await acreate_client(
            SUPABASE_URL,
            SUPABASE_PUBLISHABLE_KEY,
        )

        # Verify the user's JWT.
        response = await client.auth.get_user(token)

        if response.user is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid authentication token",
            )

        # Forward JWT to database requests.
        client.postgrest.auth(token)

        # Forward JWT to Storage requests.
        client.storage._headers["Authorization"] = (
            f"Bearer {token}"
        )

        print("Authenticated user ID:", response.user.id)

        return response.user, client

    except HTTPException:
        raise

    except Exception as error:
        print("AUTHENTICATION ERROR:", repr(error))

        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication failed",
        )
