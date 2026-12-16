# AGENTS.md

Guidance for AI coding agents working in this repository. This file describes the
repository as it actually exists. Read it before changing code.

## 1. Project Overview

**NexaMart** is an e-commerce application with a customer storefront, customer
accounts, guest and authenticated checkout, order management, and an admin
backoffice. It also contains an in-progress vendor/marketplace domain (vendor
applications, vendor lifecycle, per-vendor order items, commissions).

**Repository layout:** two independent applications, not an npm workspace and not
a monorepo tool. There is no root `package.json`. Run commands from `backend/` or
`frontend/`.

**Backend stack**

- Node.js with native ES modules (`"type": "module"`), plain JavaScript.
- Express 5, MongoDB with Mongoose 9.
- Authentication: JWT stored in an `httpOnly` cookie; CSRF protection with
  `csrf-csrf` (double-submit cookie + `X-CSRF-Token` header).
- Validation: Zod schemas.
- Security/operations: Helmet, CORS, `express-rate-limit`, a custom NoSQL
  injection guard, `multer` uploads, Cloudinary image storage, Nodemailer SMTP.
- Tests: Node's built-in test runner (`node --test`).

**Frontend stack**

- React 19, Vite 8, React Router 7.
- Zustand 5 with `persist` for cart/wishlist state.
- Axios (`src/lib/apiClient.js`) for API calls.
- Tailwind CSS 4 (via `@tailwindcss/vite`) plus project CSS variables/theme files.
- `lucide-react` icons and `sonner` toasts.
- ESLint 10 for linting.

**Important dependencies**

- Backend: `express`, `mongoose`, `zod`, `jsonwebtoken`, `bcryptjs`,
  `csrf-csrf`, `cloudinary`, `nodemailer`, `multer`, `helmet`, `cors`,
  `express-rate-limit`, `dotenv`.
- Frontend: `react`, `react-dom`, `react-router-dom`, `axios`, `zustand`,
  `tailwindcss`, `@tailwindcss/vite`, `lucide-react`, `sonner`.

**Language note:** the codebase is JavaScript, not TypeScript. Backend files use
`.js`; frontend components use `.jsx`. Do not introduce TypeScript, path aliases,
or a new build system unless explicitly requested.

## 2. Project Structure

```text
backend/
  package.json
  tests/
    unit/                 # node:test unit tests (model validation)
    integration/          # node:test + real MongoDB replica set
  src/
    server.js             # entry point: connect DB, listen, graceful shutdown
    app.js                # Express app: middleware, route mounting, 404/error
    config/               # env validation, Mongo connection, CSRF, Cloudinary
    constants/            # HTTP_STATUS, API_VERSION, SERVER_MESSAGES
    controllers/<domain>/ # request/response handling (*.controller.js)
    middleware/           # auth/, vendor/, security/, validate, upload, admin,
                          # superAdmin, error, not-found
    models/<domain>/      # Mongoose schemas (*.model.js; Vendor.Model.js)
    routes/<domain>/      # Express routers (*.routes.js)
    services/<domain>/    # business logic and database access (*.service.js)
    validators/<domain>/  # Zod schemas (*.validator.js)
    utils/                # ApiResponse, ApiError, imageValidation
    scripts/              # seed, migration/backfill, verification, admin promotion
frontend/
  index.html
  vite.config.js
  eslint.config.js
  public/
  src/
    main.jsx              # React entry point (BrowserRouter + App)
    App.jsx               # route table, lazy-loaded pages, route guards
    pages/                # top-level public pages (HomePage, AboutPage)
    layouts/              # MainLayout, Header, Navigation, Footer, AnnouncementBar
    components/           # shared UI: ui/, home/, product/, category/, search/
    features/             # feature modules (account, admin, cart, checkout,
                          # orders, products, wishlist, contact, faq, about)
    lib/                  # apiClient.js, formatCurrency.js
    store/                # Zustand store (useShopStore.js)
    styles/               # index.css importing tokens/theme/globals
    assets/
  dist/                   # generated build output (do not edit by hand)
docs/                     # currently empty
```

**Backend entry points**

- `backend/src/server.js` loads environment, connects to MongoDB, starts the
  HTTP server on `PORT` (default `5000`), and handles SIGTERM/SIGINT shutdown.
- `backend/src/app.js` builds the Express app, applies global middleware, and
  mounts all `/api/v1` routers.

**Frontend entry points**

- `frontend/src/main.jsx` mounts React with `BrowserRouter`.
- `frontend/src/App.jsx` defines all public, account, and admin routes.

