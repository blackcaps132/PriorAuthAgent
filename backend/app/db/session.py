import os
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

# Resolve the database next to the backend package so the location does not
# depend on the directory uvicorn/pytest happens to be started from.
BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DEFAULT_DB_PATH = os.path.join(BACKEND_DIR, "app.db")

SQLALCHEMY_DATABASE_URL = os.getenv(
    "DATABASE_URL", "sqlite:///" + DEFAULT_DB_PATH.replace(os.sep, "/")
)

engine = create_engine(
    SQLALCHEMY_DATABASE_URL, connect_args={"check_same_thread": False}
)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
