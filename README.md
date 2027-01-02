# NexaMart

NexaMart is an e-commerce application with a customer storefront, customer
accounts, guest and authenticated checkout, order and return management, an
admin backoffice, and a vendor marketplace domain.

The repository contains two independent applications:

- `backend/` — Node.js (native ES modules), Express 5, MongoDB with Mongoose 9,
  JWT cookie auth, CSRF protection, Zod validation, Cloudinary uploads and SMTP
  email.
- `frontend/` — React 19, Vite 8, React Router 7, Zustand 5, Tailwind CSS 4 and
  Axios.

There is no root `package.json`; run commands from `backend/` or `frontend/`.
See `AGENTS.md` for coding and API conventions and `docs/` for the PRD, SRS and
pre-launch gap report.

## Prerequisites

- Node.js 24 (CI uses Node 24; Node 22+ should also work)
- MongoDB **replica set** (required for transactions). Production must use a
  managed replica set (for example MongoDB Atlas) or a self-hosted replica set;
  a standalone `mongod` will fail order, refund and vendor ledger flows.
- Docker with Compose v2 (optional, for local containers)
- Cloudinary account (product images; required in production)
- SMTP provider for transactional email (required in production)

## Local setup

### 1. Backend

```bash
cd backend
cp .env.example .env
```

Fill in `MONGODB_URI`, `JWT_SECRET`, `CSRF_SECRET` and the other values you
need. `JWT_SECRET` and `CSRF_SECRET` must each be at least 64 bytes and must be
different. For example, generate them with:

```bash
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

Run the API:

```bash
npm install
npm run dev        # nodemon, http://localhost:5000
# or
npm start
```

### 2. MongoDB replica set for local development

Use the Docker Compose stack below, or start MongoDB yourself with
`--replSet rs0` and initiate the replica set once (`rs.initiate()`). Point
`MONGODB_URI` at the replica set, for example:

```text
mongodb://127.0.0.1:27017/nexamart?replicaSet=rs0
```

### 3. Frontend

```bash
cd frontend
cp .env.example .env
npm install
npm run dev        # http://localhost:5173
```

`frontend/.env` is git-ignored. `VITE_API_URL` is the full backend API base URL
including `/api/v1` (default `http://localhost:5000/api/v1`). Never put secrets
in `VITE_*` variables; they are embedded in the browser bundle.

### 4. Docker Compose (local only)

The root `docker-compose.yml` starts a single-node MongoDB replica set, the
backend and the frontend behind nginx:

```bash
docker compose up --build
```

- Storefront: `http://localhost:5173`
- API: `http://localhost:5000/api/v1`
- Readiness: `http://localhost:5000/api/v1/health/ready`

The compose file uses development-only defaults and is **not** a production
deployment. Production must use a real replica set, strong secrets and HTTPS.

## Environment variables

### Backend

| Variable | Required | Default | Notes |
| --- | --- | --- | --- |
| `NODE_ENV` | No | `development` | `production` enables HTTPS/CORS cookie rules and stricter startup validation. |
| `PORT` | No | `5000` | HTTP port (1–65535). |
| `LOG_LEVEL` | No | `info` | `debug`, `info`, `warn` or `error`. |
| `CLIENT_URL` | Yes | — | Storefront URL used for CORS and email links. Must be HTTPS and a public domain in production. |
| `JWT_SECRET` | Yes | — | At least 64 bytes; must differ from `CSRF_SECRET`. |
| `JWT_EXPIRES_IN` | No | `7d` | Login token lifetime. |
| `CSRF_SECRET` | Yes | — | At least 64 bytes; must differ from `JWT_SECRET`. |
| `MONGODB_URI` | Yes | — | `mongodb://` or `mongodb+srv://`; must be a replica set for transactions. |
| `ADMIN_EMAIL` | No | — | Account promoted by `npm run admin:promote`. |
| `CLOUDINARY_CLOUD_NAME` | Production | — | Required in production for image uploads. |
| `CLOUDINARY_API_KEY` | Production | — | Required in production for image uploads. |
| `CLOUDINARY_API_SECRET` | Production | — | Required in production for image uploads. |
| `SMTP_HOST` | Production | `smtp.gmail.com` | SMTP server hostname. |
| `SMTP_PORT` | No | `587` | SMTP port (1–65535). |
| `SMTP_SECURE` | No | `false` | Boolean (`true/false`, `1/0`, `yes/no`, `on/off`). |
| `SMTP_REQUIRE_TLS` | No | `true` | Boolean. |
| `SMTP_USER` | Production | — | SMTP username / mailbox. |
| `SMTP_APP_PASSWORD` | Production | — | SMTP password or app password. |
| `SMTP_FROM_NAME` | No | `NexaMart` | Display name on outgoing mail. |
| `SMTP_FROM_EMAIL` | No | falls back to `SMTP_USER` | Verified sender on a custom domain. |
| `SMTP_REPLY_TO` | No | — | Optional reply-to address. |
| `FEATURE_VENDOR_PUBLIC_VISIBILITY` | No | `false` | When `true`, public catalog reads require an approved product from an approved vendor. |
| `FEATURE_VENDOR_DEFAULT_ASSIGNMENT` | No | `true` | Assign admin-created products to the legacy vendor. |
| `FEATURE_VENDOR_SELF_SERVICE` | No | `false` | Enables the `/api/v1/vendor/*` self-service API. |
| `PLATFORM_DEFAULT_COMMISSION_RATE` | No | `0.10` | Default commission fraction (0–1) when neither vendor nor category overrides it. Precedence: vendor rate, then category rate, then this default. |
| `VENDOR_RETURN_WINDOW_DAYS` | No | `7` | Days after delivery before vendor earnings become payable (0–365). |
| `PAYOUT_ENCRYPTION_KEY` | Production | — | 32-byte key (64 hex characters or base64) used to encrypt vendor payout account numbers at rest. Required in production; generate with `openssl rand -hex 32`. |
| `VENDOR_NOTIFICATIONS_ENABLED` | No | `true` | Set `false` to disable vendor notification emails. |
| `CUSTOMER_NOTIFICATIONS_ENABLED` | No | `true` | Set `false` to disable customer order and return lifecycle emails. |
| `LEGACY_VENDOR_ID` | Migration | — | ObjectId of the approved zero-commission legacy vendor. |
| `LEGACY_VENDOR_MIGRATION_MAINTENANCE_MODE` | Migration | `false` | Must be `true` while running migration scripts; keep `false` otherwise. |
| `MIGRATION_BATCH_SIZE` | No | `250` | Legacy vendor product backfill batch size (1–1000). |
| `ORDER_ITEM_MIGRATION_BATCH_SIZE` | No | `100` | Legacy order-item backfill batch size (1–1000). |
| `LEDGER_RECONCILE_BATCH_SIZE` | No | `200` | Ledger reconciliation batch size (1–1000). |
| `INTEGRATION_TEST_MONGODB_URI` | Integration tests | — | Dedicated replica-set database named `nexamart_integration_test`. |