**Frontend/backend separation:** the frontend is a standalone SPA. It talks to
the backend only through Axios (`VITE_API_URL`, default
`http://localhost:5000/api/v1`) with `withCredentials: true`.

## 3. Coding Standards

**General**

- ES modules everywhere; no CommonJS.
- Two-space indentation, semicolons, double quotes in both apps.
- Keep changes consistent with the file and feature being edited. Some existing
  files omit import extensions on the frontend; backend imports include `.js`.
- Backend modules that expose one primary object/service/controller/router use a
  default export and then a named object (`const x = { ... }; export default x`).
  Constants and enums use named exports.
- Do not add duplicate helpers. Look for an existing utility/service pattern first.

**Backend naming**

- Files: `<domain>.controller.js`, `<domain>.service.js`, `<domain>.routes.js`,
  `<domain>.validator.js`, `<domain>.middleware.js`. Model files are
  `<Model>.model.js` under `src/models/<domain>/` (note the existing exception
  `Vendor.Model.js`).
- Variables/functions: `camelCase`. Classes: `PascalCase`. Constants/enums:
  `UPPER_SNAKE_CASE` (often wrapped in `Object.freeze([...])`).
- Mongoose models: singular PascalCase (`User`, `Vendor`, `Product`, `Category`,
  `Order`, `OrderItem`, `ShippingZone`). Collections are auto-pluralized.
- Route paths are lowercase and hyphenated (e.g. `/my-orders`,
  `/shipping-zones`, `/verify-email`).

**Frontend naming**

- Feature-first: put domain code under `src/features/<feature>/` in `pages/`,
  `components/`, `hooks/`, `services/`, and `utils/` as needed.
- Page/component files use `PascalCase.jsx` (e.g. `AdminProductForm.jsx`).
- Hooks use `useX.js` by convention (existing exception: `useproducts.js`).
  Prefer `useSomething.js` for new hooks.
- Service modules use `camelCase` files with a `Service` suffix
  (`adminProductService.js`, `productService.js`) and usually default-export an
  object.
- Shared UI components are re-exported from barrel files
  (`components/ui/index.js`, `components/product/index.js`, etc.).
- CSS is feature-scoped (`admin-orders.css`, `checkout.css`) or global theming in
  `src/styles/`. Use existing CSS variables from `tokens.css`/`theme.css` rather
  than hard-coded colors.

**Type safety**

- This project has no TypeScript. "Type safety" means validating untrusted input
  at boundaries (Zod on the backend, explicit checks in services) and keeping
  data shapes consistent between API responses and frontend services.
- Do not use `any`-style shortcuts; write runtime checks and normalize data where
  the API shape is ambiguous.

## 4. API Development Rules

**Architecture/layering**

Request flow is:

```text
route -> auth/authorization middleware -> validate(schema) -> controller -> service -> Mongoose model
```

- Routers live in `src/routes/<domain>/` and are mounted in `src/app.js` under
  `/api/v1`.
- Controllers handle `req`/`res`, call a service, and return `ApiResponse`.
  Business logic and database access belong in services, not controllers.
- Existing mount points: `/api/v1/products`, `/api/v1/orders`, `/api/v1/auth`,
  `/api/v1/admin`, `/api/v1/admin/vendors`, `/api/v1/admin/payouts`,
  `/api/v1/categories`, `/api/v1/admin/categories`,
  `/api/v1/admin/shipping-zones`, `/api/v1/shipping`, `/api/v1/vendors`
  (legacy vendor-application path, also available as
  `/api/v1/vendor-applications`), `/api/v1/vendor` (vendor self-service,
  enabled by `FEATURE_VENDOR_SELF_SERVICE`).

**HTTP methods and status codes**

- Use the correct method: `GET` for reads, `POST` for creation/actions,
  `PATCH` for partial updates/state changes, `DELETE` only where already used.
- Use `HTTP_STATUS` from `src/constants/index.js` instead of magic numbers.
  Existing codes: `200`, `201`, `204`, `400`, `401`, `403`, `404`, `409`, `500`.
- Successful responses generally use `200` for reads/updates and `201` for
  creation. Product deletion is a soft delete and returns `200` with the
  deactivated product.

**Response formatting**

- Success responses use `new ApiResponse(statusCode, data, message)`, producing:

  ```json
  { "success": true, "statusCode": 200, "message": "...", "data": {} }
  ```

- Errors use `ApiError` and the centralized error middleware, producing:

  ```json
  { "success": false, "message": "...", "errors": [] }
  ```

  In development, `stack` is included. Internal (`500`) messages are replaced
  with `"Internal server error."`.
