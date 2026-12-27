import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import OrderConfirmationPage from "../pages/OrderConfirmationPage";
import orderService from "../../orders/services/orderService";

vi.mock("../../../layouts/MainLayout", () => ({
  default: ({ children }) => <div>{children}</div>,
}));

vi.mock("../../orders/services/orderService", () => ({
  default: {
    getGuestOrderConfirmation: vi.fn(),
    getMyOrderById: vi.fn(),
  },
}));

const orderId = "66a000000000000000000001";
const guestToken = "a".repeat(64);

const order = {
  _id: orderId,
  orderNumber: "NEXA-20260101-ABC12345",
  status: "placed",
  paymentMethod: "cod",
  deliveryMethod: "standard",
  subtotal: 1000,
  deliveryFee: 250,
  total: 1250,
  createdAt: "2026-01-01T12:00:00.000Z",
  customer: {
    fullName: "Guest Buyer",
    area: "F-7",
    city: "Islamabad",
  },
  items: [
    {
      sku: "SKU-1",
      product: { name: "Test Product" },
      quantity: 1,
      lineTotal: 1000,
    },
  ],
};

const renderPage = (entry) =>
  render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route
          path="/order-confirmation/:orderId"
          element={<OrderConfirmationPage />}
        />
      </Routes>
    </MemoryRouter>
  );

beforeEach(() => {
  sessionStorage.clear();
  vi.clearAllMocks();
  orderService.getGuestOrderConfirmation.mockResolvedValue(order);
  orderService.getMyOrderById.mockResolvedValue({ order });
});

describe("OrderConfirmationPage guest access", () => {
  it("uses a valid guest token from the emailed link and stores it for later visits", async () => {
    renderPage(`/order-confirmation/${orderId}?token=${guestToken}`);

    await waitFor(() => {
      expect(screen.getByText("NEXA-20260101-ABC12345")).toBeInTheDocument();
    });

    expect(orderService.getGuestOrderConfirmation).toHaveBeenCalledWith(
      orderId,
      guestToken
    );
    expect(orderService.getMyOrderById).not.toHaveBeenCalled();
    expect(
      sessionStorage.getItem(`nexamart-guest-order:${orderId}`)
    ).toBe(guestToken);
  });

  it("ignores a malformed token in the link and falls back to stored guest access", async () => {
    const storedToken = "b".repeat(64);
    sessionStorage.setItem(`nexamart-guest-order:${orderId}`, storedToken);

    renderPage(`/order-confirmation/${orderId}?token=not-a-valid-token`);

    await waitFor(() => {
      expect(screen.getByText("NEXA-20260101-ABC12345")).toBeInTheDocument();
    });

    expect(orderService.getGuestOrderConfirmation).toHaveBeenCalledWith(
      orderId,
      storedToken
    );
    expect(
      sessionStorage.getItem(`nexamart-guest-order:${orderId}`)
    ).toBe(storedToken);
  });
});
