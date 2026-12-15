import { useState } from "react";
import { Link } from "react-router-dom";
import {
  BadgeDollarSign,
  Eye,
  Plus,
  ReceiptText,
  ShoppingBag,
} from "lucide-react";

import {
  ConfirmDialog,
  EmptyState,
  ErrorState,
  FilterBar,
  PageHeader,
  Pagination,
  Skeleton,
  StatCard,
  StatusBadge,
} from "../../../components/ui";
import { formatCurrency } from "../../../lib/formatCurrency";

import "./vendor-showcase.css";

const SAMPLE_ROWS = [
  {
    id: "1",
    orderNumber: "NX-10428",
    customer: "Ali Khan",
    total: 12450,
    status: "shipped",
    date: "11 Dec 2026",
  },
  {
    id: "2",
    orderNumber: "NX-10421",
    customer: "Sara Ahmed",
    total: 8300,
    status: "partially_delivered",
    date: "10 Dec 2026",
  },
  {
    id: "3",
    orderNumber: "NX-10412",
    customer: "Usman Tariq",
    total: 27900,
    status: "delivered",
    date: "09 Dec 2026",
  },
  {
    id: "4",
    orderNumber: "NX-10404",
    customer: "Fatima Noor",
    total: 4200,
    status: "pending",
    date: "08 Dec 2026",
  },
];

const STATUS_SAMPLES = [
  "pending",
  "confirmed",
  "shipped",
  "partially_delivered",
  "delivered",
  "approved",
  "rejected",
  "suspended",
];

const VENDOR_STATUS_OPTIONS = [
  { value: "", label: "All statuses" },
  { value: "approved", label: "Approved" },
  { value: "pending", label: "Pending" },
  { value: "suspended", label: "Suspended" },
];

const FILTER_PAGINATION = {
  page: 2,
  pages: 5,
  total: 42,
  hasNextPage: true,
  hasPreviousPage: true,
};

const VendorShowcasePage = () => {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(2);
  const [dialogOpen, setDialogOpen] = useState(false);

  const hasActiveFilters = Boolean(search || status);

  return (
    <main className="nx-page">
      <PageHeader
        eyebrow="Vendor workspace"
        title="Design foundation"
        subtitle="A live reference for the shared building blocks used across the vendor portal and the new admin screens."
        actions={
          <>
            <Link to="/" className="nx-btn nx-btn--ghost">
              Back to store
            </Link>
            <button
              type="button"
              className="nx-btn nx-btn--primary"
              onClick={() => setDialogOpen(true)}
            >
              <Plus size={16} />
              Open dialog
            </button>
          </>
        }
      />

      <section className="showcase-section">
        <div className="nx-section-header">
          <div>
            <span className="nx-eyebrow">Overview</span>
            <h2 className="nx-section-title">Stat cards</h2>
          </div>
        </div>

        <div className="nx-grid nx-grid--stats">
          <StatCard
            label="Net earnings"
            value={182450}
            hint="After commission and reversals"
            icon={BadgeDollarSign}
            format="currency"
            index={0}
          />
          <StatCard
            label="Gross sales"
            value={264300}
            hint="Delivered and in-flight items"
            icon={ReceiptText}
            format="currency"
            index={1}
          />
          <StatCard
            label="Commission"
            value={21}
            hint="Effective commission rate"
            icon={ShoppingBag}
            format="percent"
            index={2}
          />
          <StatCard
            label="Delivered items"
            value={148}
            hint="Across 96 orders"
            icon={Eye}
            index={3}
          />
        </div>
      </section>

      <section className="showcase-section">
        <div className="nx-section-header">
          <div>
            <span className="nx-eyebrow">States</span>
            <h2 className="nx-section-title">Badges, skeletons and empty states</h2>
          </div>
        </div>

        <div className="showcase-grid">
          <div className="nx-card">
            <h3 className="showcase-card__title">Status badges</h3>
            <div className="showcase-badges">
              {STATUS_SAMPLES.map((statusName) => (
                <StatusBadge key={statusName} status={statusName} />
              ))}
            </div>
          </div>

          <div className="nx-card">
            <h3 className="showcase-card__title">Skeletons</h3>
            <div className="showcase-skeletons" aria-hidden="true">
              <Skeleton variant="title" />
              <Skeleton lines={3} />
              <div className="showcase-skeletons__row">
                <Skeleton variant="avatar" />
                <Skeleton width="55%" />
              </div>
            </div>
          </div>

          <div className="nx-card nx-card--interactive">
            <EmptyState
              title="No payouts yet"
              description="Payouts are recorded by the NexaMart team. Once one is issued it will appear here."
            />
          </div>

          <div className="nx-card">
            <ErrorState
              title="We could not load your balance"
              message="The vendor workspace is not enabled yet. Please contact the NexaMart team."
              onRetry={() => {}}
            />
          </div>
        </div>
      </section>

      <section className="showcase-section">
        <div className="nx-section-header">
          <div>
            <span className="nx-eyebrow">Data</span>
            <h2 className="nx-section-title">Filters, table and pagination</h2>
          </div>
        </div>

        <FilterBar
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search by order number or customer"
          searchLabel="Search orders"
          selects={[
            {
              key: "status",
              label: "Status",
              value: status,
              options: VENDOR_STATUS_OPTIONS,
            },
          ]}
          onSelectChange={(key, value) => {
            if (key === "status") setStatus(value);
          }}
          fromDate=""
          toDate=""
          onDateChange={() => {}}
          hasActiveFilters={hasActiveFilters}
          onClear={() => {
            setSearch("");
            setStatus("");
          }}
        />

        <div className="nx-table-wrap showcase-table">
          <table className="nx-table">
            <thead>
              <tr>
                <th>Order</th>
                <th>Customer</th>
                <th className="is-numeric">Total</th>
                <th>Status</th>
                <th>Date</th>
              </tr>
            </thead>
            <tbody>
              {SAMPLE_ROWS.map((row, index) => (
                <tr
                  key={row.id}
                  className="nx-reveal"
                  style={{ "--i": index }}
                >
                  <td className="is-strong">{row.orderNumber}</td>
                  <td>{row.customer}</td>
                  <td className="is-numeric">{formatCurrency(row.total)}</td>
                  <td>
                    <StatusBadge status={row.status} size="sm" />
                  </td>
                  <td>{row.date}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <Pagination
            pagination={{ ...FILTER_PAGINATION, page }}
            onChange={setPage}
          />
        </div>
      </section>

      <ConfirmDialog
        isOpen={dialogOpen}
        title="Send product for review?"
        description="The listing stays live and your changes are applied after the NexaMart team approves them."
        confirmLabel="Send for review"
        onConfirm={() => setDialogOpen(false)}
        onClose={() => setDialogOpen(false)}
      />
    </main>
  );
};

export default VendorShowcasePage;
