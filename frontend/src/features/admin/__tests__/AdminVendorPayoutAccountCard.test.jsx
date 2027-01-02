import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import AdminVendorPayoutAccountCard from "../components/AdminVendorPayoutAccountCard";
import vendorService from "../../vendor/services/vendorService";

vi.mock("../../vendor/services/vendorService", () => ({
  default: {
    getAdminVendorPayoutAccount: vi.fn(),
    revealAdminVendorPayoutAccount: vi.fn(),
    verifyAdminVendorPayoutAccount: vi.fn(),
  },
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

const ACCOUNT = {
  method: "bank_transfer",
  accountTitle: "Nexa Demo Store",
  providerName: "HBL",
  accountNumberLast4: "6702",
  maskedAccountNumber: "****6702",
  verificationStatus: "unverified",
};

describe("AdminVendorPayoutAccountCard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vendorService.getAdminVendorPayoutAccount.mockResolvedValue(ACCOUNT);
  });

  it("shows only the masked number and hides management actions for non-super-admins", async () => {
    render(
      <AdminVendorPayoutAccountCard vendorId="vendor-1" canManage={false} />
    );

    expect(await screen.findByText("****6702")).toBeInTheDocument();
    expect(screen.queryByText("PK36SCBL0000001123456702")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /reveal full number/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /verify account/i })
    ).not.toBeInTheDocument();
  });

  it("allows a super-admin to reveal the audited full account number", async () => {
    const user = userEvent.setup();
    vendorService.revealAdminVendorPayoutAccount.mockResolvedValue({
      ...ACCOUNT,
      accountNumber: "PK36SCBL0000001123456702",
    });

    render(
      <AdminVendorPayoutAccountCard vendorId="vendor-1" canManage />
    );

    await screen.findByText("****6702");
    expect(screen.queryByText("PK36SCBL0000001123456702")).not.toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: /reveal full number/i })
    );

    expect(await screen.findByText("PK36SCBL0000001123456702")).toBeInTheDocument();
    expect(
      vendorService.revealAdminVendorPayoutAccount
    ).toHaveBeenCalledWith("vendor-1", {
      reason: "Viewed from admin vendor details page",
    });

    await user.click(screen.getByRole("button", { name: /hide number/i }));
    expect(screen.getByText("****6702")).toBeInTheDocument();
  });

  it("verifies and unverifies the payout account with audit messaging", async () => {
    const user = userEvent.setup();
    vendorService.verifyAdminVendorPayoutAccount.mockResolvedValueOnce({
      ...ACCOUNT,
      verificationStatus: "verified",
    });

    render(
      <AdminVendorPayoutAccountCard vendorId="vendor-1" canManage />
    );

    await user.click(
      await screen.findByRole("button", { name: /verify account/i })
    );

    await waitFor(() => {
      expect(
        vendorService.verifyAdminVendorPayoutAccount
      ).toHaveBeenCalledWith("vendor-1", { status: "verified" });
    });

    expect(await screen.findByText("Verified")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /mark unverified/i })
    ).toBeInTheDocument();
  });
});
