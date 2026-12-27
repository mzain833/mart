import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useParams } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import CheckoutPage from "../pages/CheckoutPage";
import PaymentMethod from "../components/PaymentMethod";
import useAccount from "../../account/hooks/useAccount";
import orderService from "../../orders/services/orderService";
import useShopStore from "../../../store/useShopStore";

vi.mock("../../../layouts/MainLayout", () => ({
  default: ({ children }) => <div>{children}</div>,
}));

vi.mock("../../account/hooks/useAccount", () => ({
  default: vi.fn(),
}));

vi.mock("../../orders/services/orderService", () => ({
  default: {
    getShippingQuote: vi.fn(),
    createOrder: vi.fn(),
  },
}));

const product = {
  id: "sku-1",
  sku: "SKU-1",
  name: "Test Product",
  price: 1000,
  stock: 5,
  image: "/test-product.jpg",
};

const OrderConfirmationProbe = () => {
  const { orderId } = useParams();

  return <div>Order Confirmed {orderId}</div>;
};

const fillCheckoutForm = () => {
  const fields = {
    "Full Name": "Ali Khan",
    "Email Address": "ali@example.com",
    "Phone Number": "+92 300 1234567",
    "Street Address": "House 12, Main Street",
    City: "Islamabad",
    Province: "Islamabad Capital Territory",
    "Area / Sector": "F-7",
    "Postal Code": "44000",
  };

  Object.entries(fields).forEach(([label, value]) => {
    fireEvent.change(screen.getByLabelText(label), {
      target: { value },
    });
  });
};

const renderCheckout = () =>
  render(
    <MemoryRouter initialEntries={["/checkout"]}>
      <Routes>
        <Route path="/checkout" element={<CheckoutPage />} />
        <Route
          path="/order-confirmation/:orderId"
          element={<OrderConfirmationProbe />}
        />
      </Routes>
    </MemoryRouter>
  );

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();

  useShopStore.setState({
    cartItems: [{ product, quantity: 2 }],
    wishlistItems: [],
  });

  useAccount.mockReturnValue({
    currentUser: null,
    isAuthenticated: false,
    isLoading: false,
  });

  orderService.getShippingQuote.mockResolvedValue({ deliveryFee: 250 });
  orderService.createOrder.mockResolvedValue({
    order: { _id: "order-123" },
    guestAccessToken: "guest-token-123",
  });
});

describe("PaymentMethod", () => {
  it("offers Cash on Delivery and keeps online payment disabled", () => {
    const onChange = vi.fn();

    render(<PaymentMethod value="cod" onChange={onChange} />);

    const codRadio = screen.getByRole("radio", {
      name: /cash on delivery/i,
    });
    const onlineRadio = screen.getByRole("radio", {
      name: /online payment/i,
    });

    expect(codRadio).toBeChecked();
    expect(onlineRadio).toBeDisabled();
  });
});

describe("CheckoutPage", () => {
  it("places a guest COD order and navigates to confirmation", async () => {
    renderCheckout();

    expect(
      screen.getByRole("radio", { name: /cash on delivery/i })
    ).toBeChecked();

    fillCheckoutForm();

    const placeOrderButton = screen.getByRole("button", {
      name: /place order/i,
    });

    await waitFor(
      () => {
        expect(placeOrderButton).toBeEnabled();
      },
      { timeout: 3000 }
    );

    fireEvent.click(placeOrderButton);

    await waitFor(() => {
      expect(orderService.createOrder).toHaveBeenCalledTimes(1);
    });

    const payload = orderService.createOrder.mock.calls[0][0];

    expect(payload).toMatchObject({
      deliveryMethod: "standard",
      paymentMethod: "cod",
      customer: {
        fullName: "Ali Khan",
        email: "ali@example.com",
        phone: "+92 300 1234567",
        addressLine1: "House 12, Main Street",
        addressLine2: "",
        city: "Islamabad",
        province: "Islamabad Capital Territory",
        area: "F-7",
        postalCode: "44000",
      },
    });
    expect(payload.items).toEqual([{ product, quantity: 2 }]);
    expect(payload.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/i);

    expect(await screen.findByText("Order Confirmed order-123")).toBeInTheDocument();
    expect(useShopStore.getState().cartItems).toEqual([]);
    expect(
      sessionStorage.getItem("nexamart-guest-order:order-123")
    ).toBe("guest-token-123");
  });

  it("shows the empty-cart state when there are no items", () => {
    useShopStore.setState({ cartItems: [], wishlistItems: [] });

    renderCheckout();

    expect(screen.getByText("Your cart is empty")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /place order/i })
    ).not.toBeInTheDocument();
  });
});
