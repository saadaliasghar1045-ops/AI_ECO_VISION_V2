import asyncio
import os
import time
from collections import Counter, defaultdict

from fastapi import APIRouter, Depends, HTTPException
from supabase import acreate_client

from app.core.auth import get_authenticated_supabase
from app.core.supabase import SUPABASE_URL

router = APIRouter(prefix="/community", tags=["Community Insights"])
GASES = {"greenhouse_gas", "air_pollutant"}
CACHE_SECONDS = 60
_cache = {}
_client = None


async def cached(name, build):
    # Community data is the same for every signed-in user, so build it once a minute.
    saved = _cache.get(name)
    if saved and time.monotonic() - saved[0] < CACHE_SECONDS:
        return saved[1]
    value = await build()
    _cache[name] = (time.monotonic(), value)
    return value


async def admin_client(auth=Depends(get_authenticated_supabase)):
    # Only signed-in users get here. Return public fields and totals only.
    key = os.getenv("SUPABASE_SERVICE_ROLE_KEY")
    if not key:
        raise HTTPException(503, "Add SUPABASE_SERVICE_ROLE_KEY to .env to see community data")
    global _client
    if _client is None:
        _client = await acreate_client(SUPABASE_URL, key)
    return _client


async def fetch_all(client, table, fields):
    rows, size = [], 1000
    while True:
        page = (await client.table(table).select(fields).order("id")
                .range(len(rows), len(rows) + size - 1).execute()).data or []
        rows += page
        if len(page) < size:
            return rows


@router.get("/members")
async def get_members(client=Depends(admin_client)):
    return await cached("members", lambda: build_members(client))


async def build_members(client):
    members, challenge_rows, stats_result, progress = await asyncio.gather(
        fetch_all(client, "profiles", "id, username, full_name, bio, avatar_path"),
        fetch_all(client, "eco_challenges", "id, title, badge_name"),
        client.table("user_eco_stats").select("user_id, badges_earned, challenges_completed").execute(),
        fetch_all(client, "user_challenges", "id, user_id, challenge_id, status"),
    )
    challenges = {c["id"]: c for c in challenge_rows}
    stats = stats_result.data or []
    stats = {s["user_id"]: s for s in stats}
    done = defaultdict(list)
    for row in progress:
        if row["status"] == "completed":
            done[row["user_id"]].append(challenges.get(row["challenge_id"], {"title": "Past challenge"}))
    for member in members:
        member["badges_earned"] = stats.get(member["id"], {}).get("badges_earned", 0)
        member["challenges_completed"] = stats.get(member["id"], {}).get("challenges_completed", 0)
        finished = done.get(member["id"], [])
        member["completed"] = [c["title"] for c in finished]
        member["badges"] = [c["badge_name"] for c in finished if c.get("badge_name")]
    return members


@router.get("/detections")
async def get_detections(client=Depends(admin_client)):
    return await cached("detections", lambda: build_detections(client))


async def build_detections(client):
    days = defaultdict(lambda: {"materials": Counter(), "gases": Counter()})
    for report in await fetch_all(client, "waste_reports", "id, created_at, material_types, detected_objects"):
        day = days[report["created_at"][:10]]
        day["materials"].update(m.strip().title() for m in report.get("material_types") or [] if m.strip())
        for item in report.get("detected_objects") or []:
            profile = item.get("environmental_profile") or {}
            day["gases"].update({
                s["name"].strip().title()
                for s in profile.get("identified_substances") or []
                if s.get("category") in GASES and s.get("name")
            })
    return [{"date": date, **counts} for date, counts in sorted(days.items())]
