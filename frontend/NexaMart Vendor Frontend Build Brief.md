# NexaMart Vendor Frontend: Build Brief

Paste this whole file into your terminal AI (Claude Code) while it is inside the **frontend** project folder. Then say: *"Read the brief. Do the recon report first, then Slice 0. Stop after each slice."*

---

## 0. Mission

NexaMart already has a finished customer storefront and an admin panel. The backend already has the full multi-vendor API. **Build the missing vendor-facing frontend** and the admin screens that manage vendors, so the product becomes a working multi-vendor marketplace.

This is a **real client project**. The result must look like a luxury, elegant, professional product, with clear spacing and tasteful motion, and it must feel like the same product as the existing storefront and admin panel.

### Hard rules

1. **Match the existing stack and patterns.** React + Vite + React Router + Axios (`src/lib/apiClient.js`) + `sonner` toasts + `lucide-react` icons + Zustand where needed. Styling is **plain CSS files with BEM class names and the tokens in `src/styles/tokens.css`**, one CSS file per feature (like `admin-orders.css`). Do not introduce Tailwind utility classes into new components, a UI kit, a form library, or an animation library. Motion is done with CSS plus small hooks.
2. **Do not redesign or break anything that exists.** Only touch existing files where a slice says so (routes in `App.jsx`, nav in `AdminLayout.jsx`, `Header`, `orderUtils.js`, role guard). Keep those edits minimal.
3. **Backend source is the truth.** Before each slice, open the matching controller, service and validator in the backend repo and confirm the request and response shape. If this brief and the code disagree, **the code wins**. Report the difference in one line.
4. **One slice at a time.** After each slice run `npm run lint` and `npm run build`, fix everything, then give a short report (what changed, files touched, how to test, open questions). Do not commit unless asked.
5. **No secrets, no real data in code.** All data comes from the API. Never hardcode a vendor id; the server resolves the vendor from the session.
6. Write complete, accessible code: labels on inputs, `aria-live` for async states, keyboard-friendly dialogs, visible focus rings.

### Recon report (do this first, max 20 lines)

Read these and report anything surprising: `src/App.jsx`, `src/layouts/Header.jsx`, `src/features/admin/components/AdminLayout.jsx` and `admin-layout.css`, `ProtectedAdminRoute.jsx`, `src/features/account/services/accountService.js` and `hooks/useAccount.js`, `src/lib/apiClient.js`, `src/lib/formatCurrency.js`, `src/features/orders/utils/orderUtils.js`, `src/components/ui/*`, one admin list page (`AdminOrders.jsx` with `admin-orders.css`) and one admin form page (`AdminProductForm.jsx`). On the backend read `app.js`, `routes/vendor/*`, `routes/admin/*`, and `config/features.js`.

---

## 1. Design language

The vendor portal and the new admin screens must look like part of the existing admin panel (white sidebar, ivory page background, soft cards), but one level more refined. Every screen below is in this language.

### 1.1 Tokens (reuse, do not replace)

Use what already exists in `tokens.css`:

| Purpose | Token | Value |
|---|---|---|
| Brand navy | `--color-primary` / `--color-secondary` | `#17243b` / `#101827` |
| Gold accent | `--color-accent` / `--color-accent-hover` | `#c6a46a` / `#b38d50` |
| Page background | `--color-background` | `#faf9f6` (ivory) |
| Card surface | `--color-surface` | `#ffffff` |
| Muted surface | `--color-surface-muted` | `#f3f1ec` |
| Border | `--color-border` | `#e9e5dc` |
| Text | `--color-text-primary` / `-secondary` / `-muted` | `#182235` / `#667085` / `#9299a5` |
| Body font | `--font-primary` | Inter |
| Display font | `--font-display` | Georgia, serif |
| Radius | `--radius-md/lg/xl/2xl` | 10 / 14 / 20 / 28 px |
| Shadow | `--shadow-sm/md/lg/xl` | soft navy shadows |

Add only these **new** tokens, in a new file `src/styles/vendor-tokens.css` imported from `index.css`:

