
import { lazy, Suspense } from "react";
import {
  Navigate,
  Route,
  Routes,
} from "react-router-dom";
import { Toaster } from "sonner";

import ProtectedAccountRoute from "./features/account/components/ProtectedAccountRoute";
import ProtectedAdminRoute from "./features/admin/components/ProtectedAdminRoute";
import ProtectedVendorRoute from "./features/vendor/components/ProtectedVendorRoute";
import AdminLayout from "./features/admin/components/AdminLayout";
import VendorLayout from "./features/vendor/components/VendorLayout";

// Public pages
const HomePage = lazy(() => import("./pages/HomePage"));
const ContactPage = lazy(() => import("./features/contact/pages/ContactPage"));
const FaqPage = lazy(() => import("./features/faq/pages/FaqPage"));
const AboutPage = lazy(() => import("./pages/AboutPage"));
const ShopPage = lazy(() => import("./features/products/pages/ShopPage"));
const ProductDetailsPage = lazy(
  () => import("./features/products/pages/ProductDetailsPage")
);

const CartPage = lazy(() => import("./features/cart/pages/CartPage"));
const WishlistPage = lazy(() => import("./features/wishlist/pages/WishlistPage"));
const CheckoutPage = lazy(() => import("./features/checkout/pages/CheckoutPage"));
const OrderConfirmationPage = lazy(
  () => import("./features/checkout/pages/OrderConfirmationPage")
);

// Authentication and account pages
const LoginPage = lazy(() => import("./features/account/pages/LoginPage"));
const RegisterPage = lazy(() => import("./features/account/pages/RegisterPage"));
const ForgotPasswordPage = lazy(
  () => import("./features/account/pages/ForgotPasswordPage")
);
const ResetPasswordPage = lazy(
  () => import("./features/account/pages/ResetPasswordPage")
);
const VerifyEmailPage = lazy(
  () => import("./features/account/pages/VerifyEmailPage")
);

const VendorApplyPage = lazy(
  () => import("./features/vendor/pages/VendorApplyPage")
);

const VendorDashboard = lazy(
  () => import("./features/vendor/pages/VendorDashboard")
);

const VendorProfilePage = lazy(
  () => import("./features/vendor/pages/VendorProfilePage")
);

const VendorOrders = lazy(
  () => import("./features/vendor/pages/VendorOrders")
);

const VendorOrderDetails = lazy(
  () => import("./features/vendor/pages/VendorOrderDetails")
);

const VendorProducts = lazy(
  () => import("./features/vendor/pages/VendorProducts")
);

const VendorProductForm = lazy(
  () => import("./features/vendor/pages/VendorProductForm")
);

const VendorEarnings = lazy(
  () => import("./features/vendor/pages/VendorEarnings")
);

const VendorPayouts = lazy(
  () => import("./features/vendor/pages/VendorPayouts")
);

const VendorShowcasePage = lazy(
  () => import("./features/vendor/pages/VendorShowcasePage")
);

const AccountDashboard = lazy(
  () => import("./features/account/pages/AccountDashboard")
);
const ProfilePage = lazy(() => import("./features/account/pages/ProfilePage"));
const MyOrdersPage = lazy(() => import("./features/account/pages/MyOrdersPage"));
const OrderDetailsPage = lazy(
  () => import("./features/orders/pages/OrderDetailsPage")
);

// Admin pages
const AdminDashboard = lazy(
  () => import("./features/admin/pages/AdminDashboard")
);
const AdminProducts = lazy(
  () => import("./features/admin/pages/AdminProducts")
);
const AdminProductForm = lazy(
  () => import("./features/admin/pages/AdminProductForm")
);
const AdminCategories = lazy(
  () => import("./features/admin/pages/AdminCategories")
);
const AdminCategoryForm = lazy(
  () => import("./features/admin/pages/AdminCategoryForm")
);
const AdminOrders = lazy(
  () => import("./features/admin/pages/AdminOrders")
);
const AdminReturns = lazy(
  () => import("./features/admin/pages/AdminReturns")
);
const AdminReviews = lazy(
  () => import("./features/admin/pages/AdminReviews")
);
const AdminOrderDetails = lazy(
  () => import("./features/admin/pages/AdminOrderDetails")
);
const AdminCustomers = lazy(
  () => import("./features/admin/pages/AdminCustomers")
);
const AdminCustomerDetails = lazy(
  () => import("./features/admin/pages/AdminCustomerDetails")
);
const AdminShippingZones = lazy(
  () => import("./features/admin/pages/AdminShippingZones")
);
const AdminVendors = lazy(
  () => import("./features/admin/pages/AdminVendors")
);
const AdminVendorDetails = lazy(
  () => import("./features/admin/pages/AdminVendorDetails")
);
const AdminPayouts = lazy(
  () => import("./features/admin/pages/AdminPayouts")
);

