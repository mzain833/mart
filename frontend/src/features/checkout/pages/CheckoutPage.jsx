


import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, ShoppingBag } from "lucide-react";

import MainLayout from "../../../layouts/MainLayout";
import useShopStore from "../../../store/useShopStore";
import useAccount from "../../account/hooks/useAccount";
import orderService from "../../orders/services/orderService";

import CustomerInformation from "../components/CustomerInformation";
import ShippingAddressForm from "../components/ShippingAddressForm";
import DeliveryMethod from "../components/DeliveryMethod";
import PaymentMethod from "../components/PaymentMethod";
import OrderSummary from "../components/OrderSummary";

import "../checkout.css";

const CHECKOUT_FORM_ID = "nexamart-checkout-form";
const GUEST_ORDER_TOKEN_PREFIX = "nexamart-guest-order:";
const PENDING_CHECKOUT_KEY = "nexamart-pending-checkout";

const INITIAL_FORM_VALUES = {
  fullName: "",
  email: "",
  phone: "",
  addressLine1: "",
  addressLine2: "",
  city: "",
  province: "",
  area: "",
  postalCode: "",
};

const validateForm = (values) => {
  const errors = {};

  if (values.fullName.trim().length < 3) {
    errors.fullName = "Please enter your full name.";
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) {
    errors.email = "Please enter a valid email address.";
  }

  if (values.phone.trim().length < 7) {
    errors.phone = "Please enter a valid phone number.";
  }

  if (values.addressLine1.trim().length < 5) {
    errors.addressLine1 = "Please enter your complete street address.";
  }

  if (values.city.trim().length < 2) {
    errors.city = "Please enter your city.";
  }

  if (values.province.trim().length < 2) {
    errors.province = "Please enter your province.";
  }

  if (values.area.trim().length < 2) {
    errors.area = "Please enter your area or sector.";
  }

  if (values.postalCode.trim().length < 2) {
    errors.postalCode = "Please enter your postal code.";
  }

  return errors;
};

const getOrderId = (order) => order?._id || order?.id;

const generateIdempotencyKey = () => {
  if (globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID();
  }

  throw new Error(
    "Secure checkout is unavailable in this browser. Please use an updated browser."
  );
};

const getCheckoutRequestKey = (payload, fallbackRef) => {
  const fingerprint = JSON.stringify(payload);

  try {
    const storedValue = sessionStorage.getItem(PENDING_CHECKOUT_KEY);

    if (storedValue) {
      const pending = JSON.parse(storedValue);

      if (
        pending.fingerprint === fingerprint &&
        typeof pending.key === "string"
      ) {
        fallbackRef.current = pending;
        return pending.key;
      }
    }

    const pending = {
      fingerprint,
      key: generateIdempotencyKey(),
    };

    sessionStorage.setItem(
      PENDING_CHECKOUT_KEY,
      JSON.stringify(pending)
    );

    fallbackRef.current = pending;

    return pending.key;
  } catch {
    const pending = fallbackRef.current;

    if (pending?.fingerprint === fingerprint) {
      return pending.key;
    }

    const nextPending = {
      fingerprint,
      key: generateIdempotencyKey(),
    };

    fallbackRef.current = nextPending;

    return nextPending.key;
  }
};

const clearPendingCheckout = (fallbackRef) => {
  fallbackRef.current = null;

  try {
    sessionStorage.removeItem(PENDING_CHECKOUT_KEY);
  } catch {
    // Storage may be unavailable.
  }
};