```css
:root {
  --ease-luxe: cubic-bezier(0.22, 1, 0.36, 1);
  --dur-fast: 160ms;
  --dur-base: 260ms;
  --dur-slow: 480ms;

  --color-accent-soft: #f6efe0;      /* gold tint for chips and highlights */
  --color-navy-soft: #eef1f7;        /* navy tint for neutral chips */

  --status-pending-bg: #fdf3dc;  --status-pending-fg: #8a5a00;
  --status-success-bg: #e6f6ec;  --status-success-fg: #166534;
  --status-danger-bg:  #fdecec;  --status-danger-fg:  #b42318;
  --status-info-bg:    #e8f0ff;  --status-info-fg:    #1d4ed8;
  --status-neutral-bg: #eef0f4;  --status-neutral-fg: #475467;

  --space-1: 4px;  --space-2: 8px;  --space-3: 12px; --space-4: 16px;
  --space-5: 20px; --space-6: 24px; --space-8: 32px; --space-10: 40px;
  --space-12: 48px; --space-16: 64px;
}
```

### 1.2 Typography

- **Eyebrow** (above every page title and section title): 11px, uppercase, letter-spacing 0.16em, weight 700, colour `#b38d50`. Example: `VENDOR WORKSPACE`.
- **Page title**: `--font-display` (Georgia), 34 to 40px, weight 500, colour navy, line-height 1.15. This echoes the serif headings on the Contact and New Arrivals pages.
- **Section title**: Inter 18px, weight 650.
- **Card label**: Inter 12px, weight 600, `--color-text-secondary`.
- **Big numbers (stats)**: Inter 32px, weight 700, `font-variant-numeric: tabular-nums`.
- **Body**: Inter 14 to 15px, line-height 1.6, `--color-text-secondary` for supporting text.
- Money is always `Rs 12,500` (use the existing `formatCurrency`). Dates use `formatOrderDate`.

### 1.3 Spacing and layout (the "clear gaps" requirement)

Everything sits on an **8px grid** using the `--space-*` tokens. No ad-hoc pixel values.

- Page content max width **1240px**, centred, page padding **32px** (24px under 900px, 16px under 540px).
- Vertical rhythm: header block to first content **32px**; between sections **40px**; between cards in a grid **24px** (20px on mobile).
- Card padding **28px** (24px mobile). Card internal gap between title block and content **20px**.
- Table cells: **16px vertical, 20px horizontal**. Row height at least 64px. Header row 48px.
- Form: field-to-field gap **24px**; label-to-input gap **8px**; form groups separated by a 1px border and **32px** padding; sticky action bar at the bottom of long forms.
- Touch targets at least **44px**.
- Breakpoints follow the admin CSS: **900px** (sidebar becomes a drawer) and **540px**.

### 1.4 Surfaces and components

- **Card**: white, `1px solid var(--color-border)`, radius `--radius-xl` (20px), `--shadow-sm`. On hover (only when clickable) lift 2px and use `--shadow-md`.
- **Page background**: `#faf9f6`. Never pure white behind cards.
- **Primary button**: navy `--color-primary`, white text, radius 12px, height 44px, weight 600. Hover: `--color-primary-hover`, shadow-md. **Gold secondary button**: transparent with `1px` gold border and gold-dark text, hover fills `--color-accent-soft`. **Danger**: red text on very light red, red border.
- **Inputs**: height 46px, radius 12px, `1px` border, ivory-white background; focus ring is `2px` gold with a soft gold glow (`0 0 0 4px rgb(198 164 106 / 18%)`). Error state is a red border plus a 12px helper text below.
- **Status badges** (one `StatusBadge` component): pill, 12px, weight 650, small dot before the label. Colours from the `--status-*` tokens. Mapping:
  - pending, placed, processing: pending (amber)
  - approved, delivered, active, available: success (green)
  - rejected, cancelled, suspended, out of stock: danger (red); suspended may use neutral grey
  - confirmed, shipped: info (blue)
  - partially_delivered: info with a half-filled dot
- **Tables**: no heavy borders. Header row with muted ivory background (`--color-surface-muted`), 11px uppercase tracked labels. Rows separated by a 1px hairline, hover background `#fbfaf7`. Numeric columns right-aligned, tabular numbers.
- **Empty state**: centred card with a soft gold circle icon (lucide), serif title, one sentence, one primary action.
- **Loading**: skeleton shimmer blocks that match the final layout (stat cards, table rows). Never a bare "Loading..." text. The page-level fallback keeps the existing component.
- **Error state**: card with a danger icon, plain-language message from the API, and a "Try again" button.
- **Sidebar** (vendor and admin): same structure as `AdminLayout`. For the vendor workspace the brand block reads `NEXAMART` / `VENDOR WORKSPACE`. Active link: ivory-soft background, `3px` gold bar on the left that scales in, icon turns gold-dark. Show the vendor business name and a status chip in the workspace card at the top.
- **Topbar**: breadcrumb left, identity right, blurred white background, same as admin.
- **Dialogs**: centred panel, radius 24px, `--shadow-xl`, backdrop navy at 45% with blur 4px, focus trapped, Escape closes, first field focused.
- **Toasts**: `sonner` (already mounted). Messages are short and specific, for example "Product sent for review".

