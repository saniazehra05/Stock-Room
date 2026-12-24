import { Router } from "express";
import * as adjustmentsController from "../controllers/adjustments.controller";
import { asyncHandler } from "../middleware/async-handler";
import { requireApiUser } from "../middleware/auth.middleware";
import { requirePermission } from "../middleware/permission.middleware";

const router = Router();
router.get("/", requireApiUser, requirePermission("adjust:create"), asyncHandler(adjustmentsController.list));
router.post("/", requireApiUser, requirePermission("adjust:create"), asyncHandler(adjustmentsController.create));
export default router;
