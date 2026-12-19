
import os
from dotenv import load_dotenv
from google import genai
from google.genai import types
from pydantic import BaseModel

load_dotenv()

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.8-flash")

if not GEMINI_API_KEY:
    raise ValueError("GEMINI_API_KEY is missing")

client = genai.Client(api_key=GEMINI_API_KEY)


class DetectedObject(BaseModel):
    object_name: str
    material: str
    recyclable: bool
    notes: str


class WasteAnalysis(BaseModel):
    detected_objects: list[DetectedObject]
    material_types: list[str]
    disposal_guidance: str


async def analyze_waste_image(
    image_data: bytes,
    mime_type: str
) -> dict:

    prompt = """
    You are an environmental waste analysis assistant.

    Analyze the uploaded image and identify visible waste materials.

    Instructions:
    1. Identify recognizable waste objects.
    2. Determine their likely material.
    3. Indicate whether each object is generally recyclable.
    4. Provide a short explanation for each object.
    5. Give practical disposal and recycling guidance.
    6. Avoid guessing when an object cannot be identified.
    7. If no waste is visible, return an empty detected_objects list.
    8. Do not claim that an object is recyclable if its material
       or local recycling requirements are uncertain.

    Focus on useful, understandable recommendations.
    """

    image_part = types.Part.from_bytes(
        data=image_data,
        mime_type=mime_type
    )

    response = await client.aio.models.generate_content(
        model=GEMINI_MODEL,
        contents=[
            image_part,
            prompt
        ],
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=WasteAnalysis,
            temperature=0.2,
        )
    )

    result = response.parsed

    if result is None:
        raise ValueError("Gemini returned no structured analysis")

    return result.model_dump()