---

## 2. Motion spec

Motion should feel calm and expensive: slow in, soft landing. Use `--ease-luxe` everywhere. Implement as small CSS utilities in `src/styles/vendor-motion.css` plus tiny hooks. **No animation library.**

| Where | Effect | Timing |
|---|---|---|
| Page enter | Content block fades in and rises 12px | 480ms |
| Stat cards, list cards, table rows (first paint only) | Staggered fade-up, delay `calc(var(--i) * 60ms)`, max 8 steps then no extra delay | 480ms each |
| Stat numbers | Count up from 0 to value with `requestAnimationFrame` (hook `useCountUp`) | 800ms, once per mount |
| Card hover (clickable) | translateY(-2px) + shadow-md | 260ms |
| Buttons | Hover colour shift; press scales to 0.98 | 160ms |
| Sidebar active link | Gold bar scales from 0 to 1 vertically; icon colour fades | 260ms |
| Modal | Backdrop fades; panel scales 0.96 to 1 and fades | 260ms |
| Table row hover | Background fade | 160ms |
| Badges changing status | Brief gold flash on the row after a successful update | 700ms |
| Skeleton | Diagonal shimmer sweep | 1.4s linear infinite |
| Route change | Outlet content fades (key by pathname) | 260ms |

Rules:

- Wrap all motion in `@media (prefers-reduced-motion: no-preference)`. With reduced motion, everything shows instantly and `useCountUp` returns the final value immediately.
- Animate only `opacity` and `transform` (and box-shadow on hover). Never animate layout properties.
- Reveal animations run once. Do not replay them when data refetches.
- Add `--i` as an inline style (`style={{ "--i": index }}`) for stagger.

Starter keyframes:

```css
@keyframes nx-fade-up { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }
@keyframes nx-shimmer { from { background-position: -240px 0; } to { background-position: calc(240px + 100%) 0; } }
@keyframes nx-pop { from { opacity: 0; transform: scale(0.96); } to { opacity: 1; transform: none; } }
@keyframes nx-flash { 0% { background: var(--color-accent-soft); } 100% { background: transparent; } }

@media (prefers-reduced-motion: no-preference) {
  .nx-reveal { animation: nx-fade-up var(--dur-slow) var(--ease-luxe) both; animation-delay: calc(min(var(--i, 0), 8) * 60ms); }
  .nx-card--interactive { transition: transform var(--dur-base) var(--ease-luxe), box-shadow var(--dur-base) var(--ease-luxe); }
  .nx-card--interactive:hover { transform: translateY(-2px); box-shadow: var(--shadow-md); }
  .nx-skeleton { background: linear-gradient(90deg, #f1eee7 0%, #f8f6f1 50%, #f1eee7 100%); background-size: 240px 100%; animation: nx-shimmer 1.4s linear infinite; }
}
```

---

## 3. Shared building blocks (Slice 0 creates these)

Place under `src/components/ui/` or `src/features/vendor/components/` and export from one index. Each has its own CSS.

- `PageHeader` (eyebrow, serif title, subtitle, actions slot)
- `StatCard` (label, value, optional hint and icon, count-up, skeleton state)
- `StatusBadge` (status string to colour mapping in section 1.4)
- `DataTable` styles (a CSS-only wrapper class `nx-table`, not a heavy component)
- `Pagination` (prev/next, page X of Y, total; reads the API `pagination` object)
- `EmptyState`, `ErrorState`, `Skeleton`
- `FilterBar` (search with debounce, selects, date range, "Clear")
- `ConfirmDialog` and a generic dialog based on the existing `Modal.jsx` (keep its API; extend styling only if needed)
- Hooks: `useCountUp`, `useDebouncedValue`, `useApiList` (fetch with loading, error, refetch, abort on unmount)
- `src/lib/roles.js`: `isVendor(user)`, `isAdmin(user)`, `isSuperAdmin(user)`. Role strings are exactly `customer`, `vendor`, `admin`, `super_admin` (confirm in the backend constants).
- `src/lib/apiErrors.js`: `getApiErrorMessage(error)` that reads `error.response.data.message`, with the field errors if present, and a fallback. Use it for every toast.

