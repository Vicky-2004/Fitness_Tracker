# FitTrack FastAPI Backend (`server/`)

Python FastAPI backend replacing Strapi 5 for the FitTrack application.

## Setup & Run Locally

```powershell
# From project root (Fitness_Tracker/)
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r server\requirements-dev.txt

cd server
copy .env.example .env  # edit JWT_SECRET_KEY and GEMINI_API_KEY
..\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
```

## Run Tests

```powershell
cd server
..\.venv\Scripts\python.exe -m pytest -v
```
