# NexaMart SRS Traceability Matrix

This matrix maps the requirements in the Multi-Vendor Marketplace SRS to the
tests and checks that actually exist in this repository. It replaces the
placeholder test file names proposed in SRS section 7.1 (for example
`tests/integration/fr1-vendor-lifecycle.test.js`); the SRS PDF itself is
unchanged.

Backend tests run with Node's built-in test runner (`cd backend && npm test`,
or `npm run test:unit` / `npm run test:integration`). Integration tests require
a reachable MongoDB replica set and the dedicated
`INTEGRATION_TEST_MONGODB_URI` database. Frontend tests run with Vitest and React
Testing Library (`cd frontend && npm test`). CI runs all of them on every push
and pull request (`.github/workflows/ci.yml`).

## Requirement traceability

| SRS requirement | Real test / verification files | Notes |
| --- | --- | --- |
| **FR-1 Vendor domain and lifecycle** | `backend/tests/unit/vendor-model.test.js`<br>`backend/tests/integration/vendor-lifecycle.test.js`<br>`backend/tests/integration/vendor-lifecycle-authorization.test.js`<br>`backend/tests/integration/admin-vendors.test.js` | Covers model defaults/statuses, approve/reject/suspend/reinstate transitions, audit records, role authorization, invalid IDs, duplicate/conflicting concurrent decisions, and resubmission after rejection. |
| **FR-2 Vendor role and session scoping** | `backend/tests/integration/vendor-lifecycle-authorization.test.js`<br>`backend/tests/integration/vendor-profile.test.js`<br>`backend/tests/integration/vendor-products.test.js`<br>`backend/tests/integration/vendor-orders.test.js`<br>`backend/tests/integration/vendor-api.test.js` | Covers vendor role assignment, session-derived scope, profile/product/order isolation, cross-vendor 404 responses and mismatched client scope rejection. |
| **FR-3 Product ownership, approval and visibility** | `backend/tests/unit/vendor-product.test.js`<br>`backend/tests/integration/vendor-products.test.js`<br>`backend/tests/integration/vendor-api.test.js`<br>`backend/tests/integration/reviews.test.js` | Covers pending-by-default products, admin approval/rejection and resubmission, revision re-approval rules, immediate price updates, vendor ownership isolation and public catalog visibility. |
| **FR-4 Parent order and order items** | `backend/tests/unit/order-status.test.js`<br>`backend/tests/unit/returns.test.js`<br>`backend/tests/integration/vendor-orders.test.js`<br>`backend/tests/integration/returns-refunds.test.js` | Covers parent/child order splitting, deterministic status rollup, allowed item transitions and cancellation, vendor-scoped mutations, stock restoration, concurrent cancellations, commission snapshots, returns and refunds. |
| **FR-5 Vendor API namespace** | `backend/tests/integration/vendor-api.test.js`<br>`backend/tests/integration/vendor-profile.test.js`<br>`backend/tests/integration/vendor-products.test.js`<br>`backend/tests/integration/vendor-orders.test.js`<br>`backend/tests/integration/vendor-ledger-payouts.test.js`<br>`backend/tests/integration/vendor-lifecycle-authorization.test.js` | Covers the `/api/v1/vendor/*` namespace, approved-vendor gating, profile/products/orders/stats/payouts access, validation failures and per-vendor data isolation. |
| **FR-6 Vendor ledger and payouts** | `backend/tests/unit/settlement-utilities.test.js`<br>`backend/tests/unit/order-status.test.js`<br>`backend/tests/unit/returns.test.js`<br>`backend/tests/integration/vendor-ledger-payouts.test.js`<br>`backend/tests/integration/returns-refunds.test.js`<br>`backend/tests/integration/admin-vendors.test.js` | Covers commission/net rounding, return-window availability, append-only ledger entries, refund reversals, idempotent payouts, balance limits, Super-Admin-only payout recording and vendor ledger isolation. Vendor-rate precedence is tested; category/default precedence remains pending gap **P0-2**. |
| **NFR-1 Production hardening** | `backend/tests/unit/health-readiness.test.js`<br>`backend/tests/integration/health-readiness.test.js`<br>`backend/tests/integration/login-rate-limit.test.js`<br>`backend/tests/integration/password-reset.test.js`<br>`backend/tests/integration/vendor-orders.test.js`<br>`backend/tests/unit/order-status.test.js`<br>CSRF/idempotency assertions throughout the integration suite | Covers proxy/rate-limit behavior, login throttling, CSRF credentials on mutating requests, password reset flow, idempotency-key validation/replay, atomic stock restoration, request logging/readiness and fail-closed health checks. |
| **Vendor payout accounts (P0-5)** | `backend/tests/unit/vendor-payout-account.test.js`<br>`backend/tests/integration/vendor-payout-accounts.test.js`<br>`backend/tests/integration/vendor-ledger-payouts.test.js`<br>`frontend/src/features/vendor/__tests__/VendorPayoutAccountCard.test.jsx`<br>`frontend/src/features/admin/__tests__/AdminVendorPayoutAccountCard.test.jsx` | Covers strict payout-account validation, AES-256-GCM encryption at rest, masked API responses, update-resets-verification, Super-Admin-only verify/unverify and audited reveal, audit/notification payload redaction, payout blocking for unverified accounts, idempotent replay after unverify, legacy payout-account backfill dry-run/apply, and vendor/admin UI flows. `PAYOUT_ENCRYPTION_KEY` is validated at startup and required in production. |
| **Customer transactional emails (P0-6)** | `backend/tests/unit/customer-emails.test.js`<br>`backend/tests/integration/customer-notifications.test.js`<br>`frontend/src/features/checkout/__tests__/OrderConfirmationPage.test.jsx` | Covers HTML + plain-text templates for order confirmation (including the guest access link), shipped, delivered, cancelled (whole and partial), return requested, return rejected and refund processed through a mocked SMTP transport; post-transaction triggers, one-send-per-event dedupe, HTML escaping and non-blocking logged SMTP failures. Lifecycle mapping: the model has no separate "return received" or "return approved" state, so `approveReturn` finalizes the refund and sends the refund-processed email (customer return wording), while `refundOrderItemDirect` sends the refund-processed wording. |
| **NFR-2 Zero-downtime legacy migration** | `backend/src/scripts/backfill-legacy-vendor.js` (`--dry-run`)<br>`backend/src/scripts/backfill-legacy-order-items.js` (`--dry-run`)<br>`backend/src/scripts/verify-legacy-migration.js`<br>`backend/src/scripts/reconcile-vendor-ledger.js`<br>Backend syntax lint | No dedicated automated integration test file exists yet for the migration scripts. Dry-run/validation/reconciliation behavior is implemented and documented in `README.md`; a staging rehearsal on a production copy is still required under gap **P0-4**. |
| **NFR-3 Safe indexing and response compatibility** | `backend/tests/integration/database-connection.test.js`<br>`backend/tests/integration/health-readiness.test.js`<br>Existing backend unit/integration contract tests<br>`backend/scripts/check-syntax.js` | Existing tests exercise current API response shapes and replica-set behavior. The production-like load/latency benchmark required by AC-N3.1 is **not** automated yet and remains a pre-launch operational check. |
| **AC-SYS-1 Vendor cancellation in multi-vendor order** | `backend/tests/integration/vendor-orders.test.js`<br>`backend/tests/integration/returns-refunds.test.js` | Covers cancellation of one vendor's item leaving the other vendor's items/totals intact and racing cancellations restoring stock once. |
| **AC-SYS-2 Vendor isolation** | `backend/tests/integration/vendor-products.test.js`<br>`backend/tests/integration/vendor-orders.test.js`<br>`backend/tests/integration/vendor-api.test.js`<br>`backend/tests/integration/vendor-ledger-payouts.test.js` | Covers read/write isolation across vendor product, order, stats, profile, ledger and payout endpoints (403/404 behavior, no data leakage). |
| **AC-SYS-3 Release gate** | `.github/workflows/ci.yml`<br>Full backend unit + integration suite<br>`backend/tests/unit/env-validation.test.js`<br>`backend/tests/unit/features.test.js`<br>Frontend Vitest suite | CI runs backend lint, unit and integration tests against a MongoDB 7 replica set, plus frontend lint, tests and build. Rollback rehearsal and deployment-side smoke checks remain release-owner tasks. |

