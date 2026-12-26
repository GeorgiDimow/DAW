# DAW backend

FastAPI service for user accounts and their projects.

| Method | Path | Purpose |
|---|---|---|
| POST | `/auth/register` | JSON `{email, password}` (password 8-128 characters) |
| POST | `/auth/login` | Form fields `username` (the email) and `password`; returns a JWT |
| GET | `/auth/me` | Current user; needs `Authorization: Bearer <token>` |
| GET, POST | `/api/projects` | List the user's projects, or create one |
| GET, PUT, DELETE | `/api/projects/{id}` | Open, save or delete a project |
| GET | `/healthz` | Liveness probe |
| GET | `/readyz` | Readiness probe (checks the database) |

Everything under `/api` needs the same `Authorization` header as `/auth/me`. The format, limits and
status codes of projects are in [projects.md](../docs/features/projects.md#the-api).

Interactive docs are at `/docs` while the server runs.

## Configuration

| Variable | Required | Notes |
|---|---|---|
| `DATABASE_URL` | yes | e.g. `postgresql+psycopg://daw:daw@localhost:5432/daw` |
| `JWT_SECRET` | yes | at least 32 characters; `openssl rand -hex 32` |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | no | default 30 |

## Run

Needs [uv](https://docs.astral.sh/uv/). Run these from `backend/`.

```sh
uv sync
uv run pytest          # SQLite by default
uv run ruff check .

export DATABASE_URL=sqlite:///./dev.db JWT_SECRET=$(openssl rand -hex 32)
uv run alembic upgrade head
uv run uvicorn app.main:app --reload
```

To test against Postgres, set `TEST_DATABASE_URL`. The tests **drop the tables** when they
finish, so use a database that holds nothing you care about.
