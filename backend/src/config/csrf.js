
// import crypto from "node:crypto";
// import { doubleCsrf } from "csrf-csrf";

// const isProduction = process.env.NODE_ENV === "production";

// export const CSRF_SESSION_COOKIE = isProduction
//   ? "__Host-nexamart-csrf-session"
//   : "nexamart_csrf_session";

// export const CSRF_TOKEN_COOKIE = isProduction
//   ? "__Host-nexamart-csrf-token"
//   : "nexamart_csrf_token";

// export const initializeCsrfSession = (req, res, next) => {
//   if (!req.cookies?.[CSRF_SESSION_COOKIE]) {
//     res.cookie(
//       CSRF_SESSION_COOKIE,
//       crypto.randomBytes(32).toString("hex"),
//       {
//         httpOnly: true,
//         secure: isProduction,
//         sameSite: isProduction ? "none" : "lax",
//         path: "/",
//         maxAge: 7 * 24 * 60 * 60 * 1000,
//       }
//     );
//   }

//   next();
// };

// const csrfSecret = process.env.CSRF_SECRET;

// if (!csrfSecret || Buffer.byteLength(csrfSecret, "utf8") < 32) {
//   throw new Error("CSRF_SECRET must contain at least 32 bytes.");
// }

// const csrf = doubleCsrf({
//   getSecret: () => csrfSecret,

//   getSessionIdentifier: (req) =>
//     req.cookies?.[CSRF_SESSION_COOKIE],

//   cookieName: CSRF_TOKEN_COOKIE,

//   cookieOptions: {
//     httpOnly: true,
//     secure: isProduction,
//     sameSite: isProduction ? "none" : "lax",
//     path: "/",
//     maxAge: 7 * 24 * 60 * 60 * 1000,
//   },

//   ignoredMethods: ["GET", "HEAD", "OPTIONS"],

//   getCsrfTokenFromRequest: (req) =>
//     req.headers["x-csrf-token"],
// });

// export const generateCsrfToken = csrf.generateCsrfToken;
// export const csrfProtection = csrf.doubleCsrfProtection;
 


import crypto from "node:crypto";
import { doubleCsrf } from "csrf-csrf";

const isProduction = process.env.NODE_ENV === "production";

export const CSRF_SESSION_COOKIE = isProduction
  ? "__Host-nexamart-csrf-session"
  : "nexamart_csrf_session";

export const CSRF_TOKEN_COOKIE = isProduction
  ? "__Host-nexamart-csrf-token"
  : "nexamart_csrf_token";

export const initializeCsrfSession = (req, res, next) => {
  req.cookies ??= {};

  let sessionIdentifier = req.cookies[CSRF_SESSION_COOKIE];

  if (!sessionIdentifier) {
    sessionIdentifier = crypto.randomBytes(32).toString("hex");

    res.cookie(CSRF_SESSION_COOKIE, sessionIdentifier, {
      httpOnly: true,
      secure: isProduction,
      sameSite: isProduction ? "none" : "lax",
      path: "/",
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    // Make the newly created session available to CSRF
    // token generation during this same request.
    req.cookies[CSRF_SESSION_COOKIE] = sessionIdentifier;
  }

  return next();
};

const csrfSecret = process.env.CSRF_SECRET;

if (!csrfSecret || Buffer.byteLength(csrfSecret, "utf8") < 32) {
  throw new Error("CSRF_SECRET must contain at least 32 bytes.");
}

const csrf = doubleCsrf({
  getSecret: () => csrfSecret,

  getSessionIdentifier: (req) =>
    req.cookies?.[CSRF_SESSION_COOKIE],

  cookieName: CSRF_TOKEN_COOKIE,

  cookieOptions: {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? "none" : "lax",
    path: "/",
    maxAge: 7 * 24 * 60 * 60 * 1000,
  },

  ignoredMethods: ["GET", "HEAD", "OPTIONS"],

  getCsrfTokenFromRequest: (req) =>
    req.headers["x-csrf-token"],
});

export const generateCsrfToken = csrf.generateCsrfToken;
export const csrfProtection = csrf.doubleCsrfProtection;