## Frontend coverage

| Area | Test file | What is covered |
| --- | --- | --- |
| Protected account/admin/vendor routes by role | `frontend/src/features/account/__tests__/protected-routes.test.jsx` | Unauthenticated redirects, loading states, customer/admin/super_admin/vendor role gating and vendor application redirects. |
| Cart state | `frontend/src/features/cart/__tests__/useShopStore.test.js` | Add/merge cart items, stock clamps, invalid product rejection, quantity updates, remove/clear, totals and wishlist toggles. |
| COD checkout | `frontend/src/features/checkout/__tests__/CheckoutPage.test.jsx` | Cash-on-Delivery selection, disabled online payment option, guest checkout form flow, shipping quote, idempotency key, COD order submission, guest token storage, cart clearing and confirmation navigation. |
| Guest order confirmation link | `frontend/src/features/checkout/__tests__/OrderConfirmationPage.test.jsx` | Validates emailed `?token=` guest access links, stores the token in session storage, and ignores malformed tokens in favor of stored access. |
| Vendor payout account management | `frontend/src/features/vendor/__tests__/VendorPayoutAccountCard.test.jsx` | Shows only masked account details, submits/updates payout accounts, and resets verification to unverified after an update. |
| Admin payout account review | `frontend/src/features/admin/__tests__/AdminVendorPayoutAccountCard.test.jsx` | Hides management actions from non-Super-Admins, reveals the audited full number for Super-Admins, and verifies/unverifies accounts. |

## Known coverage gaps

- **FR-6 category/platform default commission precedence** is not implemented yet
  (tracked as P0-2).
- **NFR-2 migration testing** has scripts and dry-run support but no automated
  integration test; staging migration rehearsal is tracked as P0-4.
- **NFR-3.1 load benchmark** is not automated; run it against production-like
  data before launch.
- **Return-received / separate return-approved emails** are not sent because the
  return model only has `pending`, `refunded`, `rejected` and `cancelled`
  states; approval finalizes the refund and sends the refund-processed email.
- Playwright guest-checkout smoke test is optional in P0-9 and is not included
  yet.
