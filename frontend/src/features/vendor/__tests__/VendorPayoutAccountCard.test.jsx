import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import VendorPayoutAccountCard from "../components/VendorPayoutAccountCard";
import vendorService from "../services/vendorService";

vi.mock("../services/vendorService", () => ({
  default: {
    getPayoutAccount: vi.fn(),
    savePayoutAccount: vi.fn(),
  },
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

describe("VendorPayoutAccountCard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("displays masked payout account details without exposing full number", async () => {
    vendorService.getPayoutAccount.mockResolvedValue({
      method: "bank_transfer",
      accountTitle: "Nexa Demo Store",
      providerName: "HBL",
      accountNumberLast4: "6702",
      maskedAccountNumber: "****6702",
      verificationStatus: "verified",
    });

    render(<VendorPayoutAccountCard />);

    expect(await screen.findByText("Nexa Demo Store")).toBeInTheDocument();
    expect(screen.getByText("****6702")).toBeInTheDocument();
    expect(screen.getByText("Verified")).toBeInTheDocument();
  });

  it("allows vendor to submit a payout account when none exists", async () => {
    const user = userEvent.setup();
    vendorService.getPayoutAccount.mockResolvedValue(null);
    vendorService.savePayoutAccount.mockResolvedValue({
      method: "easypaisa",
      accountTitle: "Ali Traders",
      providerName: "Easypaisa",
      accountNumberLast4: "4567",
      maskedAccountNumber: "****4567",
      verificationStatus: "unverified",
    });

    render(<VendorPayoutAccountCard />);

    await screen.findByRole("button", { name: /save payout account/i });

    await user.selectOptions(screen.getByLabelText(/method/i), "easypaisa");
    await user.type(screen.getByLabelText(/account title/i), "Ali Traders");
    await user.type(screen.getByLabelText(/bank or wallet name/i), "Easypaisa");
    await user.type(screen.getByLabelText(/account number/i), "03001234567");
    await user.click(screen.getByRole("button", { name: /save payout account/i }));

    await waitFor(() => {
      expect(vendorService.savePayoutAccount).toHaveBeenCalledWith({
        method: "easypaisa",
        accountTitle: "Ali Traders",
        providerName: "Easypaisa",
        accountNumber: "03001234567",
      });
    });

    expect(await screen.findByText("****4567")).toBeInTheDocument();
    expect(screen.getByText("Unverified")).toBeInTheDocument();
  });

  it("updates an existing account and resets verification to unverified", async () => {
    const user = userEvent.setup();
    vendorService.getPayoutAccount.mockResolvedValue({
      method: "bank_transfer",
      accountTitle: "Nexa Demo Store",
      providerName: "HBL",
      accountNumberLast4: "6702",
      maskedAccountNumber: "****6702",
      verificationStatus: "verified",
    });
    vendorService.savePayoutAccount.mockResolvedValue({
      method: "jazzcash",
      accountTitle: "Nexa Demo Store",
      providerName: "JazzCash",
      accountNumberLast4: "9012",
      maskedAccountNumber: "****9012",
      verificationStatus: "unverified",
    });

    render(<VendorPayoutAccountCard />);

    await screen.findByText("Verified");
    await user.click(
      screen.getByRole("button", { name: /update payout account/i })
    );

    await user.selectOptions(screen.getByLabelText(/method/i), "jazzcash");
    await user.clear(screen.getByLabelText(/bank or wallet name/i));
    await user.type(screen.getByLabelText(/bank or wallet name/i), "JazzCash");
    await user.type(screen.getByLabelText(/account number/i), "030012349012");
    await user.click(
      screen.getByRole("button", { name: /save payout account/i })
    );

    await waitFor(() => {
      expect(vendorService.savePayoutAccount).toHaveBeenCalledWith({
        method: "jazzcash",
        accountTitle: "Nexa Demo Store",
        providerName: "JazzCash",
        accountNumber: "030012349012",
      });
    });

    expect(await screen.findByText("****9012")).toBeInTheDocument();
    expect(screen.getByText("Unverified")).toBeInTheDocument();
    expect(screen.queryByText("****6702")).not.toBeInTheDocument();
  });
});
