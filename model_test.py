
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


def analyze_waste_image(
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

    response = client.models.generate_content(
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


###############


from pathlib import Path
import mimetypes
import json

from app.services.gemini import analyze_waste_image

# 1. Give the path of an image on your computer
image_path = Path(
    r"C:\My storage\My_Ml_projects\AI_ECO_VISION_V1\test_images\neel2.jpeg"
)

# 2. Read image as bytes
image_data = image_path.read_bytes()

# 3. Detect image MIME type
mime_type, _ = mimetypes.guess_type(image_path)

if mime_type not in {"image/jpeg", "image/png", "image/webp"}:
    raise ValueError("Unsupported image format")

print("Image loaded successfully!")
print("Image size:", len(image_data), "bytes")
print("Image type:", mime_type)

# 4. Send image to Gemini
result = analyze_waste_image(
    image_data=image_data,
    mime_type=mime_type
)

# 5. Display the result
print("\nGEMINI ANALYSIS:")
print(json.dumps(result, indent=4))
