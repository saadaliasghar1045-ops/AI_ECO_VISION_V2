
import os

from dotenv import load_dotenv
from google import genai
from google.genai import types
from google.genai.errors import ServerError
from fastapi import HTTPException
from pydantic import BaseModel, Field

from app.schemas.waste_reports import (
    DetectedObject,
    DIYSuggestion,
)


load_dotenv()

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.8-flash")

if not GEMINI_API_KEY:
    raise ValueError("GEMINI_API_KEY is missing")


client = genai.Client(api_key=GEMINI_API_KEY)


# --------------------------------------------------
# GEMINI RESPONSE SCHEMA
# --------------------------------------------------

class WasteAnalysis(BaseModel):
    detected_objects: list[DetectedObject] = Field(
        default_factory=list
    )

    material_types: list[str] = Field(
        default_factory=list
    )

    disposal_guidance: str

    diy_suggestion: DIYSuggestion | None = None


# --------------------------------------------------
# FRIENDLY API ERROR
# --------------------------------------------------

AI_BUSY_MESSAGE = (
    "EcoVision currently uses a free AI API. "
    "Due to high demand, the AI service is experiencing "
    "peak-time traffic and cannot process your request "
    "right now. Please try again in a few moments. "
    "Thank you for your patience!"
)


async def analyze_waste_image(
    image_data: bytes,
    mime_type: str,
    user_preferences: str | None = None
) -> dict:

    preferences = (
        user_preferences.strip()
        if user_preferences and user_preferences.strip()
        else "No DIY preferences provided."
    )

    prompt = f"""
    You are an environmental waste analysis assistant.

    Analyze the uploaded image and identify every recognizable
    waste object individually.

    IMPORTANT:
    Return separate information for every detected object.
    Never combine multiple objects into one object entry.

    For EACH detected object, provide:

    1. BASIC IDENTIFICATION
       - Object name
       - Likely material
       - Whether it is generally recyclable
       - Short explanatory notes

    2. HAZARD ASSESSMENT
       - Whether the object may be potentially hazardous.
       - Hazard level: low, moderate, high, or unknown.
       - Explain the reason for the assessment.

       Do not claim that an object is hazardous merely because
       its appearance is unfamiliar.
       Consider recognizable batteries, electronic waste,
       chemical containers and similar materials.
       If the available evidence is insufficient, use unknown.

    3. CHEMICAL COMPOSITION
       - Identify chemical components only when supported
         by reliable, established material knowledge.
       - Never infer exact chemical percentages from appearance.
       - Do not invent chemical names or percentages.
       - If composition is not verified, return an empty
         components list.
       - Use not_assessed when no reliable reference is available.

    4. ENVIRONMENTAL POLLUTANT IDENTIFICATION:

        For EVERY detected object, assess its potential environmental
        pollutants and harmful substances.

        Consider relevant substances from these groups:

        GREENHOUSE GASES:
        - Carbon dioxide (CO2)
        - Methane (CH4)
        - Nitrous oxide (N2O)

        AIR POLLUTANTS:
        - Carbon monoxide (CO)
        - Nitrogen oxides (NOx)
        - Sulfur dioxide (SO2)
        - Ammonia (NH3)
        - Volatile organic compounds (VOCs)
        - Particulate matter

        HAZARDOUS CHEMICALS:
        - Bisphenol A (BPA)
        - Phthalates
        - PFAS
        - Polycyclic aromatic hydrocarbons (PAHs)
        - Dioxins and furans
        - Synthetic dyes
        - Flame retardants

        TOXIC MATERIALS AND CONTAMINANTS:
        - Lead
        - Mercury
        - Cadmium
        - Chromium
        - Arsenic
        - Nickel
        - Microplastics

        NUTRIENT POLLUTANTS:
        - Phosphorus compounds
        - Nitrogen compounds

        For each relevant substance:

        1. Identify its name and chemical formula when known.
        2. Classify its relationship with the waste:
        material component, potential emission, potential leachate,
        decomposition product, or combustion product.
        3. Explain its environmental effects.
        4. Explain the conditions under which it may be released.
        5. Provide confidence and evidence basis.

        SCIENTIFIC RESTRICTIONS:

        - Do not claim that every listed substance exists in every
        waste material.
        - Do not assume that a substance is being emitted simply
        because an object is visible.
        - Distinguish actual material constituents from substances
        that could be released under specific conditions.
        - Never infer exact chemical composition from appearance.
        - Never invent emission quantities or pollutant concentrations.
        - If there is insufficient evidence, omit the substance.
        - Use material-specific reference information when available.
        - If no reliable assessment is possible, return an empty
        identified_substances list.

    5. DISPOSAL GUIDANCE
       Give practical, understandable disposal and recycling
       recommendations.

    6. DIY SUGGESTION
       User preferences:
       {preferences}

       Suggest a realistic DIY project using suitable
       identified waste materials when appropriate.

       Include:
       - Project title
       - Description
       - Materials needed
       - Tools needed
       - Difficulty
       - Steps

       If no safe or practical DIY project is appropriate,
       return null.

    SAFETY:
    - Do not recommend handling hazardous waste casually.
    - Do not recommend opening batteries or electronic
      components.
    - Avoid projects requiring dangerous chemicals,
      electrical modifications or unsafe tools.
    - Do not suggest using contaminated materials.

    GENERAL RULES:
    - Avoid guessing when an object cannot be identified.
    - Do not duplicate the same physical object.
    - Return an empty detected_objects list if no recognizable
      waste is visible.
    - Use understandable language.
    """

    image_part = types.Part.from_bytes(
        data=image_data,
        mime_type=mime_type
    )

    try:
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

    except ServerError as e:
        if e.code == 503:
            raise HTTPException(
                status_code=503,
                detail=AI_BUSY_MESSAGE
            ) from e

        raise

    result = response.parsed

    if result is None:
        raise ValueError(
            "Gemini returned no structured analysis"
        )

    return result.model_dump()
