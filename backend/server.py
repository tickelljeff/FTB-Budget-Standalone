# The app is fully standalone: all data lives in an on-device SQLite database.
# This server only exists for the platform health check and stores nothing.
from fastapi import FastAPI

app = FastAPI()


@app.get("/health", include_in_schema=False)
@app.head("/health", include_in_schema=False)
async def health():
    return {"status": "ok"}


@app.get("/api/health", include_in_schema=False)
async def api_health():
    return {"status": "ok"}
