# Deploying Aurevia BrokerOS live (v0.18.0)

This guide puts the app on the internet with:

| Part | Where | Why there |
|---|---|---|
| Frontend (React) | **Vercel** | Free, fast, HTTPS, deploys from GitHub. |
| Backend (FastAPI) | **Render** (Docker) | Needs OCR programs, 50 MB uploads and long analysis runs — Vercel functions cannot do that. |
| Database (PostgreSQL) | **Neon** | Free managed Postgres. |
| AI | **A hosted AI API** (Gemini, OpenAI or Claude) | No GPU needed. |
| Vector store (optional) | **Chroma Cloud** | Only for carrier matching and the Ask chat. Everything else works without it. |

The browser only ever talks to the Vercel address. Vercel forwards every
`/api/...` request to Render, so the sign-in cookie stays on one site.

> **Read before going live**
> - With a hosted AI API, **document text is sent to that AI company**. Use
>   **synthetic data only** until your organisation has client consent and a
>   data-processing agreement with the provider.
> - This is a **demo / pilot**, not production: no multi-factor sign-in, and
>   tenant isolation is in the application (no PostgreSQL row-level security).
>   See `PHASE_2A_STATUS.md`.
> - Never put keys or passwords in Git. They go only into the Render / Vercel
>   settings screens.

Anyone with access to the GitHub repository can follow these steps.
Time: the clicking itself is short; the first Render build takes several
minutes because it installs OCR packages.

---

## 0. What you need

- The repository on GitHub (this repo).
- Accounts (all can sign in with GitHub): **vercel.com**, **render.com**, **neon.tech**.
- An **AI API key** from one provider (see step 2).
- Docker Desktop on your own computer (only to create the first Owner in step 5).

---

## 1. Database — Neon

1. neon.tech → **New project** → name `aurevia` → region close to your users
   (e.g. *AWS Asia Pacific (Singapore)*) → Create.
2. On the project dashboard click **Connect** → copy the connection string.
   It looks like
   `postgresql://USER:PASSWORD@ep-xxxx.ap-southeast-1.aws.neon.tech/neondb?sslmode=require`
3. Keep it for step 3 (`DATABASE_URL`). The tables are created automatically
   the first time the backend starts.

## 2. AI API key — pick ONE provider

The backend talks to any **OpenAI-compatible** API. Fill these four values:

| Provider | `AI_BASE_URL` | `AI_MODEL` (example) | `AI_EMBED_MODEL` (example) | Notes |
|---|---|---|---|---|
| **Google Gemini** | `https://generativelanguage.googleapis.com/v1beta/openai` | `gemini-2.5-flash` | `gemini-embedding-001` | Free tier (rate-limited). Key: aistudio.google.com → *Get API key*. |
| **OpenAI** | `https://api.openai.com/v1` | `gpt-4o-mini` | `text-embedding-3-small` | Paid, one key for both. Key: platform.openai.com. |
| **Anthropic Claude** | `https://api.anthropic.com/v1` | a current Claude model name | — | Chat only. For embeddings also set `AI_EMBED_BASE_URL` + `AI_EMBED_API_KEY` (+ `AI_EMBED_MODEL`) to OpenAI or Gemini. Key: console.anthropic.com. |

Model names change over time — check the provider's model list and use a
current one. `AI_API_KEY` is the key itself (secret).

The app retries automatically when a free tier says "too many requests"
(HTTP 429), so a long analysis on a free key is slower, not broken.

## 3. Backend — Render

1. render.com → **New** → **Blueprint** → connect GitHub → pick this repository.
   Render reads `render.yaml` and proposes one service, **aurevia-backend**.
2. Render asks for the secret values. Enter:

   | Key | Value |
   |---|---|
   | `DATABASE_URL` | the Neon string from step 1 |
   | `CORS_ORIGINS` | your Vercel address — you get it in step 4; put `https://placeholder.vercel.app` now and change it later |
   | `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL`, `AI_EMBED_MODEL` | from step 2 |

   Already set by `render.yaml` (leave as they are): `AUREVIA_ENV=production`,
   `AUTH_COOKIE_SECURE=true`, `AUTH_COOKIE_SAMESITE=lax`,
   `AUTH_CLIENT_IP_HEADER=x-forwarded-for`, `AI_PROVIDER=openai`, `CHROMA_HOST=` (empty).
3. **Apply**. Wait for the build to finish and the status to be **Live**.
4. Note the backend address, e.g. `https://aurevia-backend.onrender.com`.
   Open `https://aurevia-backend.onrender.com/health` in a browser — you should
   see a JSON health report (`/docs` is hidden in production, that is expected).

Plan: `render.yaml` uses **starter** (always on). The **free** plan also works
for a demo but sleeps after inactivity (first request then takes about a
minute) and has little memory for OCR of scanned documents.

If your service got a different name/address than `aurevia-backend.onrender.com`,
remember it for step 4.

## 4. Frontend — Vercel

1. If your backend address is **not** `https://aurevia-backend.onrender.com`,
   edit `frontend/vercel.json` in GitHub: change the `destination` of the
   `/api/:path*` rule to your Render address (keep `/:path*` at the end) and
   commit.
2. vercel.com → **Add New… → Project** → import this repository.
3. **Root Directory**: `frontend`. Framework: **Vite** (auto-detected).
4. **Environment Variables** → add `VITE_API_URL` = `/api`
   (for Production, Preview and Development).