Also in Slice 0: add `partially_delivered` ("Partially Delivered") to `getOrderStatusLabel` in `orderUtils.js`, then `grep` the frontend for every place that maps order statuses (customer `OrderStatusTimeline`, account `OrderCard`, admin order table, admin order filters, dashboard recent orders) and make each one handle `partially_delivered` gracefully (shown as an info badge, no crash, no "Pending" fallback).

---

## 4. Backend reference (verified against the backend source)

Base URL comes from `apiClient` (`VITE_API_URL`, default `http://localhost:5000/api/v1`). All JSON responses use `{ success, statusCode, message, data }`. Services read `response.data.data`. State-changing requests get the CSRF header automatically from `apiClient`. Pagination objects look like `{ page, limit, total, pages, hasNextPage, hasPreviousPage }`.

### Applicant (role `customer`)

| Call | Body | Response `data` |
|---|---|---|
| `POST /vendors` (alias `/vendor-applications`) | `{ businessName }` (2 to 160 chars, strict) | 201 `{ vendor }` with status `pending` |

Important facts:

- The `vendor` **role is granted only when a Super-Admin approves** the vendor. Rejected or suspended vendors go back to role `customer`. So a pending applicant is still a `customer` and **cannot call `/vendor/*`**.
- There is currently **no endpoint where an applicant can read their own application status**. Design the apply page for this: after submit show a calm "Application received" state; a second submit returns a 4xx (already pending) which must be shown as a friendly message; a rejected applicant may re-apply. Recommend (do not build without asking) a small backend endpoint `GET /vendors/me`.
- After approval the user must refresh the session. Add a `refresh()` method to `accountService` (calls `/auth/me` again and updates the snapshot) and a "Check my status" button on the apply page that uses it, then redirects to `/vendor` when `role === "vendor"`.

### Vendor workspace (role `vendor`; the server uses the session's vendor, never send `vendorId`)

All under `/vendor`. The whole namespace is behind the backend flag `FEATURE_VENDOR_SELF_SERVICE`; when it is off these return 404. Show a clear "Vendor workspace is not enabled yet" state on 404 from `/vendor/profile`.

| Call | Query / Body | Response `data` |
|---|---|---|
| `GET /vendor/profile` | none | `{ vendor }` (no payout account; `commissionRate` is a number 0 to 1) |
| `PATCH /vendor/profile` | `{ businessName }` | `{ vendor }` |
| `GET /vendor/stats` | `from`, `to` (dates) | `{ stats: { range, totals: { orders, items, quantity, activeItems, activeQuantity, gross, commission, net, cancelled: { items, value }, delivered: { items, value, commission, net } }, statusBreakdown: [{ status, count, quantity, value }] } }` |
| `GET /vendor/products` | `status`, `search`, `category`, `sort`, `page`, `limit` | `{ products, pagination }` |
| `GET /vendor/products/:id` | none | `{ product }` |
| `POST /vendor/products` | see product body below | 201 `{ product }` |
| `PATCH /vendor/products/:id` | partial product body | `{ product, requiresApproval }` |
| `DELETE /vendor/products/:id` | none | deactivates (delete means deactivate) |
| `POST /vendor/products/images` | `FormData` field `images` (files) | 201 `{ images: [{ url, publicId }] }` |
| `GET /vendor/orders` | `status`, `search`, `from`, `to`, `sort` (`newest`/`oldest`), `page`, `limit` | `{ orders, pagination }` |
| `GET /vendor/orders/:orderId` | none | `{ order }` |
| `PATCH /vendor/orders/:orderId/items/:itemId/status` | `{ status, reason? }` | `{ order, item }` |
| `GET /vendor/ledger` | `type` (`all`/`sale`/`reversal`), `from`, `to`, `page`, `limit` | `{ entries, balances, pagination }` |
| `GET /vendor/payouts` | `from`, `to`, `page`, `limit` | `{ payouts, balances, pagination }` |

