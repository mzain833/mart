import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowLeft,
  BadgePercent,
  CheckCircle2,
  Info,
  LoaderCircle,
  Package,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

import {
  ErrorState,
  PageHeader,
  Skeleton,
  StatusBadge,
} from "../../../components/ui";
import {
  getApiErrorMessage,
  getApiFieldErrors,
} from "../../../lib/apiErrors";
import { formatCurrency } from "../../../lib/formatCurrency";
import VendorImageUploader from "../components/VendorImageUploader";
import useVendorCategories from "../hooks/useVendorCategories";
import vendorService from "../services/vendorService";
import {
  buildProductPayload,
  getFirstErrorField,
  MAX_IMAGES,
  pickChangedFields,
  screenImageFiles,
  validateProductValues,
} from "../utils/productForm";

import "./vendor-product-form.css";

const EMPTY_VALUES = Object.freeze({
  name: "",
  sku: "",
  categoryId: "",
  description: "",
  price: "",
  compareAtPrice: "",
  stock: "",
  badge: "",
  isNewArrival: false,
  bestSeller: false,
  isActive: true,
});

const FIELD_IDS = {
  name: "vendor-product-name",
  sku: "vendor-product-sku",
  categoryId: "vendor-product-category",
  description: "vendor-product-description",
  price: "vendor-product-price",
  compareAtPrice: "vendor-product-compare-price",
  stock: "vendor-product-stock",
  badge: "vendor-product-badge",
};

const SERVER_FIELD_MAP = {
  name: "name",
  sku: "sku",
  categoryId: "categoryId",
  category: "categoryId",
  description: "description",
  price: "price",
  compareAtPrice: "compareAtPrice",
  stock: "stock",
  badge: "badge",
  images: "images",
  image: "images",
};

const DISCOUNT_FORMATTER = new Intl.NumberFormat("en-PK", {
  maximumFractionDigits: 0,
});

const createImageId = (file, index) =>
  `new-${Date.now()}-${index}-${file.size}`;

const mapProductImages = (product) => {
  const gallery = Array.isArray(product.images) ? product.images : [];

  if (gallery.length > 0) {
    return {
      images: gallery.map((image, index) => ({
        id: image.publicId || `saved-${index}`,
        url: image.url,
        publicId: image.publicId || "",
        file: null,
        previewUrl: image.url,
      })),
      mainImageId: gallery[0].publicId || "saved-0",
    };
  }

  if (product.image) {
    return {
      images: [
        {
          id: "legacy-image",
          url: product.image,
          publicId: "",
          file: null,
          previewUrl: product.image,
        },
      ],
      mainImageId: "legacy-image",
    };
  }

  return { images: [], mainImageId: null };
};