- Controllers typically wrap async work in `try/catch` and call
  `next(error)`. Express 5 also forwards rejected promises; match the
  surrounding controller style.

**Validation**

- Request bodies are validated with Zod via the `validate(schema)` middleware.
  It validates `req.body` only, replaces `req.body` with the parsed result, and
  returns `400` with `{ field, message }` entries.
- Query parameters and route params are validated manually inside services
  (pagination, sorting, IDs, dates). Keep the existing allow-list approach for
  supported query fields.
- Use `.strict()` where the existing validators do, so unknown fields are
  rejected. Reuse existing schemas/transformations instead of duplicating rules.
- Object IDs are checked with `mongoose.isValidObjectId(...)` before querying.

**Authentication and authorization**

- Login sets the `httpOnly` cookie `nexamart_access_token` (7 days;
  `secure`/`SameSite=None` in production). JWTs use issuer `nexamart-api` and
  audience `nexamart-client`.
- Mutating requests require CSRF. The client first calls
  `GET /api/v1/auth/csrf-token`, then sends `X-CSRF-Token` on non-safe methods.
  `GET`/`HEAD`/`OPTIONS` are exempt.
- Login is rate limited to 5 failed attempts per minute per IP + identity with a
  20 failed-attempts-per-minute per-IP cap. Buckets are stored in MongoDB so the
  limit is shared across instances; do not replace the store with a per-process
  memory store.
- Protected routes use `authenticate`; optional identity uses
  `optionalAuthenticate` (used by order creation for guests).
- Roles are `customer`, `admin`, `super_admin`, and `vendor`.
  - `authorizeAdmin` allows `admin` and `super_admin`.
  - `authorizeSuperAdmin` allows only `super_admin`.
  - Vendors are not yet granted admin routes; do not broaden authorization
    without an explicit requirement.
- Never expose passwords, verification token hashes, guest access token hashes,
  idempotency metadata, or vendor payout account data in responses.

**Other API conventions**

- Pagination uses `page`/`limit` (default page `1`, default limit `12`, max
  `100`) and returns a `pagination` object. Reuse the existing query
  normalization patterns.
- Order creation requires an `Idempotency-Key` header matching
  `^[A-Za-z0-9._:-]{16,128}$`. Preserve replay/conflict behavior.
- Money is stored and returned as numbers; vendor commission uses
  `Decimal128`. Validate finite, non-negative values and integer stock/quantity.
- File uploads accept JPG/PNG/WEBP/AVIF only, max 5 MB each, max 8 files, and
  validate magic bytes in `utils/imageValidation.js`.

## 5. Database Rules

- Database: MongoDB via Mongoose. The connection is created once in
  `src/config/database.js`; it validates that `MONGODB_URI` uses
  `mongodb://` or `mongodb+srv://`.
- Models live in `src/models/<domain>/`. Schemas generally use
  `timestamps: true` and `versionKey: false`; newer schemas also use
  `strict: "throw"`.
- Declare enums as frozen arrays and export them when other modules need them
  (e.g. `USER_ROLES`, `VENDOR_STATUSES`, `PRODUCT_APPROVAL_STATUSES`,
  `ORDER_ITEM_STATUSES`). Reuse them instead of repeating string literals.
- Relationships use `mongoose.Schema.Types.ObjectId` with `ref`. Historical
  order data is stored as snapshots (customer, product, shipping) so later
  catalog changes do not rewrite past orders.
- Keep indexes in the schema next to the model, including unique and partial
  indexes. Do not add ad-hoc indexes at query time.
- Deactivation is preferred over deletion. Products, categories, and shipping
  zones use `isActive`/soft-delete behavior; do not hard-delete records unless
  explicitly required.
- Use Mongoose transactions (`mongoose.startSession()` +
  `session.withTransaction(...)`) for multi-document writes such as order
  creation, cancellation, stock changes, and order-item synchronization.
- Status transitions must remain atomic. Existing code uses compare-and-set
  filters and transition maps (`ALLOWED_TRANSITIONS`, `STATUS_TRANSITIONS`,
  `CANCELLABLE_STATUSES`). Preserve conflict (`409`) behavior.
- Preserve legacy compatibility paths:
  - Products support both `categoryId` and legacy string `category`.
  - Products may have no `vendorId` (legacy catalog), while new vendor products
    require one and use a per-vendor unique SKU index.
  - Orders may lack idempotency metadata or per-vendor `OrderItem` records.
  - Order item linkage uses `sourceLineKey` (`<orderId>:<index>`).
