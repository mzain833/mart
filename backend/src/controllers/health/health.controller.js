import { HTTP_STATUS } from "../../constants/index.js";
import healthService from "../../services/health/health.service.js";

const liveness = (req, res) => {
  res.status(HTTP_STATUS.OK).json({
    success: true,
    message: "NexaMart API is operational.",
    environment: process.env.NODE_ENV || "development",
  });
};

const readiness = async (req, res, next) => {
  try {
    const result = await healthService.getReadiness();
    const statusCode = result.ready
      ? HTTP_STATUS.OK
      : HTTP_STATUS.SERVICE_UNAVAILABLE;

    return res.status(statusCode).json({
      success: result.ready,
      status: result.ready ? "ready" : "not_ready",
      message: result.ready
        ? "NexaMart API is ready."
        : "NexaMart API is not ready.",
      checks: result.checks,
    });
  } catch (error) {
    return next(error);
  }
};

const healthController = {
  liveness,
  readiness,
};

export default healthController;
