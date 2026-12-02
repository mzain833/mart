
import authService from "../../services/auth/auth.service.js";
import ApiResponse from "../../utils/ApiResponse.js";
import { HTTP_STATUS } from "../../constants/index.js";

const COOKIE_NAME = "nexamart_access_token";

const getCookieOptions = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
  path: "/",
  maxAge: 7 * 24 * 60 * 60 * 1000,
});

const register = async (req, res, next) => {
  try {
    await authService.register(req.body);

    return res.status(202).json(
      new ApiResponse(
        202,
        null,
        "If an account can be created, a verification email will be sent. Please check your inbox."
      )
    );
  } catch (error) {
    next(error);
  }
};

const verifyEmail = async (req, res, next) => {
  try {
    await authService.verifyEmail(req.body.token);

    return res.status(HTTP_STATUS.OK).json(
      new ApiResponse(
        HTTP_STATUS.OK,
        null,
        "Email verified successfully. Please sign in."
      )
    );
  } catch (error) {
    next(error);
  }
};

const resendVerification = async (req, res, next) => {
  try {
    await authService.resendVerification(req.body.email);

    return res.status(HTTP_STATUS.OK).json(
      new ApiResponse(
        HTTP_STATUS.OK,
        null,
        "If an unverified account exists, a verification email will be sent."
      )
    );
  } catch (error) {
    next(error);
  }
};

const login = async (req, res, next) => {
  try {
    const { user, token } = await authService.login(req.body);

    res.cookie(COOKIE_NAME, token, getCookieOptions());

    return res.status(HTTP_STATUS.OK).json(
      new ApiResponse(
        HTTP_STATUS.OK,
        { user },
        "Signed in successfully."
      )
    );
  } catch (error) {
    next(error);
  }
};

const logout = (req, res) => {
  const options = getCookieOptions();
  delete options.maxAge;

  res.clearCookie(COOKIE_NAME, options);

  return res.status(HTTP_STATUS.OK).json(
    new ApiResponse(
      HTTP_STATUS.OK,
      null,
      "Signed out successfully."
    )
  );
};

const authController = {
  register,
  verifyEmail,
  resendVerification,
  login,
  logout,
};

export default authController;
