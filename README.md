# FitTrack — Daily Fitness & Nutrition Tracker

FitTrack is a full-stack fitness and nutrition tracking application with a **React + TypeScript + Vite** frontend (`client/`) and a **Python FastAPI + SQLAlchemy** backend (`server/`), including **Gemini 2.5 Flash Food Snap** image calorie estimation.

## Project Structure

```text
Fitness_Tracker/
├── client/          # React 19 + TypeScript + Tailwind CSS v4 + Recharts (Vercel)
├── server/          # Python FastAPI + SQLAlchemy + PyJWT + Gemini 2.5 Flash (Render)
└── render.yaml      # Render Free Blueprint configuration
```

## Local Development Setup

### 1. Backend (`server/`)

Create/activate the Python virtual environment at the project root and install dependencies:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r server\requirements-dev.txt
```

Copy `server\.env.example` to `server\.env` (if not already present) and set:
- `JWT_SECRET_KEY`: a strong random string
- `GEMINI_API_KEY`: your Google AI Studio Gemini API key
- `DATABASE_URL`: defaults to `sqlite:///./fitness_tracker.db` locally, or paste your Neon PostgreSQL connection string

Start the FastAPI server:

```powershell
cd server
..\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
```

Interactive API docs are available at `http://localhost:8000/docs`.

### 2. Frontend (`client/`)

Copy `client\.env.example` to `client\.env` (`VITE_API_URL=http://localhost:8000`), install packages if needed, and start Vite:

```powershell
cd client
npm install
npm run dev
```

Open `http://localhost:5173`.

## Running Tests

### Backend Tests (`pytest`)

```powershell
cd server
..\.venv\Scripts\python.exe -m pytest -v
```

### Frontend Build & Lint

```powershell
cd client
npm run build
npm run lint
```

## Main API Endpoints

- `GET /health` — API and database connectivity check
- `POST /api/auth/register` — Register user and receive JWT
- `POST /api/auth/login` — Login with email/username and receive JWT
- `GET /api/users/me` — Fetch current user profile
- `PUT /api/users/me` and `PUT /api/users/{user_id}` — Update onboarding/profile goals
- `GET /api/food-logs`, `POST /api/food-logs`, `GET/PUT/DELETE /api/food-logs/{id}` — Food log CRUD
- `GET /api/activity-logs`, `POST /api/activity-logs`, `GET/PUT/DELETE /api/activity-logs/{id}` — Activity log CRUD
- `POST /api/image-analysis` — Authenticated Gemini 2.5 Flash Food Snap analysis (`image` multipart upload)

## ₹0/Month Deployment Guide (Neon Free + Render Free + Vercel)

1. **Database — Neon Free PostgreSQL**:
   - Create a free project on Neon (no card required) and copy the PostgreSQL connection string (`postgresql://...?sslmode=require`).
   - `server/app/database.py` automatically normalizes `postgres://` / `postgresql://` to `postgresql+psycopg://` and enables `pool_pre_ping=True` and `pool_recycle=300` to recover smoothly from Neon auto-suspend.

2. **Backend — Render Free Web Service**:
   - Connect your GitHub repository to Render using `render.yaml` (or create a Web Service with Root Directory `server`, Build Command `pip install -r requirements.txt`, Start Command `uvicorn app.main:app --host 0.0.0.0 --port $PORT`, Health Check Path `/health`).
   - Set environment variables: `DATABASE_URL` (from Neon), `GEMINI_API_KEY`, and `CORS_ORIGINS` (your Vercel URL, e.g. `https://your-app.vercel.app`). `JWT_SECRET_KEY` is generated automatically by `render.yaml`.
   - Note: Render Free web services spin down after inactivity, so the first request after idle may take ~30–50 seconds.

3. **Frontend — Vercel Free**:
   - Import the repository in Vercel with Root Directory `client`.
   - Add environment variable `VITE_API_URL` pointing to your deployed Render service URL (no trailing slash).
   - `client/vercel.json` handles React Router SPA rewrites.
