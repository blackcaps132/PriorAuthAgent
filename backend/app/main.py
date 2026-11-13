import os
import sys

# Prevent tqdm progress bars from crashing on Windows background tasks (OSError [Errno 22] Invalid argument)
os.environ["TQDM_DISABLE"] = "1"
os.environ["HF_HUB_DISABLE_PROGRESS_BARS"] = "1"

for stream in (sys.stdout, sys.stderr):
    if stream is not None:
        try:
            orig_flush = stream.flush
            def _make_safe_flush(fl):
                def safe_flush():
                    try:
                        fl()
                    except OSError:
                        pass
                return safe_flush
            stream.flush = _make_safe_flush(orig_flush)

            orig_write = stream.write
            def _make_safe_write(wr):
                def safe_write(s):
                    try:
                        return wr(s)
                    except OSError:
                        return len(s)
                return safe_write
            stream.write = _make_safe_write(orig_write)
        except Exception:
            pass

try:
    import tqdm.std
    orig_sp = tqdm.std.tqdm.status_printer
    def safe_status_printer(fp):
        try:
            return orig_sp(fp)
        except (OSError, Exception):
            def dummy_sp(s):
                pass
            return dummy_sp
    tqdm.std.tqdm.status_printer = staticmethod(safe_status_printer)
except Exception:
    pass

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager
import logging

from app.core.config import settings
from app.core.logging import setup_logging
from app.core.middleware import RequestIDMiddleware
from app.core.exceptions import AppException, app_exception_handler, unhandled_exception_handler
from app.api.v1.api import api_router
from app.schemas.base import StandardResponse

# Initialize logging
setup_logging()
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Ensure the database schema is ready before serving."""
    from app.db.init_db import init_db
    from app.db.migrations import run_migrations
    from app.db.session import engine

    init_db()
    run_migrations(engine)

    # Start background IMAP listener to capture insurer email replies automatically
    try:
        from app.services.email_listener import start_email_listener, stop_email_listener
        start_email_listener()
    except Exception as e:
        logger.warning(f"Could not start background email listener: {e}")

    yield

    try:
        from app.services.email_listener import stop_email_listener
        stop_email_listener()
    except Exception:
        pass

# Policy KB indexing is now fully handled by the seed.py script.
# This avoids Windows deadlocks caused by initializing ChromaDB at import time or within FastAPI lifespans.


app = FastAPI(
    title=settings.PROJECT_NAME,
    openapi_url=f"{settings.API_V1_STR}/openapi.json",
    lifespan=lifespan
)

# Exception Handlers
app.add_exception_handler(AppException, app_exception_handler)
app.add_exception_handler(Exception, unhandled_exception_handler)

# Middlewares
app.add_middleware(RequestIDMiddleware)

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:5174",
        "http://127.0.0.1:5174",
        "http://localhost:5175",
        "http://127.0.0.1:5175",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Request-ID"]
)

# API V1 routing
app.include_router(api_router, prefix=settings.API_V1_STR)

# Global health check (root-level)
@app.get("/health", tags=["health"], response_model=StandardResponse[dict])
def health_check(request: Request):
    request_id = getattr(request.state, "request_id", None)
    return StandardResponse(
        success=True,
        message="Backend is running successfully",
        data={"environment": "development"},
        request_id=request_id
    )
