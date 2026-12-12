import ApiError from "../utils/ApiError.js";
import { HTTP_STATUS } from "../constants/index.js";

const authorizeSuperAdmin = (req, res, next) => {
  if (!req.user || req.user.role !== "super_admin") {
    return next(
      new ApiError(
        HTTP_STATUS.FORBIDDEN,
        "Super-Admin permission is required to perform this action."
      )
    );
  }

  return next();
};

export default authorizeSuperAdmin;