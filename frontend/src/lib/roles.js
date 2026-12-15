
export const USER_ROLES = Object.freeze([
  "customer",
  "vendor",
  "admin",
  "super_admin",
]);

export const isVendor = (user) => user?.role === "vendor";
export const isAdmin = (user) => user?.role === "admin";
export const isSuperAdmin = (user) => user?.role === "super_admin";

export const isAdminOrSuperAdmin = (user) =>
  isAdmin(user) || isSuperAdmin(user);

export const canAccessVendorPortal = (user) => isVendor(user);
export const canAccessAdminPortal = (user) => isAdminOrSuperAdmin(user);
export const canAccessSuperAdminActions = (user) => isSuperAdmin(user);
