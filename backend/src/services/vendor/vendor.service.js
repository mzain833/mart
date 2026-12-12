import mongoose from "mongoose";

import Vendor from "../../models/vendor/Vendor.Model.js";
import User from "../../models/user/User.model.js";
import ApiError from "../../utils/ApiError.js";
import { HTTP_STATUS } from "../../constants/index.js";
import { createSlug } from "../../utils/slug.js";

const USER_ROLE_CUSTOMER = "customer";
const USER_ROLE_VENDOR = "vendor";

const REAPPLICABLE_STATUSES = Object.freeze(["rejected"]);

const generateUniqueSlug = async (
  businessName,
  session,
  excludedVendorId = null
) => {
  const baseSlug = createSlug(businessName);

  if (!baseSlug) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Business name must contain at least one English letter or number."
    );
  }

  let slug = baseSlug;
  let suffix = 1;

  while (
    await Vendor.exists({
      slug,
      ...(excludedVendorId
        ? { _id: { $ne: excludedVendorId } }
        : {}),
    }).session(session)
  ) {
    suffix += 1;
    slug = `${baseSlug}-${suffix}`;
  }

  return slug;
};

const handleDatabaseError = (error) => {
  if (error?.code === 11000) {
    throw new ApiError(
      HTTP_STATUS.CONFLICT,
      "A vendor application with these details already exists. Please try again."
    );
  }

  throw error;
};

const isReapplicant = (user, existingApplication) =>
  Boolean(
    existingApplication &&
      REAPPLICABLE_STATUSES.includes(existingApplication.status) &&
      (user.role === USER_ROLE_CUSTOMER ||
        (user.role === USER_ROLE_VENDOR &&
          user.vendorId?.toString() ===
            existingApplication._id.toString()))
  );

const createVendorApplication = async ({
  userId,
  businessName,
}) => {
  if (!mongoose.isValidObjectId(userId)) {
    throw new ApiError(
      HTTP_STATUS.UNAUTHORIZED,
      "A valid authenticated user is required."
    );
  }

  const normalizedBusinessName = businessName.trim();

  const session = await mongoose.startSession();

  let createdVendor;

  try {
    createdVendor = await session.withTransaction(async () => {
      const user = await User.findById(userId).session(session);

      if (!user || !user.isActive) {
        throw new ApiError(
          HTTP_STATUS.UNAUTHORIZED,
          "Your user account is unavailable."
        );
      }

      const existingApplication = await Vendor.findOne({
        ownerId: user._id,
      }).session(session);

      const canReapply = isReapplicant(user, existingApplication);

      if (!canReapply && (user.role !== USER_ROLE_CUSTOMER || user.vendorId)) {
        throw new ApiError(
          HTTP_STATUS.CONFLICT,
          "This account is not eligible to submit another vendor application."
        );
      }

      if (existingApplication && !canReapply) {
        throw new ApiError(
          HTTP_STATUS.CONFLICT,
          "A vendor application already exists for this account."
        );
      }

      const slug = await generateUniqueSlug(
        normalizedBusinessName,
        session,
        existingApplication?._id ?? null
      );

      if (existingApplication) {
        // A rejected application can be corrected and resubmitted without
        // creating a second vendor record for the same owner.
        existingApplication.businessName = normalizedBusinessName;
        existingApplication.slug = slug;
        existingApplication.status = "pending";
        existingApplication.statusHistory.push({
          previousStatus: "rejected",
          status: "pending",
          changedBy: user._id,
          reason: "Vendor application resubmitted.",
          changedAt: new Date(),
        });

        await existingApplication.save({ session });

        return existingApplication;
      }

      const [vendor] = await Vendor.create(
        [
          {
            businessName: normalizedBusinessName,
            slug,
            ownerId: user._id,
            status: "pending",
            commissionRate:
              mongoose.Types.Decimal128.fromString("0"),
            statusHistory: [
              {
                previousStatus: null,
                status: "pending",
                changedBy: user._id,
                reason: "Vendor application submitted.",
                changedAt: new Date(),
              },
            ],
          },
        ],
        { session }
      );

      return vendor;
    });
  } catch (error) {
    handleDatabaseError(error);
  } finally {
    await session.endSession();
  }

  if (!createdVendor) {
    throw new ApiError(
      HTTP_STATUS.INTERNAL_SERVER_ERROR,
      "Vendor application could not be created."
    );
  }

  return createdVendor.toObject();
};

const vendorService = {
  createVendorApplication,
};

export default vendorService;
