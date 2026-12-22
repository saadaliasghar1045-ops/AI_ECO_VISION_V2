
from fastapi import FastAPI,File,Form, HTTPException, UploadFile

from fastapi.middleware.cors import CORSMiddleware

# Routers 
from app.routers.profile import router as profile_router
from app.routers.waste_reports import router as reports_router
from app.routers.kabaria_bucket import router as bucket_router
from app.routers.community import router as community_router
from app.routers.eco_knowledge import router as eco_knowledge_router
from app.routers.community_insights import router as insights_router


import uvicorn 
import io

app = FastAPI(
    title="EcoVision API",
    description="Backend API for EcoVision",
    version="1.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://127.0.0.1:5500",
        "http://localhost:5500",
        "http://127.0.0.1:8000",
        "https://ecovision-ej7.pages.dev/"
        
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# including routers
app.include_router(profile_router)
app.include_router(reports_router)
app.include_router(bucket_router)
app.include_router(community_router)
app.include_router(eco_knowledge_router)
app.include_router(insights_router)

@app.get("/")
def home():
    return {
        "message": "Welcome to EcoVision API!",
        "status": "running"
    }




    
        
    
    
    