- Never run migration, backfill, or seed scripts against production without
  explicit approval. Integration tests must use a dedicated
  `nexamart_integration_test` database on a replica set; the tests assert this
  and will fail otherwise.

## 6. Development Guidelines

- Read the surrounding feature before editing. Match its structure, naming,
  response shape, error handling, and CSS patterns.
- Keep changes minimal and focused. Do not refactor unrelated code, rename files,
  or reformat entire files.
- Avoid adding dependencies. The project already has focused libraries for HTTP,
  validation, auth, mail, uploads, state, routing, icons, and styling.
- Reuse existing utilities, validators, services, and UI components. Avoid
  duplicated business rules across controllers/services.
- Preserve backward compatibility, especially for legacy products, orders, and
  category fields.
- Keep JavaScript code consistent and explicit. Validate external input; do not
  trust request bodies, query strings, or IDs.
- Do not bypass security middleware (CSRF, auth, authorization, rate limiting,
  NoSQL injection guard, upload validation) or weaken cookie/security options.
- Do not log secrets or sensitive customer data. Use generic authentication
  errors to avoid account enumeration.
- When changing API responses, update the corresponding frontend service and
  all consumers; services in `src/features/*/services/` read `response.data.data`.
- Update this file only when repository-wide conventions actually change.

## 7. Important Commands

There is no root-level package manifest. Run commands from the relevant app.

**Backend (`cd backend`)**

```bash
npm run dev             # nodemon src/server.js
npm start               # node src/server.js
npm test                # node --test
npm run test:unit       # unit tests only (no database)
npm run test:integration # integration tests (requires INTEGRATION_TEST_MONGODB_URI)
npm run admin:promote   # node src/scripts/promote-admin.js (requires ADMIN_EMAIL)
npm run legacy:backfill-vendor       # assign legacy vendor / approve old products
npm run legacy:backfill-order-items  # create OrderItem records for old orders
npm run legacy:verify                # reconcile migration counts and totals
npm run ledger:reconcile             # read-only vendor ledger/payout reconciliation
```

Notes:

- `npm test` discovers `tests/**/*.test.js`. Unit tests run without a database.
  Integration tests require `INTEGRATION_TEST_MONGODB_URI` and a MongoDB
  replica set.
- `npm run ledger:reconcile` never repairs data; it prints a JSON report and
  exits non-zero when ledger, refund, or payout drift is found.
- There is no backend build or lint script.
- Seed and verification helpers that are **not** wired to npm scripts are run
  directly, for example:
  `node src/scripts/seed-products.js`,
  `node src/scripts/verify-integration-test-database.js`.

**Frontend (`cd frontend`)**

```bash
npm run dev       # vite dev server (default http://localhost:5173)
npm run build     # vite build -> dist/
npm run lint      # eslint .
npm run preview   # vite preview of the production build
```

Notes:

- There is no frontend test script.
- Do not edit `frontend/dist/`; it is generated by `npm run build`.

**Environment**

- Backend loads `backend/.env` (there is no committed `.env` or `.env.example`).
  Required at startup: `MONGODB_URI`, `JWT_SECRET` (at least 64 bytes),
  `CSRF_SECRET` (at least 64 bytes and different from `JWT_SECRET`),
  `CLIENT_URL` (must be HTTPS in production).
- Backend optional/feature-specific variables: `PORT` (default `5000`),
  `NODE_ENV`, `JWT_EXPIRES_IN` (default `7d`), `LOG_LEVEL` (default `info`),
  `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`,
  `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_APP_PASSWORD`,
  `SMTP_FROM_NAME`, `ADMIN_EMAIL`, `INTEGRATION_TEST_MONGODB_URI`.
- Marketplace rollout variables: `LEGACY_VENDOR_ID` (approved vendor that owns
  pre-migration catalog data), `FEATURE_VENDOR_PUBLIC_VISIBILITY` (default
  `false`; require an approved product from an approved vendor in public
  catalog reads), `FEATURE_VENDOR_DEFAULT_ASSIGNMENT` (default `true`; assign
  admin-created products to the legacy vendor), `FEATURE_VENDOR_SELF_SERVICE`
  (default `false`; reserved for the `/api/v1/vendor/*` namespace),
  `VENDOR_RETURN_WINDOW_DAYS` (default `7`, 0–365; days before delivered
  earnings become payable), `VENDOR_NOTIFICATIONS_ENABLED` (default `true`;
  set `false` to disable vendor emails).
- Frontend uses `VITE_API_URL` (optional; defaults to
  `http://localhost:5000/api/v1`).