Startup validation lives in `backend/src/config/env.js`. Optional integrations
are validated in every environment; in production SMTP and Cloudinary
credentials are required and startup fails fast when they are missing.

### Frontend

| Variable | Required | Default | Notes |
| --- | --- | --- | --- |
| `VITE_API_URL` | No | `http://localhost:5000/api/v1` | Backend API base URL including `/api/v1`. Public (bundled into browser code). |

## Feature flags

| Flag | Default | Effect |
| --- | --- | --- |
| `FEATURE_VENDOR_PUBLIC_VISIBILITY` | `false` | Restrict public catalog reads to approved products from approved vendors. |
| `FEATURE_VENDOR_DEFAULT_ASSIGNMENT` | `true` | Assign admin-created products to the legacy vendor. |
| `FEATURE_VENDOR_SELF_SERVICE` | `false` | Mount the `/api/v1/vendor/*` self-service routes. |

## Vendor payout accounts

Approved vendors can save or update their payout account from the vendor
payouts page (`PUT /api/v1/vendor/payout-account`). The account number is
encrypted at rest with AES-256-GCM using `PAYOUT_ENCRYPTION_KEY`; API responses
only expose the last 4 digits. Updating the account resets verification to
`unverified`.

Admins can read the masked account (`GET /api/v1/admin/vendors/:id/payout-account`).
Only Super-Admins can verify/unverify it
(`PATCH /api/v1/admin/vendors/:id/payout-account/verification`) or reveal the
full number (`POST /api/v1/admin/vendors/:id/payout-account/reveal`), and every
change/reveal is written to the audit log. Payout recording is rejected with
HTTP 409 until the account is verified.

If `PAYOUT_ENCRYPTION_KEY` is rotated, existing encrypted account numbers must
be re-encrypted with the new key before switching production over.

## Tests

Run commands from `backend/`:

```bash
npm run lint              # syntax check every backend JavaScript file
npm run test:unit         # unit tests, no database required
npm run test:integration  # requires INTEGRATION_TEST_MONGODB_URI
npm test                  # full suite (unit + integration)
```

Integration tests are **not skipped** when configuration is missing: they
assert that `INTEGRATION_TEST_MONGODB_URI` is present, points to the dedicated
`nexamart_integration_test` database, and can reach a writable replica-set
primary. Point it at a replica set, for example:

```text
mongodb+srv://<user>:<password>@<cluster>/nexamart_integration_test?retryWrites=true&w=majority
```

Frontend:

```bash
npm run lint      # eslint .
npm test          # Vitest + React Testing Library (single run)
npm run test:watch
npm run build
```

CI (`.github/workflows/ci.yml`) runs on every push and pull request:

- Backend: dependency install, syntax check, unit tests and integration tests
  against a MongoDB 7 single-node replica-set container.
- Frontend: dependency install, ESLint, Vitest tests and production build.

Any failing command fails the pipeline.

## Health checks

- `GET /api/v1/health` — liveness probe. Returns `200` with
  `{ success, message, environment }` without touching the database.
