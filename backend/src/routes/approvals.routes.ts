import { Router } from "express";
import * as countsController from "../controllers/counts.controller";
import { requireApiUser } from "../middleware/auth.middleware";
import { asyncHandler } from "../middleware/async-handler";
import { requirePermission } from "../middleware/permission.middleware";

const router = Router();
router.get("/", requireApiUser, requirePermission("count:approve"), asyncHandler(countsController.getApprovals));
router.post("/", requireApiUser, requirePermission("count:approve"), asyncHandler(countsController.decideApproval));
export default router;
