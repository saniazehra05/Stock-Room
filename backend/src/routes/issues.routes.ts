import { Router } from "express";
import * as movementController from "../controllers/movement.controller";
import { requireApiUser } from "../middleware/auth.middleware";
import { asyncHandler } from "../middleware/async-handler";
import { requirePermission } from "../middleware/permission.middleware";

const router = Router();
router.get("/", requireApiUser, requirePermission("issue:standard"), asyncHandler(movementController.listIssueOptions));
router.post("/", requireApiUser, requirePermission("issue:standard"), asyncHandler(movementController.issueStock));
export default router;