Shapes:

- **Product body** (create): `sku` (3 to 40, upper-cased by server), `name` (2 to 160), `categoryId` (24-hex id) **or** `category` (name), `image` (URL, required; use the first uploaded image), `images` (`[{ url, publicId }]`, max 8), `price` (number >= 0), `compareAtPrice` (nullable; must be greater than price), `badge` (nullable, max 60), `description` (10 to 3000), `stock` (integer >= 0), `isNewArrival`, `bestSeller` (booleans). **Create does not accept `isActive`. Update does not accept `sku`** and needs at least one field, and `images` must keep at least one image. Schemas are strict: do not send unknown keys.
- New vendor products start with `approvalStatus: "pending"` (values: `pending`, `approved`, `rejected`). Editing name, description, images or category of an approved product creates a pending revision (the response has `requiresApproval: true`; show "Changes sent for review, your live listing is unchanged"). Price, stock, badges and visibility change immediately. A rejected product has `reviewReason`; show it.
- Categories for the product form: `GET /categories` (the admin product service already uses it).
- **Vendor order** (list and detail): `{ _id, orderNumber, status, paymentStatus, paymentMethod, deliveryMethod, createdAt, updatedAt, customer: { fullName, email, phone, addressLine1, addressLine2, city, province, area, postalCode }, shipping: { zoneName, city, province, area }, items: [...], itemSummary, totals: { subtotal, commission, net, cancelledSubtotal, itemCount } }`. Only this vendor's items appear. Each **item** carries `_id`, `status`, `quantity`, `unitPrice`, `discount`, `commissionRate`, `lineTotal`, `commissionAmount`, `netAmount`, plus product name/sku fields and `statusHistory` (confirm exact names in the `OrderItem` model).
- **Item status**: allowed targets are `confirmed`, `processing`, `shipped`, `delivered`, `cancelled`. `cancelled` requires a `reason` of 5 to 500 characters. Cancellation is only allowed from `placed`, `confirmed` or `processing`. Read `order-fulfillment.service.js` and show **only valid next statuses** in the dropdown. The parent order status is recomputed by the server (it can become `partially_delivered`).
- **Ledger entry**: `{ _id, orderId, orderNumber, orderItemId, entryType ("sale" | "reversal"), currency, gross, commission, net, commissionRate, availableAt, description, createdAt }`. **Balances**: `{ accrued, pending, available, paid, gross, commission, net, entryCount, payoutCount, currency }`. A sale becomes `available` after the return window (default 7 days), shown via `availableAt`.
- **Payout**: `{ _id, vendorId, amount, currency, method, externalReference, note, recordedBy, recordedAt, createdAt, allocationCount }`. Methods: `bank_transfer`, `easypaisa`, `jazzcash`, `cash`, `other`. Show friendly labels.
- Commission rate is stored as a fraction (0.12). **Display as a percentage (12%)**, send as a fraction.

### Admin side (roles `admin` and `super_admin`)

| Call | Role | Query / Body | Response `data` |
|---|---|---|---|
| `GET /admin/vendors` | admin+ | `status` (`pending`/`approved`/`rejected`/`suspended`), `search`, `page`, `limit` | `{ vendors, pagination }` (each: `_id, businessName, slug, status, commissionRate, ownerId, createdAt, updatedAt`) |
| `GET /admin/vendors/:id` | admin+ | none | **flat vendor object with `balances` nested** (`{ _id, businessName, slug, status, commissionRate, ownerId, createdAt, updatedAt, balances }`). It is **not** `{ vendor, balances }`. |
| `GET /admin/vendors/:id/ledger` | admin+ | like vendor ledger | `{ entries, balances, pagination }` |
| `PATCH /admin/vendors/:id/status` | **super_admin** | `{ status: "approved" \| "rejected" \| "suspended", reason (5 to 1000) }` | `{ vendor }` |
| `PATCH /admin/vendors/:id/commission` | **super_admin** | `{ commissionRate: 0..1, reason? (5 to 1000) }` | `{ vendor }` |
| `POST /admin/vendors/:id/payouts` | **super_admin** | `{ amount (number > 0), method, externalReference (3 to 120), note? (max 500) }` and header `Idempotency-Key` | 201 new or 200 replay: `{ payout, balances, replayed }` |
| `GET /admin/payouts` | admin+ | `from`, `to`, `page`, `limit` | `{ payouts, pagination }` (each includes `vendorName`, `vendorSlug`) |
| `PATCH /admin/products/:id/approval` | admin+ | `{ status: "approved" \| "rejected", reason? }` (**reason required, 5 to 1000, when rejecting**) | `{ product }` |

