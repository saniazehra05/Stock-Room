import { Router } from "express";
import * as movementController from "../controllers/movement.controller";
import { requireApiUser } from "../middleware/auth.middleware";
import { asyncHandler } from "../middleware/async-handler";
import { requirePermission } from "../middleware/permission.middleware";

const router = Router();
router.get("/", requireApiUser, requirePermission("dispatch:create"), asyncHandler(movementController.getDispatchOptions));
router.post("/", requireApiUser, requirePermission("dispatch:create"), asyncHandler(movementController.dispatch));
export default router;
