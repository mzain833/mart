import { useEffect, useState } from "react";
import {
  ChevronLeft,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Receipt,
  ShoppingBag,
  Sparkles,
  Store,
  UserRound,
  Wallet,
  X,
} from "lucide-react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";

import useAccount from "../../account/hooks/useAccount";

import "./vendor-layout.css";

const NAVIGATION_ITEMS = [
  {
    label: "Dashboard",
    path: "/vendor",
    icon: LayoutDashboard,
    end: true,
  },
  {
    label: "Products",
    path: "/vendor/products",
    icon: Package,
  },
  {
    label: "Orders",
    path: "/vendor/orders",
    icon: ShoppingBag,
  },
  {
    label: "Earnings",
    path: "/vendor/earnings",
    icon: Receipt,
  },
  {
    label: "Payouts",
    path: "/vendor/payouts",
    icon: Wallet,
  },
  {
    label: "Profile",
    path: "/vendor/profile",
    icon: UserRound,
  },
];

const VendorLayout = () => {
  const { currentUser, logout } = useAccount();

  const navigate = useNavigate();
  const location = useLocation();

  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const ownerName =
    currentUser?.fullName || currentUser?.name || "Vendor owner";

  const ownerEmail = currentUser?.email || "";

  useEffect(() => {
    if (!isMobileOpen) return undefined;

    const handleEscape = (event) => {
      if (event.key === "Escape") {
        setIsMobileOpen(false);
      }
    };

    document.addEventListener("keydown", handleEscape);

    return () => {
      document.removeEventListener("keydown", handleEscape);
    };
  }, [isMobileOpen]);

  const activeItem = NAVIGATION_ITEMS.find((item) =>
    item.end
      ? location.pathname === item.path
      : location.pathname.startsWith(item.path)
  );

  const handleLogout = async () => {
    if (isLoggingOut) return;

    try {
      setIsLoggingOut(true);
      await logout();

      navigate("/login", { replace: true });
    } catch {
      setIsLoggingOut(false);
    }
  };

  return (
    <div className="vendor-layout">
      {isMobileOpen && (
        <button
          type="button"
          className="vendor-layout__overlay"
          onClick={() => setIsMobileOpen(false)}
          aria-label="Close navigation"
        />
      )}

      <aside
        className={`vendor-sidebar ${isMobileOpen ? "is-open" : ""}`}
        aria-label="Vendor sidebar"
      >
        <div className="vendor-sidebar__brand">
          <div className="vendor-sidebar__logo">
            <Store size={20} />
          </div>

          <div className="vendor-sidebar__brand-text">
            <strong>NEXAMART</strong>
            <span>VENDOR STUDIO</span>
          </div>

          <button
            type="button"
            className="vendor-sidebar__close"
            onClick={() => setIsMobileOpen(false)}
            aria-label="Close sidebar"
          >
            <X size={20} />
          </button>
        </div>

        <div className="vendor-sidebar__workspace">
          <span className="vendor-sidebar__workspace-icon">
            <Sparkles size={15} />
          </span>

          <div>
            <strong>Seller workspace</strong>
            <span>Storefront, orders and earnings</span>
          </div>

          <span className="vendor-sidebar__online" aria-hidden="true" />
        </div>

        <nav className="vendor-sidebar__navigation">
          <span className="vendor-sidebar__section-label">WORKSPACE</span>

          {NAVIGATION_ITEMS.map((item) => {
            const Icon = item.icon;

            return (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.end}
                onClick={() => setIsMobileOpen(false)}
                className={({ isActive }) =>
                  `vendor-sidebar__link ${isActive ? "is-active" : ""}`
                }
              >
                <Icon size={18} />
                <span>{item.label}</span>
                <ChevronLeft
                  size={14}
                  className="vendor-sidebar__active-indicator"
                  aria-hidden="true"
                />
              </NavLink>
            );
          })}
        </nav>

        <div className="vendor-sidebar__bottom">
          <div className="vendor-sidebar__owner">
            <span className="vendor-sidebar__avatar">
              {ownerName.charAt(0).toUpperCase()}
            </span>

            <div className="vendor-sidebar__owner-info">
              <strong>{ownerName}</strong>
              <span>{ownerEmail || "Vendor account"}</span>
            </div>
          </div>

          <button
            type="button"
            className="vendor-sidebar__logout"
            onClick={handleLogout}
            disabled={isLoggingOut}
          >
            <LogOut size={16} />
            <span>{isLoggingOut ? "Signing out..." : "Sign out"}</span>
          </button>

          <div className="vendor-sidebar__version">
            NexaMart Marketplace
          </div>
        </div>
      </aside>

      <div className="vendor-layout__main">
        <header className="vendor-topbar">
          <div className="vendor-topbar__left">
            <button
              type="button"
              className="vendor-topbar__menu"
              onClick={() => setIsMobileOpen(true)}
              aria-label="Open navigation"
              aria-expanded={isMobileOpen}
            >
              <Menu size={20} />
            </button>

            <div className="vendor-topbar__breadcrumb">
              <span>Vendor studio</span>
              <span aria-hidden="true">/</span>
              <strong>{activeItem?.label || "Workspace"}</strong>
            </div>
          </div>

          <div className="vendor-topbar__right">
            <span className="vendor-topbar__status">
              <span className="vendor-topbar__status-dot" aria-hidden="true" />
              Seller account
            </span>

            <div className="vendor-topbar__identity">
              <span className="vendor-topbar__avatar">
                {ownerName.charAt(0).toUpperCase()}
              </span>
              <span>{ownerName}</span>
            </div>
          </div>
        </header>

        <main className="vendor-layout__content" id="vendor-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
};

export default VendorLayout;
