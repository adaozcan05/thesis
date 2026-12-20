# Convenience shim. The real app is app/main.py (uvicorn app.main:app --reload)
from app.main import app  # noqa: F401