Notes:

- `Idempotency-Key`: 16 to 128 chars of `[A-Za-z0-9._:-]`. Generate with `crypto.randomUUID()` **once per form attempt** and reuse it if the user retries the same submission. A `200` with `replayed: true` means the original payout was returned; show "This payout was already recorded". A payout larger than `balances.available` is rejected with a 4xx; show the message.
- Reinstating a suspended vendor is `status: "approved"`.
- A product can only be approved if its vendor is approvable (backend checks); show the API message.
- `ProtectedAdminRoute` currently lets in **only `role === "admin"`**, so a `super_admin` is bounced to `/`. Fix it so both roles enter, and hide super-admin-only controls from plain admins.
- Admin product listing: confirm in code whether `approvalStatus` and vendor info are returned by `GET /admin/products`; if not, report it and propose the smallest backend addition instead of guessing.

---

## 5. Slices

Do them in order. Each slice ends with lint, build, and a report.

### Slice 0: Foundation
- Create `vendor-tokens.css`, `vendor-motion.css`; import both in `styles/index.css` after `tokens.css`.
- Build the shared blocks from section 3, `roles.js`, `apiErrors.js`, and `accountService.refresh()`.
- Add `partially_delivered` handling everywhere (section 3).
- Fix `ProtectedAdminRoute` so `admin` and `super_admin` both pass. Add `ProtectedVendorRoute` (`role === "vendor"`; show the same loading text pattern; redirect others to `/vendor/apply` if customer, `/login` if signed out).
- Done when: lint and build pass, a placeholder page that uses `PageHeader`, `StatCard`, `StatusBadge`, skeletons and the empty state renders correctly in light layout at 1440, 1024 and 390 widths.

### Slice 1: Vendor application (`/vendor/apply`)
- `features/vendor/services/vendorService.js` with `applyForVendor({ businessName })`.
- Page: left column with a serif headline ("Sell on NexaMart"), three short benefit lines, and the form card on the right (business name, submit). States: idle, submitting, success ("Application received"), error. Include the "Check my status" refresh from section 4.
- Routes: `/vendor/apply` requires login (redirect to `/login`); if already a vendor, redirect to `/vendor`.
- `Header`: add a subtle "Become a Vendor" link for logged-out and customer users; show "Vendor Dashboard" for vendors; do not change anything else in the header.
- Done when: apply, duplicate apply message, and redirect all work.

### Slice 2: Vendor shell and dashboard (`/vendor`)
- `VendorLayout` (clone the structure and quality of `AdminLayout`, with the vendor brand block and nav: Dashboard, Products, Orders, Earnings (ledger), Payouts, Profile), `ProtectedVendorRoute`, and nested routes under `/vendor/*`.
- Dashboard: page header with a date range selector (Last 7 / 30 days / All time), four stat cards (Net earnings, Gross sales, Commission, Delivered items) with count-up, a status breakdown (horizontal bars, no chart library, gold and navy), and a "Recent orders" card linking to Orders. Balance card shows `available` and `pending` from the ledger endpoint (call `/vendor/ledger?limit=1` for balances).
- Handle the 404 "not enabled" and 403 states gracefully.

### Slice 3: Profile (`/vendor/profile`)
- Read-only: slug, status badge, commission as a percentage, member since. Editable: business name (validation 2 to 160). Save shows a toast.
- Calls `GET/PATCH /vendor/profile` (the path is `/vendor/profile`, with no repeated `/api`).

### Slice 4: Products (`/vendor/products`, `/new`, `/:id/edit`)
- List: filters (search, approval status, sort), table with image thumbnail, name and sku, category, price, stock (low-stock chip under 5), approval badge, active flag, actions. Pagination. Rejected rows show the reason on hover or in a details row.
- Form: sections "Basics", "Pricing and stock", "Images", "Merchandising". Drag and drop image upload (multiple, max 8, preview, remove, first is the main image) using `POST /vendor/products/images`. Category select from `/categories`. Client validation mirrors the schema. Sticky bottom action bar with Save and Cancel. After saving show the `requiresApproval` message.
- Create vs edit rules from section 4 (no `sku` on edit, no `isActive` on create).
- Deactivate action with `ConfirmDialog`.

