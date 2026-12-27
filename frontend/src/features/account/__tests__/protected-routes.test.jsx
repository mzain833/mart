import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import ProtectedAccountRoute from "../components/ProtectedAccountRoute";
import ProtectedAdminRoute from "../../admin/components/ProtectedAdminRoute";
import ProtectedVendorRoute from "../../vendor/components/ProtectedVendorRoute";

vi.mock("../hooks/useAccount", () => ({
  default: vi.fn(),
}));

import useAccount from "../hooks/useAccount";

const renderApp = (initialPath) =>
  render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="/" element={<div>Home Page</div>} />
        <Route path="/login" element={<div>Login Page</div>} />
        <Route path="/vendor/apply" element={<div>Vendor Apply Page</div>} />
        <Route element={<ProtectedAccountRoute />}>
          <Route path="/account" element={<div>Account Dashboard</div>} />
        </Route>
        <Route element={<ProtectedAdminRoute />}>
          <Route path="/admin" element={<div>Admin Dashboard</div>} />
        </Route>
        <Route element={<ProtectedVendorRoute />}>
          <Route path="/vendor" element={<div>Vendor Dashboard</div>} />
        </Route>
      </Routes>
    </MemoryRouter>
  );

const mockAccount = ({
  currentUser = null,
  isAuthenticated = Boolean(currentUser),
  isLoading = false,
} = {}) => {
  useAccount.mockReturnValue({
    currentUser,
    isAuthenticated,
    isLoading,
  });
};

beforeEach(() => {
  mockAccount();
});

describe("ProtectedAccountRoute", () => {
  it("redirects unauthenticated visitors to login", () => {
    renderApp("/account");

    expect(screen.getByText("Login Page")).toBeInTheDocument();
    expect(screen.queryByText("Account Dashboard")).not.toBeInTheDocument();
  });

  it("renders the account area for an authenticated customer", () => {
    mockAccount({
      currentUser: { _id: "user-1", role: "customer" },
    });

    renderApp("/account");

    expect(screen.getByText("Account Dashboard")).toBeInTheDocument();
  });
});

describe("ProtectedAdminRoute", () => {
  it("redirects unauthenticated visitors to login", () => {
    renderApp("/admin");

    expect(screen.getByText("Login Page")).toBeInTheDocument();
  });

  it.each(["admin", "super_admin"])(
    "allows the %s role into the admin area",
    (role) => {
      mockAccount({
        currentUser: { _id: "admin-1", role },
      });

      renderApp("/admin");

      expect(screen.getByText("Admin Dashboard")).toBeInTheDocument();
    }
  );

  it.each(["customer", "vendor"])(
    "redirects the %s role away from the admin area",
    (role) => {
      mockAccount({
        currentUser: { _id: "user-1", role },
      });

      renderApp("/admin");

      expect(screen.getByText("Home Page")).toBeInTheDocument();
      expect(screen.queryByText("Admin Dashboard")).not.toBeInTheDocument();
    }
  );

  it("shows a loading status while the session is being verified", () => {
    mockAccount({ isLoading: true });

    renderApp("/admin");

    expect(
      screen.getByText("Verifying administrator access...")
    ).toBeInTheDocument();
  });
});

describe("ProtectedVendorRoute", () => {
  it("redirects unauthenticated visitors to login", () => {
    renderApp("/vendor");

    expect(screen.getByText("Login Page")).toBeInTheDocument();
  });

  it("allows an authenticated vendor into the vendor portal", () => {
    mockAccount({
      currentUser: { _id: "vendor-user-1", role: "vendor" },
    });

    renderApp("/vendor");

    expect(screen.getByText("Vendor Dashboard")).toBeInTheDocument();
  });

  it.each(["customer", "admin", "super_admin"])(
    "redirects the %s role to the vendor application page",
    (role) => {
      mockAccount({
        currentUser: { _id: "user-1", role },
      });

      renderApp("/vendor");

      expect(screen.getByText("Vendor Apply Page")).toBeInTheDocument();
      expect(screen.queryByText("Vendor Dashboard")).not.toBeInTheDocument();
    }
  );

  it("shows a loading status while the session is being verified", () => {
    mockAccount({ isLoading: true });

    renderApp("/vendor");

    expect(
      screen.getByText("Verifying vendor access...")
    ).toBeInTheDocument();
  });
});