function PageLoader() {
  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        minHeight: "60vh",
        display: "grid",
        placeItems: "center",
        padding: "32px 20px",
        color: "var(--color-text, #333)",
        fontSize: "14px",
        fontWeight: 500,
      }}
    >
      <span>Loading NexaMart...</span>
    </div>
  );
}

function App() {
  return (
    <>
      <Toaster position="top-right" richColors />

      <Suspense fallback={<PageLoader />}>
        <Routes>
          {/* Public routes */}
          <Route path="/" element={<HomePage />} />

          <Route path="/contact" element={<ContactPage />} />
          <Route path="/faq" element={<FaqPage />} />
          <Route path="/faqs" element={<FaqPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/shop" element={<ShopPage />} />
          <Route path="/categories" element={<ShopPage />} />

          <Route
            path="/new-arrivals"
            element={<ShopPage collection="new-arrivals" />}
          />

          <Route
            path="/best-sellers"
            element={<ShopPage collection="best-sellers" />}
          />

          <Route
            path="/product/:slug"
            element={<ProductDetailsPage />}
          />

          <Route path="/cart" element={<CartPage />} />
          <Route path="/wishlist" element={<WishlistPage />} />
          <Route path="/checkout" element={<CheckoutPage />} />

          <Route
            path="/order-confirmation/:orderId"
            element={<OrderConfirmationPage />}
          />

          {/* Authentication routes */}
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/verify-email" element={<VerifyEmailPage />} />

          {/* Vendor application (signed-in customers) */}
          <Route path="/vendor/apply" element={<VendorApplyPage />} />

          {/* Vendor showcase (Slice 0 placeholder) */}
          <Route path="/showcase" element={<VendorShowcasePage />} />

          {/* Protected customer routes */}
          <Route element={<ProtectedAccountRoute />}>
            <Route path="/account" element={<AccountDashboard />} />
            <Route path="/account/profile" element={<ProfilePage />} />
            <Route path="/account/orders" element={<MyOrdersPage />} />

            <Route
              path="/account/orders/:orderId"
              element={<OrderDetailsPage />}
            />
          </Route>

          {/* Protected vendor routes */}
          <Route element={<ProtectedVendorRoute />}>
            <Route element={<VendorLayout />}>
              <Route path="/vendor" element={<VendorDashboard />} />

              <Route path="/vendor/products" element={<VendorProducts />} />

              <Route
                path="/vendor/products/new"
                element={<VendorProductForm />}
              />

              <Route
                path="/vendor/products/:id/edit"
                element={<VendorProductForm />}
              />

              <Route path="/vendor/orders" element={<VendorOrders />} />

              <Route
                path="/vendor/orders/:orderId"
                element={<VendorOrderDetails />}
              />

              <Route path="/vendor/earnings" element={<VendorEarnings />} />

              <Route path="/vendor/payouts" element={<VendorPayouts />} />

              <Route
                path="/vendor/profile"
                element={<VendorProfilePage />}
              />
            </Route>
          </Route>

          {/* Protected admin routes */}
          <Route element={<ProtectedAdminRoute />}>
            <Route element={<AdminLayout />}>
              <Route path="/admin" element={<AdminDashboard />} />
              <Route path="/admin/products" element={<AdminProducts />} />

              <Route
                path="/admin/products/new"
                element={<AdminProductForm />}
              />

              <Route
                path="/admin/products/:id/edit"
                element={<AdminProductForm />}
              />

              <Route path="/admin/categories" element={<AdminCategories />} />

              <Route
                path="/admin/categories/new"
                element={<AdminCategoryForm />}
              />

              <Route
                path="/admin/categories/:id/edit"
                element={<AdminCategoryForm />}
              />

              <Route
                path="/admin/shipping-zones"
                element={<AdminShippingZones />}
              />

              <Route path="/admin/orders" element={<AdminOrders />} />

              <Route path="/admin/returns" element={<AdminReturns />} />

              <Route path="/admin/reviews" element={<AdminReviews />} />

              <Route
                path="/admin/orders/:orderId"
                element={<AdminOrderDetails />}
              />

              <Route path="/admin/customers" element={<AdminCustomers />} />

              <Route
                path="/admin/customers/:customerId"
                element={<AdminCustomerDetails />}
              />

              <Route path="/admin/vendors" element={<AdminVendors />} />

              <Route
                path="/admin/vendors/:vendorId"
                element={<AdminVendorDetails />}
              />

              <Route path="/admin/payouts" element={<AdminPayouts />} />
            </Route>
          </Route>

          {/* Fallback */}
          <Route
            path="*"
            element={<Navigate to="/" replace />}
          />
        </Routes>
      </Suspense>
    </>
  );
}

export default App;
