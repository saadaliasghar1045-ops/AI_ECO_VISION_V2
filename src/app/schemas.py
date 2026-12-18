from typing import Annotated
from pydantic import BaseModel, Field
from fastapi import  File, Form, UploadFile

class free_AI_request(BaseModel):
    personal_info : str | None
    message : str
