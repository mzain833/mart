
import { Navigate, Outlet } from "react-router-dom";

import useAccount from "../../account/hooks/useAccount";
import { isVendor } from "../../../lib/roles";

const ProtectedVendorRoute = () => {
  const { currentUser, isAuthenticated, isLoading } = useAccount();

  if (isLoading) {
    return (
      <div className="nx-route-loading" role="status" aria-live="polite">
        Verifying vendor access...
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (!isVendor(currentUser)) {
    return <Navigate to="/vendor/apply" replace />;
  }

  return <Outlet />;
};

export default ProtectedVendorRoute;