const VendorProductForm = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const isEdit = Boolean(id);

  const {
    categories,
    isLoading: categoriesLoading,
    error: categoriesError,
    reload: reloadCategories,
  } = useVendorCategories();

  const [values, setValues] = useState(EMPTY_VALUES);
  const [images, setImages] = useState([]);
  const [mainImageId, setMainImageId] = useState(null);
  const [product, setProduct] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [imageError, setImageError] = useState("");
  const [formError, setFormError] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [initialLoading, setInitialLoading] = useState(isEdit);
  const [loadError, setLoadError] = useState("");
  const [notFound, setNotFound] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const objectUrlsRef = useRef(new Set());

  useEffect(() => {
    if (!isEdit) return undefined;

    const controller = new AbortController();
    let active = true;

    async function load() {
      try {
        const result = await vendorService.getProductById(id, {
          signal: controller.signal,
        });

        if (!active) return;

        const mapped = mapProductImages(result);

        setProduct(result);
        setValues({
          name: result.name ?? "",
          sku: result.sku ?? "",
          categoryId: result.categoryId ? String(result.categoryId) : "",
          description: result.description ?? "",
          price: result.price ?? "",
          compareAtPrice: result.compareAtPrice ?? "",
          stock: result.stock ?? "",
          badge: result.badge ?? "",
          isNewArrival: Boolean(result.isNewArrival),
          bestSeller: Boolean(result.bestSeller),
          isActive: result.isActive !== false,
        });
        setImages(mapped.images);
        setMainImageId(mapped.mainImageId);
        setLoadError("");
        setNotFound(false);
        setInitialLoading(false);
      } catch (requestError) {
        if (
          !active ||
          requestError?.code === "ERR_CANCELED" ||
          requestError?.name === "CanceledError"
        ) {
          return;
        }

        const status = requestError?.response?.status;

        setNotFound(status === 404);
        setLoadError(
          status === 404
            ? "This product is no longer in your catalogue."
            : getApiErrorMessage(
                requestError,
                "We couldn't load this product."
              )
        );
        setInitialLoading(false);
      }
    }

    load();

    return () => {
      active = false;
      controller.abort();
    };
  }, [id, isEdit, reloadKey]);

  // Release local previews when the page unmounts.
  useEffect(() => {
    const urls = objectUrlsRef.current;

    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);

  const updateValue = (field, value) => {
    setValues((previous) => ({ ...previous, [field]: value }));
    setFieldErrors((previous) => {
      if (!previous[field]) return previous;

      const next = { ...previous };
      delete next[field];

      return next;
    });
    setFormError("");
  };

  const handleSelectFiles = (fileList) => {
    setImageError("");

    const { accepted, errors } = screenImageFiles(fileList, images.length);

    if (errors.length > 0) {
      setImageError(errors[0]);
    }

    if (accepted.length === 0) return;

    const additions = accepted.map((file, index) => {
      const previewUrl = URL.createObjectURL(file);

      objectUrlsRef.current.add(previewUrl);

      return {
        id: createImageId(file, index),
        file,
        url: previewUrl,
        previewUrl,
        publicId: "",
      };
    });

    setImages((previous) => [...previous, ...additions]);

    const currentMain = images.find((image) => image.id === mainImageId);

    // Legacy images cannot be part of the Cloudinary gallery, so a fresh
    // upload becomes the main image when the current main is only a URL.
    if (!mainImageId || (!currentMain?.publicId && !currentMain?.file)) {
      setMainImageId(additions[0].id);
    }

    setFieldErrors((previous) => {
      if (!previous.images) return previous;

      const next = { ...previous };
      delete next.images;

      return next;
    });
  };

  const releasePreview = (image) => {
    if (image?.previewUrl?.startsWith("blob:")) {
      URL.revokeObjectURL(image.previewUrl);
      objectUrlsRef.current.delete(image.previewUrl);
    }
  };

  const handleRemoveImage = (imageId) => {
    const target = images.find((image) => image.id === imageId);

    if (!target) return;

    releasePreview(target);

    const remaining = images.filter((image) => image.id !== imageId);

    setImages(remaining);

    if (mainImageId === imageId) {
      setMainImageId(remaining[0]?.id ?? null);
    }
  };

  const handleMakeMain = (imageId) => {
    if (imageId === mainImageId) return;

    const target = images.find((image) => image.id === imageId);

    if (
      target &&
      !target.publicId &&
      !target.file &&
      images.some((image) => image.publicId || image.file)
    ) {
      setImageError(
        "Choose one of your uploaded images as the main image."
      );

      return;
    }

    setImageError("");

    setImages((previous) => {
      const selected = previous.find((image) => image.id === imageId);

      if (!selected) return previous;

      return [
        selected,
        ...previous.filter((image) => image.id !== imageId),
      ];
    });

    setMainImageId(imageId);
  };

  const focusField = (field) => {
    if (field === "images") {
      document
        .querySelector('.vendor-image-uploader__dropzone')
        ?.focus();
      return;
    }

    document.getElementById(FIELD_IDS[field])?.focus();
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (isSaving) return;

    const errors = validateProductValues(values, {
      isEdit,
      imageCount: images.length,
    });
    const errorKeys = Object.keys(errors);

    setFieldErrors(errors);
    setFormError(
      errorKeys.length > 0 ? "Please review the highlighted fields." : ""
    );

    if (errorKeys.length > 0) {
      focusField(getFirstErrorField(errors));

      return;
    }

    setImageError("");
    setIsSaving(true);

    try {
      const newImages = images.filter((image) => image.file);
      let uploaded = [];

      if (newImages.length > 0) {
        setIsUploading(true);
        uploaded = await vendorService.uploadProductImages(
          newImages.map((image) => image.file)
        );
        setIsUploading(false);
      }

      let uploadIndex = 0;

      const resolved = images.map((image) => {
        if (!image.file) return image;

        const uploadedImage = uploaded[uploadIndex];
        uploadIndex += 1;

        if (!uploadedImage?.url || !uploadedImage?.publicId) {
          throw new Error(
            "The image upload response was incomplete. Please try again."
          );
        }

        return {
          ...image,
          url: uploadedImage.url,
          publicId: uploadedImage.publicId,
          file: null,
          previewUrl: uploadedImage.url,
        };
      });

      const ordered = [
        ...resolved.filter((image) => image.id === mainImageId),
        ...resolved.filter((image) => image.id !== mainImageId),
      ];

      if (ordered.length === 0) {
        throw new Error("Add at least one product image.");
      }

      const payload = buildProductPayload({
        values,
        categories,
        isEdit,
      });

      const gallery = ordered
        .filter((image) => image.publicId)
        .map((image) => ({ url: image.url, publicId: image.publicId }));

      if (isEdit) {
        const savedGallery = Array.isArray(product?.images) && product.images.length
          ? product.images.map((image) => image.url)
          : product?.image
            ? [product.image]
            : [];

        const imagesChanged =
          ordered.map((image) => image.url).join("|") !==
          savedGallery.join("|");

        const changes = pickChangedFields(payload, product ?? {});

        if (imagesChanged) {
          changes.image = ordered[0].url;

          if (gallery.length > 0) {
            changes.images = gallery;
          }
        }

        if (Object.keys(changes).length === 0) {
          toast.info("There are no changes to save yet.");
          setIsSaving(false);
          return;
        }

        const result = await vendorService.updateProduct(id, changes);

        navigate("/vendor/products", {
          replace: true,
          state: {
            flash: result?.requiresApproval
              ? {
                  tone: "warning",
                  message:
                    "Changes sent for review. Your live listing is unchanged until the NexaMart team approves them.",
                }
              : {
                  tone: "success",
                  message: "Product updated. Your changes are live.",
                },
          },
        });

        return;
      }

      payload.image = ordered[0].url;

      if (gallery.length === 0) {
        throw new Error(
          "Your product image is still uploading. Please try again."
        );
      }

      payload.images = gallery;

      await vendorService.createProduct(payload);

      toast.success("Product submitted for approval.");
      navigate("/vendor/products", {
        replace: true,
        state: {
          flash: {
            tone: "success",
            message:
              "Product submitted for approval. It reaches the storefront once the NexaMart team approves it.",
          },
        },
      });
    } catch (requestError) {
      const apiFieldErrors = getApiFieldErrors(requestError);
      const mappedErrors = {};

      apiFieldErrors.forEach(({ field, message }) => {
        const key = SERVER_FIELD_MAP[field];

        if (key && !mappedErrors[key]) {
          mappedErrors[key] = message;
        }
      });

      if (Object.keys(mappedErrors).length > 0) {
        setFieldErrors(mappedErrors);
      }

      setFormError(
        getApiErrorMessage(
          requestError,
          "We couldn't save this product. Please try again."
        )
      );
      toast.error(
        getApiErrorMessage(
          requestError,
          "We couldn't save this product. Please try again."
        )
      );
    } finally {
      setIsUploading(false);
      setIsSaving(false);
    }
  };

  const retryLoad = () => {
    setInitialLoading(true);
    setLoadError("");
    setReloadKey((key) => key + 1);
  };

  if (isEdit && initialLoading) {
    return (
      <div className="nx-page vendor-product-form">
        <PageHeader
          eyebrow="Catalogue"
          title="Edit product"
          subtitle="Loading this listing…"
        />

        <div className="vendor-product-form__loading">
          <Skeleton variant="title" width="240px" />
          <Skeleton variant="rect" height="72px" />
          <Skeleton variant="rect" height="72px" />
          <Skeleton variant="rect" height="140px" />
        </div>
      </div>
    );
  }

  if (isEdit && loadError) {
    return (
      <div className="nx-page vendor-product-form">
        <PageHeader
          eyebrow="Catalogue"
          title="Edit product"
          subtitle="Your listing could not be opened."
        />

        {notFound ? (
          <div className="vendor-product-form__notice">
            <span className="vendor-product-form__notice-icon">
              <Package size={22} />
            </span>

            <div>
              <h2>This product isn't in your catalogue</h2>
              <p>
                It may have been removed, or the link points at a listing that
                belongs to another vendor.
              </p>

              <Link to="/vendor/products" className="nx-btn nx-btn--gold">
                Back to products
              </Link>
            </div>
          </div>
        ) : (
          <ErrorState
            title="We couldn't open this product"
            message={loadError}
            onRetry={retryLoad}
          />
        )}
      </div>
    );
  }

  const priceNumber = Number(values.price);
  const compareNumber = Number(values.compareAtPrice);
  const discount =
    Number.isFinite(priceNumber) &&
    priceNumber > 0 &&
    Number.isFinite(compareNumber) &&
    compareNumber > priceNumber
      ? Math.round(((compareNumber - priceNumber) / compareNumber) * 100)
      : null;

  const isApproved = product?.approvalStatus === "approved";
  const hasPendingRevision = product?.pendingRevision?.status === "pending";
  const isRejected = product?.approvalStatus === "rejected";
  const descriptionLength = values.description.length;

  return (
    <div className="nx-page vendor-product-form">
      <PageHeader
        eyebrow="Catalogue"
        title={isEdit ? "Edit product" : "New product"}
        subtitle={
          isEdit
            ? "Refine the listing without losing what already works."
            : "Introduce a new piece to your storefront. Every new listing is reviewed before it goes live."
        }
        actions={
          <>
            <Link to="/vendor/products" className="nx-btn nx-btn--ghost">
              <ArrowLeft size={16} />
              Back to products
            </Link>

            {isEdit && product && (
              <StatusBadge status={product.approvalStatus} />
            )}
          </>
        }
      />

      {isRejected && product?.reviewReason && (
        <div className="vendor-product-form__alert vendor-product-form__alert--danger">
          <AlertTriangle size={17} aria-hidden="true" />
          <div>
            <strong>This listing was rejected</strong>
            <p>{product.reviewReason}</p>
          </div>
        </div>
      )}

      {isEdit && hasPendingRevision && (
        <div className="vendor-product-form__alert vendor-product-form__alert--warning">
          <Info size={17} aria-hidden="true" />
          <div>
            <strong>Changes are already awaiting review</strong>
            <p>
              Saving again replaces the revision currently in the review queue.
              Your live listing stays as it is until it is approved.
            </p>
          </div>
        </div>
      )}

      <form className="vendor-product-form__form" onSubmit={handleSubmit} noValidate>
        <div className="vendor-product-form__layout">
          <div className="vendor-product-form__main">
            <section
              className="nx-card vendor-product-form__card"
              aria-labelledby="vendor-product-basics"
            >
              <header className="vendor-product-form__card-head">
                <div>
                  <span className="vendor-product-form__step">01</span>
                  <h2 className="nx-card__title" id="vendor-product-basics">
                    Basics
                  </h2>
                  <p className="nx-card__hint">
                    The name and story customers see first.
                  </p>
                </div>
              </header>

              <div className="nx-form-grid">
                <div className="nx-field vendor-product-form__span-2">
                  <label className="nx-label" htmlFor={FIELD_IDS.name}>
                    Product name
                  </label>
                  <input
                    id={FIELD_IDS.name}
                    className="nx-input"
                    type="text"
                    value={values.name}
                    onChange={(event) => updateValue("name", event.target.value)}
                    placeholder="e.g. Handwoven Pashmina Shawl"
                    maxLength={160}
                    aria-invalid={Boolean(fieldErrors.name)}
                    aria-describedby={
                      fieldErrors.name ? "vendor-product-name-error" : undefined
                    }
                    required
                  />
                  {fieldErrors.name && (
                    <p className="nx-field-error" id="vendor-product-name-error" role="alert">
                      {fieldErrors.name}
                    </p>
                  )}
                </div>

                {isEdit ? (
                  <div className="nx-field">
                    <span className="nx-label">SKU</span>
                    <div className="vendor-product-form__readonly">
                      <code>{values.sku || "—"}</code>
                      <span>Locked after creation</span>
                    </div>
                  </div>
                ) : (
                  <div className="nx-field">
                    <label className="nx-label" htmlFor={FIELD_IDS.sku}>
                      SKU
                    </label>
                    <input
                      id={FIELD_IDS.sku}
                      className="nx-input vendor-product-form__code"
                      type="text"
                      value={values.sku}
                      onChange={(event) => updateValue("sku", event.target.value)}
                      placeholder="e.g. NOOR-SHAWL-01"
                      maxLength={40}
                      aria-invalid={Boolean(fieldErrors.sku)}
                      aria-describedby="vendor-product-sku-help"
                      required
                    />
                    <p className="nx-help" id="vendor-product-sku-help">
                      A unique code for your inventory. Saved in capitals.
                    </p>
                    {fieldErrors.sku && (
                      <p className="nx-field-error" role="alert">
                        {fieldErrors.sku}
                      </p>
                    )}
                  </div>
                )}

                <div className="nx-field">
                  <label className="nx-label" htmlFor={FIELD_IDS.categoryId}>
                    Category
                  </label>
                  <select
                    id={FIELD_IDS.categoryId}
                    className="nx-select"
                    value={values.categoryId}
                    onChange={(event) =>
                      updateValue("categoryId", event.target.value)
                    }
                    disabled={categoriesLoading || Boolean(categoriesError)}
                    aria-invalid={Boolean(fieldErrors.categoryId)}
                    required
                  >
                    <option value="">
                      {categoriesLoading
                        ? "Loading categories…"
                        : "Select a category"}
                    </option>

                    {categories.map((category) => (
                      <option key={category._id} value={category._id}>
                        {category.name}
                      </option>
                    ))}
                  </select>

                  {categoriesError ? (
                    <p className="nx-field-error" role="alert">
                      {categoriesError}{" "}
                      <button
                        type="button"
                        className="vendor-product-form__inline-link"
                        onClick={reloadCategories}
                      >
                        Retry
                      </button>
                    </p>
                  ) : null}

                  {fieldErrors.categoryId && (
                    <p className="nx-field-error" role="alert">
                      {fieldErrors.categoryId}
                    </p>
                  )}
                </div>

                <div className="nx-field vendor-product-form__span-2">
                  <div className="vendor-product-form__label-row">
                    <label className="nx-label" htmlFor={FIELD_IDS.description}>
                      Description
                    </label>
                    <span
                      className={`vendor-product-form__counter ${
                        descriptionLength > 3000 ? "is-over" : ""
                      }`}
                      aria-hidden="true"
                    >
                      {descriptionLength}/3000
                    </span>
                  </div>
                  <textarea
                    id={FIELD_IDS.description}
                    className="nx-textarea"
                    rows={6}
                    value={values.description}
                    onChange={(event) =>
                      updateValue("description", event.target.value)
                    }
                    placeholder="Describe the craft, materials and care. At least 10 characters."
                    maxLength={3000}
                    aria-invalid={Boolean(fieldErrors.description)}
                    required
                  />
                  <p className="nx-help">
                    Name, description, category and images are reviewed before
                    they reach the storefront.
                  </p>
                  {fieldErrors.description && (
                    <p className="nx-field-error" role="alert">
                      {fieldErrors.description}
                    </p>
                  )}
                </div>
              </div>
            </section>

            <section
              className="nx-card vendor-product-form__card"
              aria-labelledby="vendor-product-pricing"
            >
              <header className="vendor-product-form__card-head">
                <div>
                  <span className="vendor-product-form__step">02</span>
                  <h2 className="nx-card__title" id="vendor-product-pricing">
                    Pricing and stock
                  </h2>
                  <p className="nx-card__hint">
                    Price and stock changes go live immediately.
                  </p>
                </div>
              </header>

              <div className="nx-form-grid">
                <div className="nx-field">
                  <label className="nx-label" htmlFor={FIELD_IDS.price}>
                    Selling price (PKR)
                  </label>
                  <input
                    id={FIELD_IDS.price}
                    className="nx-input"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    value={values.price}
                    onChange={(event) => updateValue("price", event.target.value)}
                    placeholder="0"
                    aria-invalid={Boolean(fieldErrors.price)}
                    required
                  />
                  {fieldErrors.price && (
                    <p className="nx-field-error" role="alert">
                      {fieldErrors.price}
                    </p>
                  )}
                </div>

                <div className="nx-field">
                  <label
                    className="nx-label"
                    htmlFor={FIELD_IDS.compareAtPrice}
                  >
                    Compare-at price (optional)
                  </label>
                  <input
                    id={FIELD_IDS.compareAtPrice}
                    className="nx-input"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    value={values.compareAtPrice}
                    onChange={(event) =>
                      updateValue("compareAtPrice", event.target.value)
                    }
                    placeholder="0"
                    aria-invalid={Boolean(fieldErrors.compareAtPrice)}
                    aria-describedby="vendor-product-compare-help"
                  />
                  <p className="nx-help" id="vendor-product-compare-help">
                    Shown struck through beside the selling price.
                  </p>
                  {fieldErrors.compareAtPrice && (
                    <p className="nx-field-error" role="alert">
                      {fieldErrors.compareAtPrice}
                    </p>
                  )}
                </div>

                <div className="nx-field">
                  <label className="nx-label" htmlFor={FIELD_IDS.stock}>
                    Stock on hand
                  </label>
                  <input
                    id={FIELD_IDS.stock}
                    className="nx-input"
                    type="number"
                    inputMode="numeric"
                    min="0"
                    step="1"
                    value={values.stock}
                    onChange={(event) => updateValue("stock", event.target.value)}
                    placeholder="0"
                    aria-invalid={Boolean(fieldErrors.stock)}
                    required
                  />
                  <p className="nx-help">
                    Vendors see a low-stock flag below 5 units.
                  </p>
                  {fieldErrors.stock && (
                    <p className="nx-field-error" role="alert">
                      {fieldErrors.stock}
                    </p>
                  )}
                </div>

                <div className="vendor-product-form__preview">
                  <span className="vendor-product-form__preview-label">
                    Price preview
                  </span>

                  {Number.isFinite(priceNumber) && priceNumber >= 0 ? (
                    <>
                      <strong>{formatCurrency(priceNumber)}</strong>

                      <div className="vendor-product-form__preview-meta">
                        {discount !== null && (
                          <span className="vendor-product-form__discount">
                            <BadgePercent size={13} aria-hidden="true" />
                            {DISCOUNT_FORMATTER.format(discount)}% less
                          </span>
                        )}

                        <span>
                          {Number.isInteger(Number(values.stock)) &&
                          Number(values.stock) > 0
                            ? `${values.stock} in stock`
                            : "Out of stock"}
                        </span>
                      </div>
                    </>
                  ) : (
                    <span className="vendor-product-form__preview-empty">
                      Add a price to preview the listing.
                    </span>
                  )}
                </div>
              </div>
            </section>

            <section
              className="nx-card vendor-product-form__card"
              aria-labelledby="vendor-product-images"
            >
              <header className="vendor-product-form__card-head">
                <div>
                  <span className="vendor-product-form__step">03</span>
                  <h2 className="nx-card__title" id="vendor-product-images">
                    Images
                  </h2>
                  <p className="nx-card__hint">
                    Show the piece from every angle. The first image leads the
                    listing.
                  </p>
                </div>
              </header>

              <VendorImageUploader
                images={images}
                mainImageId={mainImageId}
                onSelectFiles={handleSelectFiles}
                onRemove={handleRemoveImage}
                onMakeMain={handleMakeMain}
                error={imageError || fieldErrors.images}
                disabled={isSaving}
                isUploading={isUploading}
              />
            </section>

            <section
              className="nx-card vendor-product-form__card"
              aria-labelledby="vendor-product-merchandising"
            >
              <header className="vendor-product-form__card-head">
                <div>
                  <span className="vendor-product-form__step">04</span>
                  <h2
                    className="nx-card__title"
                    id="vendor-product-merchandising"
                  >
                    Merchandising
                  </h2>
                  <p className="nx-card__hint">
                    Small signals that help the right customer find this piece.
                  </p>
                </div>
              </header>

              <div className="nx-form-grid">
                <div className="nx-field vendor-product-form__span-2">
                  <label className="nx-label" htmlFor={FIELD_IDS.badge}>
                    Badge (optional)
                  </label>
                  <input
                    id={FIELD_IDS.badge}
                    className="nx-input"
                    type="text"
                    value={values.badge}
                    onChange={(event) => updateValue("badge", event.target.value)}
                    placeholder="e.g. Limited edition"
                    maxLength={60}
                    aria-invalid={Boolean(fieldErrors.badge)}
                  />
                  <p className="nx-help">
                    Up to 60 characters. Leave blank to show no badge.
                  </p>
                  {fieldErrors.badge && (
                    <p className="nx-field-error" role="alert">
                      {fieldErrors.badge}
                    </p>
                  )}
                </div>

                <div className="vendor-product-form__toggles vendor-product-form__span-2">
                  <label className="vendor-product-form__toggle">
                    <input
                      type="checkbox"
                      checked={values.isNewArrival}
                      onChange={(event) =>
                        updateValue("isNewArrival", event.target.checked)
                      }
                    />
                    <span className="vendor-product-form__toggle-track" aria-hidden="true">
                      <span />
                    </span>
                    <span className="vendor-product-form__toggle-text">
                      <strong>New arrival</strong>
                      <span>Feature in New Arrivals collections.</span>
                    </span>
                  </label>

                  <label className="vendor-product-form__toggle">
                    <input
                      type="checkbox"
                      checked={values.bestSeller}
                      onChange={(event) =>
                        updateValue("bestSeller", event.target.checked)
                      }
                    />
                    <span className="vendor-product-form__toggle-track" aria-hidden="true">
                      <span />
                    </span>
                    <span className="vendor-product-form__toggle-text">
                      <strong>Best seller</strong>
                      <span>Highlight as a proven favourite.</span>
                    </span>
                  </label>

                  {isEdit && (
                    <label className="vendor-product-form__toggle">
                      <input
                        type="checkbox"
                        checked={values.isActive}
                        onChange={(event) =>
                          updateValue("isActive", event.target.checked)
                        }
                      />
                      <span className="vendor-product-form__toggle-track" aria-hidden="true">
                        <span />
                      </span>
                      <span className="vendor-product-form__toggle-text">
                        <strong>Visible in the storefront</strong>
                        <span>
                          Turn off to hide the listing without deleting it.
                        </span>
                      </span>
                    </label>
                  )}
                </div>
              </div>
            </section>

            {formError && (
              <div className="vendor-product-form__form-error" role="alert">
                <AlertTriangle size={16} aria-hidden="true" />
                {formError}
              </div>
            )}
          </div>

          <aside className="vendor-product-form__side">
            {isEdit ? (
              <section className="nx-card vendor-product-form__side-card">
                <h2 className="nx-card__title">Listing status</h2>

                <dl className="vendor-product-form__facts">
                  <div>
                    <dt>Approval</dt>
                    <dd>
                      <StatusBadge status={product?.approvalStatus} size="sm" />
                    </dd>
                  </div>

                  <div>
                    <dt>Visibility</dt>
                    <dd>
                      {values.isActive ? "Live in storefront" : "Hidden"}
                    </dd>
                  </div>

                  <div>
                    <dt>SKU</dt>
                    <dd>
                      <code>{values.sku || "—"}</code>
                    </dd>
                  </div>

                  <div>
                    <dt>Images</dt>
                    <dd>
                      {images.length} of {MAX_IMAGES}
                    </dd>
                  </div>
                </dl>

                {isApproved && (
                  <p className="vendor-product-form__side-note">
                    <ShieldCheck size={15} aria-hidden="true" />
                    Editing the name, description, category or images sends the
                    change to review while your live listing keeps selling.
                  </p>
                )}
              </section>
            ) : (
              <section className="nx-card vendor-product-form__side-card">
                <h2 className="nx-card__title">What happens next</h2>

                <ol className="vendor-product-form__steps">
                  <li>
                    <span aria-hidden="true">1</span>
                    <div>
                      <strong>Submit the listing</strong>
                      <p>Your product is saved with a pending review state.</p>
                    </div>
                  </li>

                  <li>
                    <span aria-hidden="true">2</span>
                    <div>
                      <strong>The team reviews it</strong>
                      <p>
                        Approval usually follows quickly when details and images
                        are complete.
                      </p>
                    </div>
                  </li>

                  <li>
                    <span aria-hidden="true">3</span>
                    <div>
                      <strong>It goes live</strong>
                      <p>
                        Customers can find it the moment it is approved.
                      </p>
                    </div>
                  </li>
                </ol>
              </section>
            )}

            <section className="vendor-product-form__tip">
              <span className="vendor-product-form__tip-icon" aria-hidden="true">
                <Sparkles size={16} />
              </span>
              <p>
                Luxury listings pair a clean main image with a description that
                speaks to craft, material and care.
              </p>
            </section>
          </aside>
        </div>

        <div className="vendor-product-form__actions">
          <span className="vendor-product-form__actions-hint">
            <CheckCircle2 size={15} aria-hidden="true" />
            {isEdit
              ? "Price, stock and visibility update instantly."
              : "New listings are reviewed before going live."}
          </span>

          <div className="vendor-product-form__actions-buttons">
            <Link to="/vendor/products" className="nx-btn nx-btn--ghost">
              Cancel
            </Link>

            <button
              type="submit"
              className="nx-btn nx-btn--gold"
              disabled={isSaving}
            >
              {isSaving ? (
                <>
                  <LoaderCircle
                    size={16}
                    className="vendor-product-form__spinner"
                  />
                  {isUploading ? "Uploading images…" : "Saving…"}
                </>
              ) : isEdit ? (
                "Save changes"
              ) : (
                "Submit for approval"
              )}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};

export default VendorProductForm;
