import express from "express";

import healthController from "../../controllers/health/health.controller.js";

const router = express.Router();

router.get("/", healthController.liveness);
router.get("/ready", healthController.readiness);

export default router;
