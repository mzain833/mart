
import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";

import User from "../../models/user/User.model.js";
import emailService from "../email/email.service.js";
import ApiError from "../../utils/ApiError.js";
import { HTTP_STATUS } from "../../constants/index.js";

const DUMMY_PASSWORD_HASH = bcrypt.hashSync(
  "nexamart-authentication-timing-check",
  12
);

const INVALID_CREDENTIALS_MESSAGE =
  "Invalid email address or password.";

const VERIFICATION_EXPIRY_MS = 30 * 60 * 1000;

const normalizeEmail = (email) =>
  email.trim().toLowerCase();

const generateToken = (user) => {
  if (!process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET is not configured.");
  }

  return jwt.sign(
    {
      sub: user._id.toString(),
      role: user.role,
    },
    process.env.JWT_SECRET,
    {
      expiresIn: process.env.JWT_EXPIRES_IN || "7d",
      issuer: "nexamart-api",
      audience: "nexamart-client",
    }
  );
};

const sanitizeUser = (user) => {
  const userData = user.toObject();

  delete userData.password;
  delete userData.emailVerificationTokenHash;
  delete userData.emailVerificationExpiresAt;

  return userData;
};

const createVerificationToken = () => {
  const token = crypto.randomBytes(32).toString("hex");

  return {
    token,
    tokenHash: crypto
      .createHash("sha256")
      .update(token)
      .digest("hex"),
    expiresAt: new Date(Date.now() + VERIFICATION_EXPIRY_MS),
  };
};

const sendVerification = async (user) => {
  if (!process.env.CLIENT_URL) {
    throw new Error("CLIENT_URL is not configured.");
  }

  const { token, tokenHash, expiresAt } =
    createVerificationToken();

  const result = await User.updateOne(
    { _id: user._id, isActive: true },
    {
      $set: {
        emailVerified: false,
        emailVerificationTokenHash: tokenHash,
        emailVerificationExpiresAt: expiresAt,
      },
    }
  );

  if (result.matchedCount !== 1) {
    throw new Error("Unable to update verification record.");
  }

  const verificationUrl = new URL(
    "/verify-email",
    process.env.CLIENT_URL
  );

  verificationUrl.searchParams.set("token", token);

  await emailService.sendVerificationEmail({
    email: user.email,
    fullName: user.fullName,
    verificationUrl: verificationUrl.toString(),
  });
};

const getStoredVerificationStatus = async (userId) => {
  const record = await User.collection.findOne(
    { _id: userId },
    {
      projection: {
        emailVerified: 1,
      },
    }
  );

  return record?.emailVerified;
};

const register = async (values) => {
  const email = normalizeEmail(values.email);

  let user = await User.findOne({ email });

  if (user) {
    if (!user.isActive) {
      return;
    }

    const verificationStatus =
      await getStoredVerificationStatus(user._id);

    if (verificationStatus !== true) {
      await sendVerification(user);
    }

    return;
  }

  user = new User({
    fullName: values.fullName,
    email,
    phone: values.phone,
    password: values.password,
    role: "customer",
    isActive: true,
    emailVerified: false,
  });

  await user.save();

  await sendVerification(user);
};

const verifyEmail = async (token) => {
  if (
    typeof token !== "string" ||
    !/^[a-f0-9]{64}$/i.test(token)
  ) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Verification link is invalid or has expired."
    );
  }

  const tokenHash = crypto
    .createHash("sha256")
    .update(token)
    .digest("hex");

  const user = await User.findOne({
    emailVerificationTokenHash: tokenHash,
    emailVerificationExpiresAt: {
      $gt: new Date(),
    },
    emailVerified: false,
    isActive: true,
  }).select(
    "+emailVerificationTokenHash +emailVerificationExpiresAt"
  );

  if (!user) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Verification link is invalid or has expired."
    );
  }

  user.emailVerified = true;
  user.emailVerificationTokenHash = undefined;
  user.emailVerificationExpiresAt = undefined;

  await user.save();

  return true;
};

const resendVerification = async (email) => {
  const normalizedEmail = normalizeEmail(email);

  const user = await User.findOne({
    email: normalizedEmail,
    isActive: true,
  });

  if (!user) {
    return;
  }

  const verificationStatus =
    await getStoredVerificationStatus(user._id);

  if (verificationStatus === true) {
    return;
  }

  await sendVerification(user);
};

const login = async ({ email, password }) => {
  const normalizedEmail = normalizeEmail(email);

  const user = await User.findOne({
    email: normalizedEmail,
  }).select("+password");

  const passwordMatches = user
    ? await user.comparePassword(password)
    : await bcrypt.compare(password, DUMMY_PASSWORD_HASH);

  if (
    !user ||
    !passwordMatches ||
    !user.isActive
  ) {
    throw new ApiError(
      HTTP_STATUS.UNAUTHORIZED,
      INVALID_CREDENTIALS_MESSAGE
    );
  }

  // Customer accounts must have a verified email.
  // Existing administrator login remains compatible.
  if (
    user.role === "customer" &&
    user.emailVerified !== true
  ) {
    throw new ApiError(
      HTTP_STATUS.FORBIDDEN,
      "Please verify your email address before signing in."
    );
  }

  return {
    user: sanitizeUser(user),
    token: generateToken(user),
  };
};

const updateProfile = async (userId, values) => {
  const user = await User.findByIdAndUpdate(
    userId,
    {
      $set: {
        fullName: values.fullName,
        phone: values.phone,
      },
    },
    {
      new: true,
      runValidators: true,
    }
  ).select(
    "_id fullName email phone role isActive emailVerified createdAt updatedAt"
  );

  if (!user) {
    throw new ApiError(
      HTTP_STATUS.NOT_FOUND,
      "User account not found."
    );
  }

  return user;
};

const authService = {
  register,
  verifyEmail,
  resendVerification,
  login,
  updateProfile,
};

export default authService;
