"""FastAPI app. Run:  uvicorn app.main:app --reload
Then open http://localhost:8000/docs to try every endpoint in the browser.
"""
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .api import ask, invoices, misc, recon, tally
from .config import get_settings
from .db import init_db


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    yield


app = FastAPI(title="Bahi: Invoice AI", version="3.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[get_settings().frontend_origin, "http://127.0.0.1:3000"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(invoices.router)
app.include_router(misc.router)
app.include_router(recon.router)
app.include_router(tally.router)
app.include_router(ask.router)
