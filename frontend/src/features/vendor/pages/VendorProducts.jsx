import { useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Eye,
  ImageOff,
  Info,
  Layers,
  Pencil,
  Plus,
  RefreshCw,
  Store,
  Trash2,
  X,
} from "lucide-react";

import {
  ConfirmDialog,
  EmptyState,
  ErrorState,
  FilterBar,
  PageHeader,
  Pagination,
  Skeleton,
  StatusBadge,
} from "../../../components/ui";
import { getApiErrorMessage } from "../../../lib/apiErrors";
import { formatCurrency } from "../../../lib/formatCurrency";
import useVendorProducts, {
  PRODUCT_SORT_OPTIONS,
  PRODUCT_STATUS_OPTIONS,
} from "../hooks/useVendorProducts";
import vendorService from "../services/vendorService";

import "./vendor-products.css";

const NUMBER_FORMATTER = new Intl.NumberFormat("en-PK");

const formatNumber = (value) =>
  NUMBER_FORMATTER.format(Number(value) || 0);

const StockCell = ({ stock }) => {
  const value = Number(stock) || 0;

  if (value === 0) {
    return (
      <span className="vendor-products__stock vendor-products__stock--out">
        Out of stock
      </span>
    );
  }

  if (value < 5) {
    return (
      <span className="vendor-products__stock vendor-products__stock--low">
        {formatNumber(value)} left
      </span>
    );
  }

  return <span className="vendor-products__stock">{formatNumber(value)}</span>;
};

const ProductThumb = ({ product }) => {
  const [failed, setFailed] = useState(false);

  if (!product.image || failed) {
    return (
      <span
        className="vendor-products__thumb vendor-products__thumb--empty"
        aria-hidden="true"
      >
        <ImageOff size={17} />
      </span>
    );
  }

  return (
    <img
      className="vendor-products__thumb"
      src={product.image}
      alt=""
      loading="lazy"
      onError={() => setFailed(true)}
    />
  );
};

