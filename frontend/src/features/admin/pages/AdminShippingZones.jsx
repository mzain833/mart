
import { useCallback, useEffect, useState } from "react";
import {
  Plus,
  Search,
  RefreshCw,
  Pencil,
  MapPin,
  Truck,
  X,
  Check,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

import adminShippingService from "../services/adminShippingService";

import "./admin-shipping.css";

const INITIAL_FORM = {
  name: "",
  city: "",
  province: "",
  area: "",
  deliveryFee: "",
};

const formatCurrency = (amount) =>
  new Intl.NumberFormat("en-PK", {
    style: "currency",
    currency: "PKR",
    maximumFractionDigits: 0,
  }).format(amount);

const getErrorMessage = (error) =>
  error.response?.data?.message ||
  error.message ||
  "Something went wrong. Please try again.";

const AdminShippingZones = () => {
  const [zones, setZones] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    totalPages: 1,
    total: 0,
  });

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [actionId, setActionId] = useState("");

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingZone, setEditingZone] = useState(null);
  const [form, setForm] = useState(INITIAL_FORM);
  const [formError, setFormError] = useState("");

  const loadZones = useCallback(async (signal) => {
    setLoading(true);
    setError("");

    try {
      const result = await adminShippingService.getZones(
        {
          page,
          limit: 12,
          search: search.trim() || undefined,
          status: status || undefined,
          sort: "newest",
        },
        { signal }
      );

      if (signal?.aborted) return;

      setZones(result.zones || []);
      setPagination(
        result.pagination || {
          page: 1,
          totalPages: 1,
          total: 0,
        }
      );
    } catch (requestError) {
      if (!signal?.aborted) {
        setError(getErrorMessage(requestError));
      }
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, [page, search, status]);

  useEffect(() => {
    const controller = new AbortController();

    const timeoutId = setTimeout(() => {
      loadZones(controller.signal);
    }, 250);

    return () => {
      clearTimeout(timeoutId);
      controller.abort();
    };
  }, [loadZones]);

  const openCreateModal = () => {
    setEditingZone(null);
    setForm({ ...INITIAL_FORM });
    setFormError("");
    setModalOpen(true);
  };

  const openEditModal = (zone) => {
    setEditingZone(zone);

    setForm({
      name: zone.name,
      city: zone.city,
      province: zone.province,
      area: zone.area,
      deliveryFee: String(zone.deliveryFee),
    });

    setFormError("");
    setModalOpen(true);
  };

  const closeModal = () => {
    if (saving) return;

    setModalOpen(false);
    setEditingZone(null);
    setForm({ ...INITIAL_FORM });
    setFormError("");
  };

  const handleFormChange = (event) => {
    const { name, value } = event.target;

    setForm((previous) => ({
      ...previous,
      [name]: value,
    }));

    setFormError("");
  };

  const handleSave = async (event) => {
    event.preventDefault();

    if (saving) return;

    const deliveryFee = Number(form.deliveryFee);

    if (
      !Number.isSafeInteger(deliveryFee) ||
      deliveryFee < 0 ||
      deliveryFee > 1000000
    ) {
      setFormError("Valid delivery fee enter karein.");
      return;
    }

    const payload = {
      name: form.name.trim(),
      city: form.city.trim(),
      province: form.province.trim(),
      area: form.area.trim(),
      deliveryFee,
    };

    if (
      !payload.name ||
      !payload.city ||
      !payload.province ||
      !payload.area
    ) {
      setFormError("Tamam required fields fill karein.");
      return;
    }

    setSaving(true);
    setFormError("");
    setSuccess("");

    try {
      if (editingZone) {
        await adminShippingService.updateZone(
          editingZone._id,
          payload
        );

        setSuccess("Shipping zone successfully updated.");
      } else {
        await adminShippingService.createZone(payload);

        setSuccess("Shipping zone successfully created.");
      }

      setModalOpen(false);
      setEditingZone(null);
      setForm({ ...INITIAL_FORM });
      await loadZones();
    } catch (requestError) {
      setFormError(getErrorMessage(requestError));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (zone) => {
    if (actionId) return;

    setActionId(zone._id);
    setError("");
    setSuccess("");

    try {
      if (zone.isActive) {
        await adminShippingService.deactivateZone(zone._id);
        setSuccess("Shipping zone deactivated.");
      } else {
        await adminShippingService.activateZone(zone._id);
        setSuccess("Shipping zone activated.");
      }

      await loadZones();
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setActionId("");
    }
  };

  return (
    <section className="shipping-admin">
      <header className="shipping-admin__header">
        <div>
          <span className="shipping-admin__eyebrow">
            COMMERCE CONFIGURATION
          </span>

          <h1>Shipping Zones</h1>

          <p>
            Manage delivery coverage, service availability and
            location-based charges.
          </p>
        </div>

        <button
          type="button"
          className="shipping-admin__primary-button"
          onClick={openCreateModal}
        >
          <Plus size={18} />
          Add Shipping Zone
        </button>
      </header>

      <div className="shipping-admin__stats">
        <article className="shipping-admin__stat">
          <span className="shipping-admin__stat-icon">
            <MapPin size={19} />
          </span>
          <div>
            <span>Total Zones</span>
            <strong>{pagination.total}</strong>
          </div>
        </article>

        <article className="shipping-admin__stat">
          <span className="shipping-admin__stat-icon">
            <Truck size={19} />
          </span>
          <div>
            <span>Loaded Zones</span>
            <strong>{zones.length}</strong>
          </div>
        </article>
      </div>

      <div className="shipping-admin__toolbar">
        <label className="shipping-admin__search">
          <Search size={18} />
          <input
            type="search"
            value={search}
            placeholder="Search zones, cities or areas..."
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
          />
        </label>

        <select
          className="shipping-admin__select"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value);
            setPage(1);
          }}
          aria-label="Filter by status"
        >
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>

        <button
          type="button"
          className="shipping-admin__refresh"
          onClick={() => loadZones()}
          disabled={loading}
          aria-label="Refresh shipping zones"
        >
          <RefreshCw size={17} />
        </button>
      </div>

      {error && (
        <div className="shipping-admin__alert shipping-admin__alert--error">
          {error}
        </div>
      )}

      {success && (
        <div className="shipping-admin__alert shipping-admin__alert--success">
          {success}
        </div>
      )}

      <div className="shipping-admin__table-card">
        <div className="shipping-admin__table-heading">
          <div>
            <h2>Delivery Coverage</h2>
            <p>Location-based delivery configuration</p>
          </div>

          <span>{pagination.total} records</span>
        </div>

        <div className="shipping-admin__table-scroll">
          <table className="shipping-admin__table">
            <thead>
              <tr>
                <th>Zone</th>
                <th>Location</th>
                <th>Delivery Fee</th>
                <th>Status</th>
                <th className="shipping-admin__actions-heading">
                  Actions
                </th>
              </tr>
            </thead>

            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="5" className="shipping-admin__empty">
                    Loading shipping zones...
                  </td>
                </tr>
              ) : zones.length === 0 ? (
                <tr>
                  <td colSpan="5" className="shipping-admin__empty">
                    No shipping zones found. Add your first delivery zone.
                  </td>
                </tr>
              ) : (
                zones.map((zone) => (
                  <tr key={zone._id}>
                    <td>
                      <strong>{zone.name}</strong>
                    </td>

                    <td>
                      <div className="shipping-admin__location">
                        <strong>{zone.area}</strong>
                        <span>
                          {zone.city}, {zone.province}
                        </span>
                      </div>
                    </td>

                    <td className="shipping-admin__fee">
                      {formatCurrency(zone.deliveryFee)}
                    </td>

                    <td>
                      <span
                        className={`shipping-admin__status ${
                          zone.isActive
                            ? "is-active"
                            : "is-inactive"
                        }`}
                      >
                        {zone.isActive ? "Active" : "Inactive"}
                      </span>
                    </td>

                    <td>
                      <div className="shipping-admin__row-actions">
                        <button
                          type="button"
                          onClick={() => openEditModal(zone)}
                          aria-label={`Edit ${zone.name}`}
                          title="Edit zone"
                        >
                          <Pencil size={16} />
                        </button>

                        <button
                          type="button"
                          onClick={() => handleToggleStatus(zone)}
                          disabled={actionId === zone._id}
                          aria-label={
                            zone.isActive
                              ? `Deactivate ${zone.name}`
                              : `Activate ${zone.name}`
                          }
                          title={
                            zone.isActive ? "Deactivate" : "Activate"
                          }
                        >
                          {zone.isActive ? (
                            <X size={17} />
                          ) : (
                            <Check size={17} />
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <footer className="shipping-admin__pagination">
          <span>
            Page {pagination.page || page} of{" "}
            {Math.max(1, pagination.totalPages || 1)}
          </span>

          <div>
            <button
              type="button"
              disabled={loading || page <= 1}
              onClick={() => setPage((current) => current - 1)}
              aria-label="Previous page"
            >
              <ChevronLeft size={18} />
            </button>

            <button
              type="button"
              disabled={
                loading ||
                page >= (pagination.totalPages || 1)
              }
              onClick={() => setPage((current) => current + 1)}
              aria-label="Next page"
            >
              <ChevronRight size={18} />
            </button>
          </div>
        </footer>
      </div>

      {modalOpen && (
        <div
          className="shipping-admin__modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeModal();
          }}
        >
          <section
            className="shipping-admin__modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="shipping-modal-title"
          >
            <header className="shipping-admin__modal-header">
              <div>
                <span className="shipping-admin__eyebrow">
                  DELIVERY CONFIGURATION
                </span>

                <h2 id="shipping-modal-title">
                  {editingZone ? "Edit Shipping Zone" : "Create Shipping Zone"}
                </h2>
              </div>

              <button
                type="button"
                onClick={closeModal}
                disabled={saving}
                aria-label="Close dialog"
              >
                <X size={20} />
              </button>
            </header>

            <form onSubmit={handleSave}>
              <div className="shipping-admin__form-grid">
                <label>
                  Zone Name
                  <input
                    name="name"
                    value={form.name}
                    onChange={handleFormChange}
                    placeholder="e.g. Islamabad Central"
                    maxLength={100}
                    required
                  />
                </label>

                <label>
                  City
                  <input
                    name="city"
                    value={form.city}
                    onChange={handleFormChange}
                    placeholder="e.g. Islamabad"
                    maxLength={100}
                    required
                  />
                </label>

                <label>
                  Province
                  <input
                    name="province"
                    value={form.province}
                    onChange={handleFormChange}
                    placeholder="e.g. Islamabad Capital Territory"
                    maxLength={100}
                    required
                  />
                </label>

                <label>
                  Area
                  <input
                    name="area"
                    value={form.area}
                    onChange={handleFormChange}
                    placeholder="e.g. F-10"
                    maxLength={150}
                    required
                  />
                </label>

                <label className="shipping-admin__fee-field">
                  Delivery Fee (PKR)
                  <input
                    name="deliveryFee"
                    type="number"
                    min="0"
                    max="1000000"
                    step="1"
                    value={form.deliveryFee}
                    onChange={handleFormChange}
                    placeholder="e.g. 250"
                    required
                  />
                </label>
              </div>

              <p className="shipping-admin__form-note">
                The delivery fee entered here is used by the checkout
                quotation and order creation services.
              </p>

              {formError && (
                <div className="shipping-admin__alert shipping-admin__alert--error">
                  {formError}
                </div>
              )}

              <footer className="shipping-admin__modal-actions">
                <button
                  type="button"
                  className="shipping-admin__secondary-button"
                  onClick={closeModal}
                  disabled={saving}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="shipping-admin__primary-button"
                  disabled={saving}
                >
                  {saving
                    ? "Saving..."
                    : editingZone
                      ? "Save Changes"
                      : "Create Zone"}
                </button>
              </footer>
            </form>
          </section>
        </div>
      )}
    </section>
  );
};

export default AdminShippingZones;
