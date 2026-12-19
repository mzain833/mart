import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import {
  ArrowUpRight,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
} from "lucide-react";

import {
  EmptyState,
  ErrorState,
  Modal,
  PageHeader,
  Pagination,
  Skeleton,
  StatusBadge,
} from "../../../components/ui";
import { formatCurrency } from "../../../lib/formatCurrency";
import { getApiErrorMessage } from "../../../lib/apiErrors";
import { formatOrderDate } from "../../orders/utils/orderUtils";
import adminOrderService from "../services/adminOrderService";

import "./admin-returns.css";

const STATUS_OPTIONS = [
  ["all", "All statuses"],
  ["pending", "Pending review"],
  ["refunded", "Refunded"],
  ["rejected", "Rejected"],
  ["cancelled", "Cancelled"],
];

const RETURN_STATUS_LABELS = {
  pending: "Pending review",
  refunded: "Refunded",
  rejected: "Rejected",
  cancelled: "Cancelled",
};

const formatDate = (value) => {
  if (!value) return "-";

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? "-" : formatOrderDate(date);
};

const AdminReturns = () => {
  const [returns, setReturns] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("all");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);
  const [decision, setDecision] = useState(null);
  const [note, setNote] = useState("");
  const [restock, setRestock] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      setIsLoading(true);
      setError("");

      try {
        const result = await adminOrderService.getReturns(
          {
            status: status === "all" ? undefined : status,
            search: search || undefined,
            page,
            limit: 12,
          },
          { signal: controller.signal }
        );

        if (controller.signal.aborted) return;

        setReturns(result?.returns || []);
        setPagination(result?.pagination || null);
      } catch (requestError) {
        if (controller.signal.aborted) return;

        setError(
          getApiErrorMessage(
            requestError,
            "We couldn't load return requests."
          )
        );
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    }

    load();

    return () => controller.abort();
  }, [status, search, page, refreshKey]);

  const refresh = useCallback(() => {
    setRefreshKey((key) => key + 1);
  }, []);

  const changeStatus = (nextStatus) => {
    setStatus(nextStatus);
    setPage(1);
  };

  const submitSearch = (event) => {
    event.preventDefault();
    setSearch(searchInput.trim());
    setPage(1);
  };

  const openDecision = (type, request) => {
    setDecision({ type, request });
    setNote("");
    setRestock(true);
  };

  const closeDecision = () => {
    if (actionLoading) return;
    setDecision(null);
    setNote("");
  };

  const handleConfirm = async (event) => {
    event.preventDefault();

    if (!decision || actionLoading) return;

    const trimmedNote = note.trim();
    const requiresReason = decision.type === "reject";

    if (requiresReason && (trimmedNote.length < 5 || trimmedNote.length > 500)) {
      return;
    }

    setActionLoading(true);

    try {
      if (decision.type === "approve") {
        await adminOrderService.approveReturn(decision.request._id, {
          note: trimmedNote,
          restock,
        });
        toast.success("Return approved and refund recorded.");
      } else {
        await adminOrderService.rejectReturn(
          decision.request._id,
          trimmedNote
        );
        toast.success("Return request rejected.");
      }

      setDecision(null);
      setNote("");
      refresh();
    } catch (requestError) {
      toast.error(
        getApiErrorMessage(requestError, "The action could not be completed.")
      );
    } finally {
      setActionLoading(false);
    }
  };

  const total = pagination?.total ?? 0;

  return (
    <div className="nx-page admin-returns">
      <PageHeader
        eyebrow="Order care"
        title="Returns & refunds"
        subtitle="Review customer return requests, approve full item refunds and keep the vendor ledger aligned."
        actions={
          <button
            type="button"
            className="nx-btn nx-btn--ghost"
            onClick={refresh}
            disabled={isLoading}
          >
            <RefreshCw size={16} aria-hidden="true" />
            Refresh
          </button>
        }
      />

      <aside className="admin-returns__explainer">
        <span className="admin-returns__explainer-icon" aria-hidden="true">
          <ShieldCheck size={18} />
        </span>

        <div>
          <strong>Approval refunds the full item line value</strong>
          <p>
            Approving a request records an immutable refund against the order
            item and appends a reversal to the vendor earnings ledger. Rejected
            requests stay on record for audit.
          </p>
        </div>
      </aside>

      <div className="admin-returns__filters">
        <div className="admin-returns__status-tabs" role="tablist" aria-label="Return status filter">
          {STATUS_OPTIONS.map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={status === value}
              className={`admin-returns__tab ${
                status === value ? "is-active" : ""
              }`}
              onClick={() => changeStatus(value)}
            >
              {label}
            </button>
          ))}
        </div>

        <form className="admin-returns__search" onSubmit={submitSearch}>
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Search order, product or SKU"
            aria-label="Search return requests"
          />
          <button type="submit" className="nx-btn nx-btn--primary nx-btn--sm">
            Search
          </button>
        </form>
      </div>

      {error ? (
        <ErrorState
          title="We couldn't load return requests"
          message={error}
          onRetry={refresh}
        />
      ) : (
        <section className="nx-card admin-returns__panel">
          <header className="admin-returns__panel-head">
            <div>
              <h2 className="nx-card__title">Return requests</h2>
              <p className="nx-card__hint" aria-live="polite">
                {isLoading
                  ? "Loading return requests."
                  : `${total} ${total === 1 ? "request" : "requests"} in this view`}
              </p>
            </div>

            <span className="admin-returns__panel-icon" aria-hidden="true">
              <RotateCcw size={18} />
            </span>
          </header>

          {isLoading ? (
            <div className="admin-returns__skeletons" aria-hidden="true">
              {Array.from({ length: 4 }, (_, index) => (
                <Skeleton key={index} variant="rect" height="52px" />
              ))}
            </div>
          ) : returns.length === 0 ? (
            <EmptyState
              icon={RotateCcw}
              title="No return requests found"
              description="When customers request a return for a delivered item, it will appear here for review."
            />
          ) : (
            <>
              <div className="nx-table-wrap">
                <table className="nx-table">
                  <thead>
                    <tr>
                      <th>Order</th>
                      <th>Product</th>
                      <th>Reason</th>
                      <th>Amount</th>
                      <th>Status</th>
                      <th>Requested</th>
                      <th>Action</th>
                    </tr>
                  </thead>

                  <tbody>
                    {returns.map((request) => (
                      <tr key={request._id}>
                        <td>
                          <Link
                            to={`/admin/orders/${request.orderId}`}
                            className="admin-returns__order-link"
                          >
                            {request.orderNumber}
                            <ArrowUpRight size={13} aria-hidden="true" />
                          </Link>
                          <span className="admin-returns__sub">
                            {request.source === "admin"
                              ? "Admin initiated"
                              : "Customer request"}
                          </span>
                        </td>

                        <td>
                          <strong className="admin-returns__product">
                            {request.product?.name || "Product"}
                          </strong>
                          <span className="admin-returns__sub">
                            {request.product?.sku} · Qty {request.quantity}
                          </span>
                        </td>

                        <td className="admin-returns__reason">
                          {request.reason}
                        </td>

                        <td>
                          <strong>
                            {formatCurrency(
                              request.status === "refunded"
                                ? request.refundAmount
                                : request.amount
                            )}
                          </strong>
                          {request.status === "refunded" && (
                            <span className="admin-returns__sub">
                              Refunded
                            </span>
                          )}
                        </td>

                        <td>
                          <StatusBadge
                            status={request.status}
                            label={
                              RETURN_STATUS_LABELS[request.status] ||
                              request.status
                            }
                            size="sm"
                          />
                        </td>

                        <td>{formatDate(request.createdAt)}</td>

                        <td>
                          {request.status === "pending" ? (
                            <div className="admin-returns__actions">
                              <button
                                type="button"
                                className="nx-btn nx-btn--primary nx-btn--sm"
                                onClick={() =>
                                  openDecision("approve", request)
                                }
                              >
                                Approve
                              </button>

                              <button
                                type="button"
                                className="nx-btn nx-btn--danger nx-btn--sm"
                                onClick={() =>
                                  openDecision("reject", request)
                                }
                              >
                                Reject
                              </button>
                            </div>
                          ) : (
                            <span className="admin-returns__sub">Final</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {pagination && pagination.pages > 1 && (
                <Pagination
                  pagination={pagination}
                  onChange={setPage}
                />
              )}
            </>
          )}
        </section>
      )}

      <Modal
        isOpen={Boolean(decision)}
        onClose={closeDecision}
        title={
          decision?.type === "approve"
            ? "Approve return & refund"
            : "Reject return request"
        }
      >
        {decision && (
          <form className="admin-returns__decision" onSubmit={handleConfirm}>
            <p className="admin-returns__decision-copy">
              {decision.type === "approve"
                ? `Refund ${formatCurrency(decision.request.amount)} for ${
                    decision.request.product?.name || "this item"
                  }? This records the refund and reverses vendor earnings.`
                : `Reject the return request for ${
                    decision.request.product?.name || "this item"
                  }? The customer will see your reason.`}
            </p>

            <label
              className="admin-returns__label"
              htmlFor="admin-return-note"
            >
              {decision.type === "approve"
                ? "Decision note (optional)"
                : "Rejection reason"}
            </label>

            <textarea
              id="admin-return-note"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              rows={4}
              maxLength={500}
              required={decision.type === "reject"}
              placeholder={
                decision.type === "approve"
                  ? "Optional internal note..."
                  : "Explain why the return is being rejected..."
              }
              disabled={actionLoading}
            />

            {decision.type === "approve" && (
              <label className="admin-returns__checkbox">
                <input
                  type="checkbox"
                  checked={restock}
                  onChange={(event) => setRestock(event.target.checked)}
                  disabled={actionLoading}
                />
                Restock the returned item quantity
              </label>
            )}

            <div className="admin-returns__decision-actions">
              <button
                type="button"
                className="nx-btn nx-btn--ghost"
                onClick={closeDecision}
                disabled={actionLoading}
              >
                Cancel
              </button>

              <button
                type="submit"
                className={
                  decision.type === "approve"
                    ? "nx-btn nx-btn--primary"
                    : "nx-btn nx-btn--danger"
                }
                disabled={
                  actionLoading ||
                  (decision.type === "reject" &&
                    (note.trim().length < 5 ||
                      note.trim().length > 500))
                }
              >
                {actionLoading
                  ? "Working..."
                  : decision.type === "approve"
                    ? "Approve & refund"
                    : "Reject request"}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};

export default AdminReturns;
