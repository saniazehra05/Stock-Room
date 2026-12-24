import { Router } from "express";
import * as dashboardController from "../controllers/dashboard.controller";
import { requireApiUser } from "../middleware/auth.middleware";
import { asyncHandler } from "../middleware/async-handler";

const router = Router();

router.get("/", requireApiUser, asyncHandler(dashboardController.getSummary));

export default router;
