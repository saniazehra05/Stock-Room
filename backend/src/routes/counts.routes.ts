import { Router } from "express";
import * as countsController from "../controllers/counts.controller";
import { requireApiUser } from "../middleware/auth.middleware";
import { asyncHandler } from "../middleware/async-handler";
import { requirePermission } from "../middleware/permission.middleware";

const router = Router();
router.get("/", requireApiUser, requirePermission("count:submit"), asyncHandler(countsController.getBlindCount));
router.post("/", requireApiUser, requirePermission("count:submit"), asyncHandler(countsController.submitBlindCount));
router.post("/:id/approve", requireApiUser, requirePermission("count:approve"), asyncHandler(countsController.approveCount));
export default router;