### Slice 5: Orders (`/vendor/orders`, `/:orderId`)
- List: search, status filter, date range, sort, pagination. Each row: order number, customer, number of this vendor's items, subtotal, net, status, date.
- Details: two-column layout. Left: items table with per-item status badge and an "Update status" action. Right: customer and delivery card, earnings summary card (subtotal, commission, net). Status dialog shows only valid next statuses; cancel requires a reason (5+ characters). After success flash the row and update the badges from the response.

### Slice 6: Earnings and payouts (`/vendor/earnings`, `/vendor/payouts`)
- Earnings page: balance cards (Accrued, Pending, Available, Paid) with count-up, filters (type, date range), ledger table (order number link, type chip Sale/Reversal, gross, commission, net, available on). Explain "Available on" with a small tooltip or helper text.
- Payouts page: list with method label, reference, amount, date, note. Empty state explains that payouts are recorded by the NexaMart team.

### Slice 7: Admin, vendors (`/admin/vendors`, `/admin/vendors/:id`)
- Add "Vendors" to the `AdminLayout` nav (icon `Store`), keep the rest untouched.
- List: status tabs (All, Pending, Approved, Suspended, Rejected) with counts if available, search, table (business name, slug, status, commission %, applied date), pagination. A pending badge draws attention.
- Detail: header with the vendor name and status; balance cards; tabs "Overview" and "Ledger". Super-admin-only buttons (Approve, Reject, Suspend/Reinstate, Change commission, Record payout) are **hidden for plain admins**, who see a small note "Only a Super-Admin can change vendor status".

### Slice 8: Admin, vendor actions and payouts (super admin)
- Status dialog (approve, reject, suspend, reinstate) with a required reason of 5 to 1000 characters; refresh the vendor afterwards.
- Commission dialog: percentage input 0 to 100, converted to a fraction, optional reason.
- Record payout dialog: amount (cannot exceed available, show the limit), method select, reference, note; `Idempotency-Key` per section 4; handle 201 vs 200 replay.
- `/admin/payouts`: list across all vendors with filters. Add "Payouts" to the admin nav.

### Slice 9: Admin, product approval
- In the admin products list add an approval badge column and an "Awaiting approval" filter. Add an approval dialog (Approve, or Reject with a required reason of 5 to 1000 characters). Confirm the backend response includes the fields you need (see section 4 note); if not, stop and report.

---

## 6. Quality bar (every slice)

- `npm run lint` and `npm run build` both pass with zero warnings you introduced.
- Visual check at **1440, 1024 and 390 px**. Nothing overflows horizontally; tables scroll inside their card on mobile; touch targets at least 44px.
- Role matrix tested by hand: signed out, customer, vendor, admin, super_admin. Each role sees only what it should, and unauthorised users are redirected, not shown a broken page.
- Error handling for 401, 403, 404, 409, 422/400 and 429 shows the API message in a toast or inline state. No unhandled promise rejections, no console errors.
- Reduced motion verified (nothing animates, final values appear).
- No new dependencies. No changes outside the files each slice lists, apart from the necessary imports and route lines.
- Keep components small, name CSS files per feature (`vendor-layout.css`, `vendor-products.css`, ...), prefix shared classes with `nx-`.

## 7. Known gaps to report, not silently fix

1. No endpoint for an applicant to read their application status (suggest `GET /vendors/me`).
2. Payout account fields exist in the data model but are excluded from the vendor profile response and have no UI; payouts are recorded manually with method and reference only. Do not build payout-account UI.
3. No refund screen; refund API is deferred.
4. The admin dashboard and other admin pages do not know about vendors yet; do not touch them beyond what the slices list.
5. Backend feature flags (environment variables in the backend `.env`) control the vendor features. For end-to-end testing the developer must set `FEATURE_VENDOR_SELF_SERVICE=true` (default false; without it every `/vendor/*` call returns 404). `FEATURE_VENDOR_PUBLIC_VISIBILITY` (default false) makes the storefront show only approved products of approved vendors; keep it off until the legacy migration is done. `FEATURE_VENDOR_DEFAULT_ASSIGNMENT` (default true) assigns admin-created products to the legacy vendor. Tell the developer which flags you need before testing each slice.
