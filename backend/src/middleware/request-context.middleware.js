// Attaches a request id to every request, echoes it back on the response and
// emits one structured completion log line. The id is propagated end to end so
// request logs and error logs can be correlated without a request body.
import { randomUUID } from "node:crypto";

import logger from "../utils/logger.js";

const REQUEST_ID_HEADER = "x-request-id";
const REQUEST_ID_PATTERN = /^[A-Za-z0-9._:-]{8,128}$/;

const resolveRequestId = (headerValue) => {
  if (
    typeof headerValue === "string" &&
    REQUEST_ID_PATTERN.test(headerValue.trim())
  ) {
    return headerValue.trim();
  }

  return randomUUID();
};

const requestContext = (req, res, next) => {
  req.id = resolveRequestId(req.get(REQUEST_ID_HEADER));
  req.startedAt = process.hrtime.bigint();

  res.setHeader("X-Request-Id", req.id);

  res.on("finish", () => {
    const durationMs =
      Number(process.hrtime.bigint() - req.startedAt) / 1_000_000;

    logger.info("http.request.completed", {
      requestId: req.id,
      method: req.method,
      // Never log query strings; URLs can contain recovery or session tokens.
      path: req.originalUrl?.split("?")[0],
      statusCode: res.statusCode,
      durationMs: Math.round(durationMs * 100) / 100,
    });
  });

  next();
};

export { REQUEST_ID_HEADER };
export default requestContext;
