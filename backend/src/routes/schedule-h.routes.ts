import { Router } from "express";
import * as scheduleController from "../controllers/schedule-h.controller";
import { asyncHandler } from "../middleware/async-handler";
import { requireApiUser } from "../middleware/auth.middleware";
import { requirePermission } from "../middleware/permission.middleware";

const router = Router();
router.get("/", requireApiUser, requirePermission("schedule_h:view"), asyncHandler(scheduleController.list));
export default router;