const CheckoutPage = () => {
  const navigate = useNavigate();

  const cartItems = useShopStore((state) => state.cartItems);
  const clearCart = useShopStore((state) => state.clearCart);

  const { currentUser } = useAccount();

  const pendingCheckoutRef = useRef(null);
  const submittingRef = useRef(false);

  const [formValues, setFormValues] = useState(() => ({
    ...INITIAL_FORM_VALUES,
  }));

  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [deliveryMethod, setDeliveryMethod] = useState("standard");
  const [paymentMethod, setPaymentMethod] = useState("cod");

  const [shippingQuote, setShippingQuote] = useState(null);
  const [shippingQuoteLoading, setShippingQuoteLoading] = useState(false);
  const [shippingQuoteError, setShippingQuoteError] = useState("");

  const subtotal = useMemo(
    () =>
      cartItems.reduce(
        (total, item) =>
          total + Number(item.product?.price || 0) * item.quantity,
        0
      ),
    [cartItems]
  );

  const { city, province, area } = formValues;

  useEffect(() => {
    const controller = new AbortController();
    let requestTimeoutId;

    const effectTimeoutId = setTimeout(() => {
      const isAddressValid =
        city.trim().length >= 2 &&
        province.trim().length >= 2 &&
        area.trim().length >= 2;

      setShippingQuote(null);
      setShippingQuoteError("");

      if (!isAddressValid) {
        setShippingQuoteLoading(false);
        return;
      }

      setShippingQuoteLoading(true);

      requestTimeoutId = setTimeout(async () => {
        try {
          const quote = await orderService.getShippingQuote(
            { city, province, area },
            { signal: controller.signal }
          );

          if (!controller.signal.aborted) {
            setShippingQuote(quote);
            setShippingQuoteError(
              quote ? "" : "Delivery quote is unavailable."
            );
          }
        } catch (error) {
          if (!controller.signal.aborted) {
            setShippingQuote(null);
            setShippingQuoteError(
              error.response?.data?.message ||
                "Delivery is not available for this address."
            );
          }
        } finally {
          if (!controller.signal.aborted) {
            setShippingQuoteLoading(false);
          }
        }
      }, 350);
    }, 0);

    return () => {
      clearTimeout(effectTimeoutId);
      clearTimeout(requestTimeoutId);
      controller.abort();
    };
  }, [city, province, area]);

  useEffect(() => {
    if (!currentUser) return undefined;

    const timeoutId = setTimeout(() => {
      setFormValues((previous) => ({
        ...previous,
        fullName:
          previous.fullName ||
          currentUser.fullName ||
          currentUser.name ||
          "",
        email: previous.email || currentUser.email || "",
        phone: previous.phone || currentUser.phone || "",
      }));
    }, 0);

    return () => clearTimeout(timeoutId);
  }, [currentUser]);

  const handleFieldChange = (field, value) => {
    setFormValues((previous) => ({
      ...previous,
      [field]: value,
    }));

    setErrors((previous) => {
      if (!previous[field]) return previous;

      const updated = { ...previous };
      delete updated[field];

      return updated;
    });

    setSubmitError("");
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (submittingRef.current) return;

    if (!cartItems.length) {
      setSubmitError("Your cart is empty.");
      return;
    }

    if (!shippingQuote || shippingQuoteLoading || shippingQuoteError) {
      setSubmitError(
        "Please enter a supported delivery area before placing your order."
      );
      return;
    }

    const validationErrors = validateForm(formValues);

    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      setSubmitError("Please correct the highlighted fields.");
      return;
    }

    const customer = {
      fullName: formValues.fullName.trim(),
      email: formValues.email.trim(),
      phone: formValues.phone.trim(),
      addressLine1: formValues.addressLine1.trim(),
      addressLine2: formValues.addressLine2.trim(),
      city: formValues.city.trim(),
      province: formValues.province.trim(),
      area: formValues.area.trim(),
      postalCode: formValues.postalCode.trim(),
    };

    const payloadFingerprint = {
      customer,
      items: cartItems.map(({ product, quantity }) => ({
        sku: product.sku || product.id,
        quantity,
      })),
      deliveryMethod,
      paymentMethod,
    };

    setErrors({});
    setSubmitError("");

    submittingRef.current = true;
    setSubmitting(true);

    try {
      const idempotencyKey = getCheckoutRequestKey(
        payloadFingerprint,
        pendingCheckoutRef
      );

      const result = await orderService.createOrder({
        customer,
        items: cartItems,
        deliveryMethod,
        paymentMethod,
        idempotencyKey,
      });

      const orderId = getOrderId(result.order);

      if (!orderId) {
        throw new Error(
          "Order confirmation ID is missing. Please retry safely."
        );
      }

      if (result.guestAccessToken) {
        try {
          sessionStorage.setItem(
            `${GUEST_ORDER_TOKEN_PREFIX}${orderId}`,
            result.guestAccessToken
          );
        } catch {
          // Keep checkout successful; token recovery may require backend support.
        }
      }

      clearCart();
      clearPendingCheckout(pendingCheckoutRef);

      navigate(`/order-confirmation/${orderId}`, {
        replace: true,
      });
    } catch (error) {
      setSubmitError(
        error.response?.data?.message ||
          error.message ||
          "Unable to place your order. Please try again."
      );
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  if (!cartItems.length) {
    return (
      <MainLayout>
        <div className="checkout-page">
          <div className="checkout-container">
            <div className="checkout-empty">
              <ShoppingBag size={42} />

              <h2>Your cart is empty</h2>

              <p>
                Add products to your cart before proceeding to checkout.
              </p>

              <Link to="/shop" className="checkout-submit-button">
                Explore Products
              </Link>
            </div>
          </div>
        </div>
      </MainLayout>
    );
  }

  return (
    <MainLayout>
      <div className="checkout-page">
        <div className="checkout-container">
          <Link to="/cart" className="checkout-back-link">
            <ArrowLeft size={17} />
            Back to Cart
          </Link>

          <div className="checkout-header">
            <div>
              <span className="checkout-eyebrow">SECURE CHECKOUT</span>
              <h1>Complete Your Order</h1>
              <p>
                Provide your details to place your NexaMart order.
              </p>
            </div>
          </div>

          <div className="checkout-layout">
            <main className="checkout-main">
              <form
                id={CHECKOUT_FORM_ID}
                className="checkout-form"
                onSubmit={handleSubmit}
                noValidate
              >
                <CustomerInformation
                  values={formValues}
                  errors={errors}
                  onChange={handleFieldChange}
                />

                <ShippingAddressForm
                  values={formValues}
                  errors={errors}
                  onChange={handleFieldChange}
                />

                <DeliveryMethod
                  value={deliveryMethod}
                  onChange={setDeliveryMethod}
                />

                <PaymentMethod
                  value={paymentMethod}
                  onChange={setPaymentMethod}
                />

                {submitError && (
                  <div className="checkout-error-message" role="alert">
                    {submitError}
                  </div>
                )}
              </form>
            </main>

            <aside className="checkout-sidebar">
              <OrderSummary
                items={cartItems}
                subtotal={subtotal}
                submitting={submitting}
                shippingQuote={shippingQuote}
                shippingQuoteLoading={shippingQuoteLoading}
                shippingQuoteError={shippingQuoteError}
              />
            </aside>
          </div>
        </div>
      </div>
    </MainLayout>
  );
};

export default CheckoutPage;
