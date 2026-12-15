import { Link } from "react-router-dom";
import {
  Clock,
  Package,
  Receipt,
  ShoppingBag,
  UserRound,
  Wallet,
} from "lucide-react";

import { PageHeader } from "../../../components/ui";

import "./vendor-placeholder.css";

const SECTIONS = {
  products: {
    title: "Products",
    headline: "Product management is on the way",
    icon: Package,
    description:
      "Catalogue management — listings, pricing, stock and approval status — is being prepared for this workspace.",
  },
  orders: {
    title: "Orders",
    headline: "Order management is on the way",
    icon: ShoppingBag,
    description:
      "Order tracking and item fulfilment are being prepared for this workspace.",
  },
  earnings: {
    title: "Earnings",
    headline: "Your ledger is on the way",
    icon: Receipt,
    description:
      "The vendor ledger, balance breakdown and payout history are being prepared for this workspace.",
  },
  payouts: {
    title: "Payouts",
    headline: "Payout history is on the way",
    icon: Wallet,
    description:
      "Payout records and settlement details are being prepared for this workspace.",
  },
  profile: {
    title: "Profile",
    headline: "Profile settings are on the way",
    icon: UserRound,
    description:
      "Storefront details, business name and account settings are being prepared for this workspace.",
  },
};

const VendorSectionPlaceholder = ({ section }) => {
  const config = SECTIONS[section] || SECTIONS.products;  const Icon = config.icon;

  return (
    <div className="nx-page">
      <PageHeader
        eyebrow="Vendor studio"
        title={config.title}
        subtitle="This part of your workspace is next in line."
      />

      <div className="vendor-placeholder">
        <span className="vendor-placeholder__icon" aria-hidden="true">
          <Icon size={22} />
        </span>

        <div className="vendor-placeholder__body">
          <span className="vendor-placeholder__status">
            <Clock size={13} />
            In preparation
          </span>

          <h2>{config.headline}</h2>

          <p>{config.description}</p>

          <p className="vendor-placeholder__note">
            Nothing is wrong with your account — the dashboard, balances and
            recent orders are live today.
          </p>

          <Link to="/vendor" className="nx-btn nx-btn--gold">
            Back to dashboard
          </Link>
        </div>
      </div>
    </div>
  );
};

export default VendorSectionPlaceholder;