const VendorProducts = () => {
  const location = useLocation();
  const {
    products,
    pagination,
    isLoading,
    error,
    notEnabled,
    categories,
    filters,
    updateFilters,
    clearFilters,
    setPage,
    refresh,
    replaceProduct,
  } = useVendorProducts();

  const [flash, setFlash] = useState(location.state?.flash ?? null);
  const [confirmProduct, setConfirmProduct] = useState(null);
  const [isDeactivating, setIsDeactivating] = useState(false);

  const hasActiveFilters =
    Boolean(filters.search) ||
    filters.status !== "all" ||
    Boolean(filters.category) ||
    filters.sort !== "newest";

  const categoryOptions = useMemo(
    () => [
      { value: "", label: "All categories" },
      ...categories.map((category) => ({
        value: category._id,
        label: category.name,
      })),
    ],
    [categories]
  );

  const handleDeactivate = async () => {
    if (!confirmProduct || isDeactivating) return;

    setIsDeactivating(true);

    try {
      const product = await vendorService.deleteProduct(confirmProduct._id);

      if (product?._id) {
        replaceProduct(product);
      } else {
        refresh();
      }

      toast.success("Product deactivated. It is hidden from the storefront.");
      setConfirmProduct(null);
    } catch (requestError) {
      toast.error(
        getApiErrorMessage(requestError, "We couldn't deactivate this product.")
      );
    } finally {
      setIsDeactivating(false);
    }
  };

  if (notEnabled) {
    return (
      <div className="nx-page">
        <PageHeader
          eyebrow="Catalogue"
          title="Products"
          subtitle="Your storefront catalogue lives here."
        />

        <div className="vendor-products__notice">
          <span className="vendor-products__notice-icon">
            <Store size={22} />
          </span>

          <div>
            <h2>Vendor self-service is not enabled yet</h2>
            <p>
              The marketplace team has not switched on the vendor workspace for
              this environment, so your catalogue cannot be loaded right now.
              Nothing has changed on your account.
            </p>

            <button type="button" className="nx-btn nx-btn--gold" onClick={refresh}>
              Try again
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="nx-page vendor-products">
      <PageHeader
        eyebrow="Catalogue"
        title="Products"
        subtitle="Curate pricing, stock and presentation. Everything here is yours alone."
        actions={
          <>
            <button
              type="button"
              className="nx-btn nx-btn--ghost"
              onClick={refresh}
              disabled={isLoading}
            >
              <RefreshCw
                size={16}
                className={isLoading ? "vendor-products__spin" : ""}
              />
              Refresh
            </button>

            <Link to="/vendor/products/new" className="nx-btn nx-btn--gold">
              <Plus size={17} />
              Add product
            </Link>
          </>
        }
      />

      {flash && (
        <div
          className={`vendor-products__flash vendor-products__flash--${
            flash.tone === "warning" ? "warning" : "success"
          }`}
          role="status"
        >
          <span className="vendor-products__flash-icon" aria-hidden="true">
            {flash.tone === "warning" ? (
              <Info size={17} />
            ) : (
              <CheckCircle2 size={17} />
            )}
          </span>

          <p>{flash.message}</p>

          <button
            type="button"
            className="vendor-products__flash-close"
            onClick={() => setFlash(null)}
            aria-label="Dismiss message"
          >
            <X size={15} />
          </button>
        </div>
      )}

      <FilterBar
        searchValue={filters.search}
        onSearchChange={(value) => updateFilters({ search: value.trim() })}
        searchPlaceholder="Search by product name or SKU"
        searchLabel="Search products"
        selects={[
          {
            key: "status",
            label: "Approval",
            value: filters.status,
            options: PRODUCT_STATUS_OPTIONS,
          },
          ...(categoryOptions.length > 1
            ? [
                {
                  key: "category",
                  label: "Category",
                  value: filters.category,
                  options: categoryOptions,
                },
              ]
            : []),
          {
            key: "sort",
            label: "Sort",
            value: filters.sort,
            options: PRODUCT_SORT_OPTIONS,
          },
        ]}
        onSelectChange={(key, value) => updateFilters({ [key]: value })}
        onClear={clearFilters}
        hasActiveFilters={hasActiveFilters}
      />

      {error ? (
        <ErrorState
          title="We couldn't load your catalogue"
          message={error}
          onRetry={refresh}
        />
      ) : (
        <section
          className="nx-card vendor-products__panel"
          aria-label="Product catalogue"
        >
          <header className="vendor-products__panel-head">
            <div>
              <h2 className="nx-card__title">
                {hasActiveFilters ? "Matching products" : "All products"}
              </h2>
              <p className="nx-card__hint">
                {isLoading
                  ? "Loading your catalogue…"
                  : `${formatNumber(pagination?.total)} ${
                      pagination?.total === 1 ? "product" : "products"
                    } in this view`}
              </p>
            </div>

            <span className="vendor-products__panel-icon" aria-hidden="true">
              <Layers size={18} />
            </span>
          </header>

          {isLoading ? (
            <div className="vendor-products__skeletons" aria-hidden="true">
              {Array.from({ length: 6 }, (_, index) => (
                <div className="vendor-products__skeleton-row" key={index}>
                  <Skeleton variant="rect" width="46px" height="46px" />
                  <div className="vendor-products__skeleton-lines">
                    <Skeleton variant="text" width="46%" height="12px" />
                    <Skeleton variant="text" width="28%" height="9px" />
                  </div>
                  <Skeleton variant="text" width="80px" />
                  <Skeleton variant="rect" width="72px" height="22px" />
                </div>
              ))}
            </div>
          ) : products.length === 0 ? (
            hasActiveFilters ? (
              <EmptyState
                icon={Layers}
                title="No products match these filters"
                description="Try a different search or approval state, or clear the filters to see the whole catalogue."
                action={
                  <button
                    type="button"
                    className="nx-btn nx-btn--ghost"
                    onClick={clearFilters}
                  >
                    Clear filters
                  </button>
                }
              />
            ) : (
              <EmptyState
                icon={Store}
                title="Your catalogue is waiting"
                description="Add your first product to open the doors. New listings are reviewed by the NexaMart team before they reach the storefront."
                action={
                  <Link
                    to="/vendor/products/new"
                    className="nx-btn nx-btn--gold"
                  >
                    <Plus size={16} />
                    Add your first product
                  </Link>
                }
              />
            )
          ) : (
            <div className="nx-table-wrap vendor-products__table-wrap">
              <table className="nx-table vendor-products__table">
                <thead>
                  <tr>
                    <th scope="col">Product</th>
                    <th scope="col">Category</th>
                    <th scope="col" className="is-numeric">
                      Price
                    </th>
                    <th scope="col" className="is-numeric">
                      Stock
                    </th>
                    <th scope="col">Approval</th>
                    <th scope="col">Visibility</th>
                    <th scope="col">
                      <span className="vendor-products__sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>

                <tbody>
                  {products.map((product) => {
                    const isRejected = product.approvalStatus === "rejected";
                    const isPending = product.approvalStatus === "pending";

                    return [
                      <tr key={product._id}>
                        <td>
                          <div className="vendor-products__product-cell">
                            <ProductThumb product={product} />

                            <div className="vendor-products__product-text">
                              <span className="vendor-products__product-name">
                                {product.name}
                              </span>
                              <span className="vendor-products__product-sku">
                                {product.sku}
                              </span>
                            </div>
                          </div>
                        </td>

                        <td>
                          <span className="vendor-products__category">
                            {product.category || "—"}
                          </span>
                        </td>

                        <td className="is-numeric">
                          <span className="vendor-products__price">
                            {formatCurrency(product.price)}
                          </span>

                          {product.compareAtPrice ? (
                            <span className="vendor-products__compare">
                              {formatCurrency(product.compareAtPrice)}
                            </span>
                          ) : null}
                        </td>

                        <td className="is-numeric">
                          <StockCell stock={product.stock} />
                        </td>

                        <td>
                          <div className="vendor-products__badges">
                            <StatusBadge
                              status={product.approvalStatus}
                              size="sm"
                            />

                            {isPending && product.pendingRevision ? (
                              <span
                                className="vendor-products__revision"
                                title="An edit is awaiting review; your live listing is unchanged"
                              >
                                Revision in review
                              </span>
                            ) : null}
                          </div>
                        </td>

                        <td>
                          <span
                            className={`vendor-products__visibility ${
                              product.isActive
                                ? "is-active"
                                : "is-inactive"
                            }`}
                          >
                            <span aria-hidden="true" />
                            {product.isActive ? "Live" : "Inactive"}
                          </span>
                        </td>

                        <td>
                          <div className="vendor-products__actions">
                            <Link
                              to={`/vendor/products/${product._id}/edit`}
                              className="vendor-products__action"
                              aria-label={`Edit ${product.name}`}
                            >
                              <Pencil size={15} />
                              <span>Edit</span>
                            </Link>

                            {product.isActive ? (
                              <button
                                type="button"
                                className="vendor-products__action vendor-products__action--danger"
                                onClick={() => setConfirmProduct(product)}
                                aria-label={`Deactivate ${product.name}`}
                              >
                                <Trash2 size={15} />
                                <span>Deactivate</span>
                              </button>
                            ) : (
                              <span className="vendor-products__action-hint">
                                <Eye size={14} />
                                Hidden
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>,

                      isRejected ? (
                        <tr
                          className="vendor-products__reason-row"
                          key={`${product._id}-reason`}
                        >
                          <td colSpan={7}>
                            <div className="vendor-products__reason">
                              <AlertTriangle size={15} aria-hidden="true" />
                              <div>
                                <strong>Rejected by the NexaMart team</strong>
                                <p>
                                  {product.reviewReason ||
                                    "No reason was recorded. Edit the listing and resubmit it for review."}
                                </p>
                              </div>

                              <Link
                                to={`/vendor/products/${product._id}/edit`}
                                className="vendor-products__reason-link"
                              >
                                Revise listing
                                <ArrowUpRight size={14} />
                              </Link>
                            </div>
                          </td>
                        </tr>
                      ) : null,
                    ];
                  })}
                </tbody>
              </table>
            </div>
          )}

          {!isLoading && products.length > 0 && (
            <Pagination pagination={pagination} onChange={setPage} />
          )}
        </section>
      )}

      <ConfirmDialog
        isOpen={Boolean(confirmProduct)}
        title="Deactivate this product?"
        description={
          confirmProduct
            ? `"${confirmProduct.name}" will be hidden from the storefront immediately. Existing orders are not affected, and you can bring it back later from the edit page.`
            : ""
        }
        confirmLabel="Deactivate product"
        cancelLabel="Keep it live"
        tone="danger"
        isSubmitting={isDeactivating}
        onConfirm={handleDeactivate}
        onClose={() => {
          if (!isDeactivating) setConfirmProduct(null);
        }}
      />
    </div>
  );
};

export default VendorProducts;