- `GET /api/v1/health/ready` — readiness probe. Pings MongoDB and reports
  whether SMTP and Cloudinary are configured (booleans only, no secrets).
  Returns `200` when ready and `503` when MongoDB is unreachable.

Both endpoints are mounted before the API rate limiter so orchestrator probes
do not consume the shared API quota.

## Production deployment

Production deployment requires the following:

1. **MongoDB replica set.** Use a managed replica set or a self-hosted replica
   set. Transactions for checkout, cancellation, refunds and vendor ledgers
   require a replica set. Never point production at a standalone MongoDB.
2. **Environment variables.** Provide all required variables from the backend
   table (including production SMTP and Cloudinary credentials) through your
   host's secret manager. Do not ship `.env` files in images.
3. **HTTPS reverse proxy.** Terminate TLS in front of the backend and set
   `CLIENT_URL` to the HTTPS storefront origin. The backend trusts one reverse
   proxy hop in production (`trust proxy = 1`) so rate limiting and secure
   cookies work correctly.
4. **Build and run.** Build the Docker images from `backend/Dockerfile` and
   `frontend/Dockerfile`. Set the frontend build argument `VITE_API_URL` to
   either `/api/v1` (when nginx proxies `/api/` to the backend) or the public
   HTTPS API URL. The backend image runs as the non-root `node` user and its
   `HEALTHCHECK` calls the readiness endpoint.
5. **Process supervision.** Keep the container restart policy at
   `unless-stopped`/`always`, or run `node src/server.js` under a process
   manager such as systemd or PM2. The server already handles `SIGTERM`/`SIGINT`
   with graceful HTTP and MongoDB shutdown.
6. **Readiness probe.** Point the platform health check at
   `/api/v1/health/ready` and use `/api/v1/health` for liveness.

Useful production checks:

```bash
curl -fsS https://api.yourdomain.com/api/v1/health
curl -fsS https://api.yourdomain.com/api/v1/health/ready
```

## Database migrations

Legacy migration scripts are ordered, checkpointed/idempotent and log their
progress. Run them from `backend/` with `LEGACY_VENDOR_MIGRATION_MAINTENANCE_MODE=true`
while product writes are paused, and set it back to `false` afterwards.

Order of operations:

1. **Back up the database.**
2. **Backfill legacy vendor and product assignment** (dry run first):

   ```bash
   npm run legacy:backfill-vendor -- --dry-run
   npm run legacy:backfill-vendor
   ```

3. **Backfill per-vendor order items** (dry run first):

   ```bash
   npm run legacy:backfill-order-items -- --dry-run
   npm run legacy:backfill-order-items
   ```

4. **Encrypt legacy vendor payout accounts** (dry run first):

   ```bash
   npm run legacy:backfill-payout-accounts -- --dry-run
   npm run legacy:backfill-payout-accounts
   ```

   Requires a valid `PAYOUT_ENCRYPTION_KEY`. Legacy `{ bankName, accountNumber }`
   payout records are converted to the encrypted structure and reset to
   `unverified` so a Super-Admin reviews them before any payout. The script never
   prints account numbers and skips malformed records with a count.

5. **Verify the migration:**

   ```bash
   npm run legacy:verify
   ```

6. **Reconcile vendor ledger and payouts** (read-only; exits non-zero when
   drift is found):

   ```bash
   npm run ledger:reconcile
   ```

The two backfill scripts use a stored migration checkpoint and upserts, so they
can be re-run safely after an interruption. `--dry-run` validates
configuration/data and reports counts without writing to MongoDB. Migration
scripts require `LEGACY_VENDOR_ID` (an approved zero-commission vendor) and the
maintenance-mode flag.

## Runbook

- **Readiness returns 503.** Check `/api/v1/health/ready`; `checks.mongodb.status`
  is `down` when the database is unreachable. Verify the MongoDB replica set is
  healthy and has a writable primary, check network/IP allowlists and
  credentials, then confirm the backend reconnects.
- **Backend container restarts.** Inspect logs for startup validation errors
  (missing env vars, incomplete SMTP/Cloudinary config in production). The
  server exits on invalid configuration by design.
- **Emails not delivered.** Confirm SMTP variables and `SMTP_FROM_EMAIL`
  (verified domain with SPF/DKIM/DMARC). Email failures are logged and do not
  abort order or return flows.
- **Product uploads fail.** Confirm the three Cloudinary variables are set and
  the file passes image validation (JPG/PNG/WEBP/AVIF, max 5 MB, max 8 files).
- **Migration problems.** Stop writes, keep maintenance mode enabled, inspect
  the `nexamart_migrations` collection for checkpoint state, and use the dry-run
  and verification commands before re-running. Restore the pre-migration backup
  if the data cannot be reconciled.
- Rollback. Deploy the previous known-good image tag, restore environment
  variables if changed, and use the database backup only when a schema/data
  change must be reverted. Never rewrite historical order snapshots or ledger
  entries manually; reconcile with the read-only scripts.

The bundled `frontend/nginx.conf` proxies `/api/` to the Compose service name
`backend:5000`. When deploying on another host, replace that upstream with the
backend service address or build the frontend with `VITE_API_URL` pointing at
the public API URL.