5. **Deploy**. Note the address, e.g. `https://aurevia.vercel.app`.
6. Back in **Render → aurevia-backend → Environment**: set
   `CORS_ORIGINS` to that exact address (no trailing slash) → **Save changes**
   (Render redeploys).

## 5. Create the first Owner (once)

Sign-in accounts are created with the existing management command, pointed
at the Neon database. On your computer (PowerShell, inside the project folder
that has `docker-compose.yml`):

```
cd C:\path\to\insurance-intel
docker-compose build backend
docker-compose run --rm --no-deps -e DATABASE_URL="PASTE-NEON-CONNECTION-STRING" backend python3 manage_users.py create-owner --org "Aurevia Demo" --email owner@yourfirm.in --name "Your Name"
```

It asks for the password twice (at least 10 characters). Nothing is printed
back. Then open your Vercel address and sign in. Invite everyone else from
**Team & security** (the invitation code is shown once; give it to the person).

## 6. Check it

1. Open the Vercel address → sign in → **Clients** → create a client.
2. Upload a **synthetic** document in the client's *Documents & intelligence* panel.
3. Run analysis, open **Client intelligence**, **Review queue**,
   **Renewal & submission**.
4. Optional full HTTP check from your computer (creates its own throwaway
   organisation; synthetic data only):

   ```
   cd C:\path\to\insurance-intel\backend
   python phase2a_live_check.py https://aurevia.vercel.app/api
   ```

   (needs Python with `httpx` installed: `pip install httpx`). The checks that
   need direct database access are skipped from your computer.

## 7. Optional — carrier matching and Ask chat (Chroma Cloud)

Without Chroma these two features show "unavailable"; everything else works.
To enable: trychroma.com → create a database → copy the API key, tenant and
database name → in Render set `CHROMA_API_KEY`, `CHROMA_TENANT`,
`CHROMA_DATABASE` → Save. Then in the app use **Rebuild index** on the
Carriers page.

## 8. Updating later

Push to GitHub `main`. Vercel and Render redeploy automatically. The database
upgrades itself on startup (migrations are idempotent; nothing is deleted).

## Environment variables (backend, Render)

| Variable | Required | Meaning |
|---|---|---|
| `DATABASE_URL` | yes | Neon connection string (**secret**) |
| `CORS_ORIGINS` | yes | Vercel address(es), comma-separated |
| `AUREVIA_ENV` | yes | `production` (hides `/docs`) |
| `AUTH_COOKIE_SECURE` | yes | `true` (HTTPS) |
| `AUTH_COOKIE_SAMESITE` | yes | `lax` with the Vercel `/api` rewrite; `none` only if the frontend calls the backend address directly |
| `AUTH_CLIENT_IP_HEADER` | yes on Render | `x-forwarded-for` — the real visitor address for the sign-in rate limit |
| `AI_PROVIDER` | yes | `openai` (any OpenAI-compatible API); `ollama` = local model |
| `AI_BASE_URL` | yes | provider address (table in step 2) |
| `AI_API_KEY` | yes | provider key (**secret**) |
| `AI_MODEL` | yes | chat model |
| `AI_EMBED_MODEL` | for matching/chat | embedding model |
| `AI_EMBED_BASE_URL`, `AI_EMBED_API_KEY` | only with Claude | separate embeddings provider |
| `AI_TIMEOUT`, `AI_MAX_RETRIES` | no | defaults 300 s and 6 |
| `CHROMA_HOST` | no | empty on Render unless you run Chroma yourself |
| `CHROMA_API_KEY`, `CHROMA_TENANT`, `CHROMA_DATABASE` | no | Chroma Cloud (**key is secret**) |
| `AUTH_SESSION_HOURS`, `AUTH_IDLE_MINUTES`, `AUTH_MAX_FAILS_PER_EMAIL`, `AUTH_MAX_FAILS_PER_IP`, `AUTH_LOGIN_WINDOW_MINUTES`, `AUTH_INVITE_HOURS`, `AUTH_RESET_MINUTES` | no | sign-in tuning; defaults 12 h, 120 min, 5, 30, 15 min, 72 h, 60 min |

Frontend (Vercel): `VITE_API_URL=/api`.

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| Sign-in works but every next click says "sign in again" | The browser is not sending the cookie: make sure you open the **Vercel** address (not the Render one) and `VITE_API_URL=/api`. |
| "The AI model is not available" | `AI_API_KEY` or `AI_MODEL` missing in Render. |
| "AI API refused the request (HTTP 401/404)" | Wrong key, wrong `AI_BASE_URL`, or a model name the provider does not have. |
| Analysis is slow, logs show HTTP 429 retries | Free-tier rate limit — wait, or use a paid key. |
| Large uploads or long analysis fail through Vercel | Vercel's proxy has request-size and time limits. Upload smaller files, or (advanced) set `VITE_API_URL` to the Render address, `AUTH_COOKIE_SAMESITE=none`, and `CORS_ORIGINS` to the Vercel address — note some browsers (Safari) block such cross-site cookies. |
| Render build fails on memory | Use the starter plan. |
| `/health` shows Chroma unavailable | Expected without step 7. |

## Running locally (unchanged)

Nothing above changes the local setup: without `AI_PROVIDER` the backend
uses Ollama on your machine exactly as before (`docker-compose up`, see README).
