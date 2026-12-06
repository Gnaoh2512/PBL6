# Deploy FE on Vercel and Spring Boot on Railway

The repository contains a React/Vite frontend in `FE/` and a Spring Boot/MySQL backend in `BE/`. The steps below configure those two services. The AI service is separate and remains disabled in Spring until it is deployed and configured independently.

## 1. Railway MySQL

Create a Railway project, add a MySQL service, then create a Spring backend service from this repository. Set the backend service's Root Directory to `/BE`. Use:

- Build command: `bash mvnw -DskipTests package` (the checked-in wrapper is not marked executable)
- Start command: `java -jar target/pbl6-0.0.1-SNAPSHOT.jar`
- Public networking: generate an HTTPS domain for the backend.

Railway injects `PORT`; Spring now binds to it automatically. In the backend service Variables, add:

| Variable | Value |
| --- | --- |
| `JWT_SECRET` | A private random 64-character hex string (generate with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`) |
| `DB_HOST` | `${{MySQL.MYSQLHOST}}` |
| `DB_PORT` | `${{MySQL.MYSQLPORT}}` |
| `DB_NAME` | `${{MySQL.MYSQLDATABASE}}` |
| `DB_USERNAME` | `${{MySQL.MYSQLUSER}}` |
| `DB_PASSWORD` | `${{MySQL.MYSQLPASSWORD}}` |
| `DB_USE_SSL` | `false` for the Railway private-network connection; change only if the selected database endpoint requires TLS |
| `JPA_SHOW_SQL` | `false` |
| `JPA_FORMAT_SQL` | `false` |
| `JPA_DDL_AUTO` | `update` for the current schema setup |
| `CORS_ALLOWED_ORIGINS` | `https://your-vercel-project.vercel.app` (comma-separate additional exact custom domains) |
| `ASSISTANT_ORIGINS` | Same exact Vercel origins; used by assistant endpoints if enabled |
| `BANK_ID` | Your receiving bank's VietQR bank ID |
| `BANK_ACCOUNT_NO` | Receiving bank account number |
| `BANK_ACCOUNT_NAME` | Receiving account holder name |
| `SEPAY_API_KEY` | SePay webhook credential; set if accepting SePay callbacks |
| `AI_ASSISTANT_ENABLED` | `false` unless the separate AI service is deployed and configured |

`PORT` is supplied by Railway; do not hard-code it. Add the database variables as Railway reference variables (change `MySQL` to the exact name of your database service). Keep the database on Railway's private network; do not create public TCP access for the application connection.

## 2. Vercel frontend

Import the repository into Vercel and set **Root Directory** to `FE`. The checked-in `FE/vercel.json` selects `npm run build`, serves `dist`, and rewrites SPA routes to `index.html`.

Set these Vercel project environment variables for Production (and Preview if preview builds should call a backend):

| Variable | Value |
| --- | --- |
| `VITE_API_BASE_URL` | `https://your-backend.up.railway.app` (no trailing slash) |
| `VITE_ASSISTANT_ENABLED` | `false` until the assistant backend and AI service are configured |

`VITE_*` values are embedded in the public browser bundle. Put only the API URL and public feature flags there; never put JWT signing keys, database credentials, bank secrets, or SePay credentials in Vercel frontend variables.

After the first deploy, copy the exact Vercel production origin (scheme and hostname, no path) into `CORS_ALLOWED_ORIGINS` on Railway, then redeploy the backend. If a custom domain is connected, include that origin too. The browser calls the backend directly, so the backend domain must use HTTPS and allow the Vercel origin.

## 3. Local environment files

- Copy `FE/.env.example` to `FE/.env.local` and set the local or deployed API URL when needed.
- Copy `BE/.env.example` to `BE/.env`; replace the JWT placeholder and local database values. Never commit either file.
- Deployment secrets belong in Vercel/Railway project settings, not in committed `.env` files.

The frontend Vite proxy remains available for local development when `VITE_API_BASE_URL` is empty. Local builds continue writing static assets into the backend resources directory; Vercel builds write to `FE/dist`.

## 4. Optional AI service (Railway)

The Spring assistant is disabled by default. To deploy the AI assistant alongside BE and FE, create a **second Railway service** from this same repository with **Root Directory** set to `/ai-service`.

Railway automatically detects `ai-service/Dockerfile`, which:
- installs runtime dependencies from `ai-service/requirements.txt`,
- builds and verifies the immutable production BM25 snapshot and grounding catalog (`azure-bay-production-2026-12-02-v1`, 14 approved sources / 59 chunks / 49 facts) during image build,
- starts FastAPI via `docker-entrypoint.py` on `0.0.0.0:$PORT` (using the build-time BM25 release unless `AI_INDEX_PATH`/`AI_GROUNDING` are explicitly overridden).

### 4.1 Railway AI Service variables

Generate a strong random shared token (never reuse a customer JWT or DB password):
`node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`

Set these variables on the **AI service** in Railway and enable **Public Networking** (HTTPS domain) with healthcheck path `/health` (or `/ready` once `GEMINI_API_KEY` and `AI_SERVICE_AUTH_TOKEN` are set):

| Variable | Value |
| --- | --- |
| `AI_CORPUS_MODE` | `production` |
| `AI_RETRIEVAL_MODE` | `bm25` (recommended on Railway; zero Qdrant dependency) |
| `AI_SERVICE_AUTH_TOKEN` | `<random-shared-token>` (must exactly match BE `AI_SERVICE_AUTH_TOKEN`) |
| `GEMINI_API_KEY` | Your Gemini API key |
| `GEMINI_MODEL` | `gemini-3.6-flash` (or another verified Gemini Flash model) |
| `GEMINI_THINKING_LEVEL` | `MINIMAL` |
| `GEMINI_TRANSIENT_RETRIES` | `1` |
| `GEMINI_RETRY_BACKOFF_MS` | `400` |
| `AI_DEPENDENCY_LATCH_COOLDOWN_S` | `5.0` |

Verify the deployed AI service returns HTTP `200` and `"status": "ready"` on `GET https://<your-ai-service>.up.railway.app/ready`.

### 4.2 Enable AI in Railway Backend and Vercel Frontend

On the **Railway Spring Backend** service, set:

| Variable | Value |
| --- | --- |
| `AI_ASSISTANT_ENABLED` | `true` |
| `AI_BUSINESS_TOOLS_ENABLED` | `true` |
| `AI_BOOKING_TOOLS_ENABLED` | `true` |
| `AI_CORPUS_MODE` | `production` |
| `AI_SERVICE_URL` | `https://<your-ai-service>.up.railway.app` (must be `https://`; Spring rejects plain `http://` outside profile `local`) |
| `AI_SERVICE_AUTH_TOKEN` | `<same-random-shared-token-as-AI-service>` |
| `ASSISTANT_ORIGINS` | `https://your-vercel-project.vercel.app` (exact Vercel origin(s), comma-separated) |

On **Vercel Frontend**, set:

| Variable | Value |
| --- | --- |
| `VITE_ASSISTANT_ENABLED` | `true` |

> Note: In non-local HTTPS deployments, Spring sets the `assistant_session` cookie with `HttpOnly; Secure; SameSite=None` and enforces exact `Origin` allowlisting against `ASSISTANT_ORIGINS`, while FE sends `credentials: 'include'` so multi-turn conversations work reliably across `*.vercel.app` and `*.up.railway.app`.
