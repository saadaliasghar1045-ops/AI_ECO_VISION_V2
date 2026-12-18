
from typing import Annotated
from fastapi import FastAPI,File,Form, HTTPException, UploadFile
from PIL import Image
from src.app.schemas import free_AI_request 
from google import genai 
from google.genai import types
client = genai.Client()

import uvicorn 
import io

app = FastAPI(
    title="EcoVision API",
    description="Backend API for EcoVision",
    version="1.0.0"
)

@app.get("/")
def home():
    return {
        "message": "Welcome to EcoVision API!",
        "status": "running"
    }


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
    
    
    
        
    
    
    

