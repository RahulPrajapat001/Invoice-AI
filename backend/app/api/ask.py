"""Ask your books: plain-English questions about the invoice data."""
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..db import get_db
from ..services import ask as ask_service
from ..services.llm import LLMUnavailable

router = APIRouter(prefix="/api/ask", tags=["ask"])


class Question(BaseModel):
    question: str


@router.post("")
def ask(body: Question, db: Session = Depends(get_db)):
    try:
        return ask_service.ask(db, body.question)
    except ask_service.AskError as e:
        raise HTTPException(400, str(e)) from e
    except LLMUnavailable as e:
        raise HTTPException(400, str(e)) from e


@router.get("/examples")
def examples(db: Session = Depends(get_db)):
    return {"examples": ask_service.examples(db)}
