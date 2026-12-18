
from typing import Annotated
from fastapi import FastAPI,File,Form, HTTPException, UploadFile
from PIL import Image
from pydantic import BaseModel, Field
from google import genai 
from google.genai import types

# Routers 
from app.routers.profile import router as profile_router
from app.routers.waste_reports import router as reports_router

# client = genai.Client()

import uvicorn 
import io

app = FastAPI(
    title="EcoVision API",
    description="Backend API for EcoVision",
    version="1.0.0"
)

# including routers
app.include_router(profile_router)
app.include_router(reports_router)

@app.get("/")
def home():
    return {
        "message": "Welcome to EcoVision API!",
        "status": "running"
    }


class free_AI_request(BaseModel):
    personal_info : str | None
    message : str

@app.post("/detections")
async def ask_ai(image: Annotated[UploadFile, File(description="Image file uploaded from frontend")],
    request: Annotated[free_AI_request , Form()],):
    
    img_bytes = await image.read()
    prompt = request.message
    if request.personal_info :
        prompt = f"User details: {request.personal_info}\n\nQuestion: {request.message}"
        
    response = await client.aio.models.generate_content(
        model="gemini-3.5-flash-lite",
        contents=[
            prompt,
            types.Part.from_bytes(
                data=img_bytes,
                mime_type=image.content_type or "image/jpeg",
            ),
        ],
    )
    
    
    
        
    
    
    

