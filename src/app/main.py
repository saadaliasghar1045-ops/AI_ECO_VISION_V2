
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




    
        
    
    
    

