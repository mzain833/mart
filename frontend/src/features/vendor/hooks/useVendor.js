import useAccount from "../../account/hooks/useAccount";
import { isAdmin, isSuperAdmin, isVendor } from "../../../lib/roles";

/**
 * Vendor-scoped auth helpers built on the shared account snapshot.
 * The vendor is resolved server-side; the client only reflects role/vendorId.
 */
export function useVendor() {
  const { currentUser, isAuthenticated, isLoading } = useAccount();

  const vendorId = currentUser?.vendorId ?? null;

  return {
    currentUser,
    isAuthenticated,
    isLoading,
    vendorId,
    isCustomer: currentUser?.role === "customer",
    isAdmin: isAdmin(currentUser),
    isSuperAdmin: isSuperAdmin(currentUser),
    isVendor: isVendor(currentUser),
    hasVendorScope: Boolean(vendorId),
  };
}

export default useVendor;
