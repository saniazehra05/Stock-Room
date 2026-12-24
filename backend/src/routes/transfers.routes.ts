import { Router } from "express";
import * as movementController from "../controllers/movement.controller";
import { requireApiUser } from "../middleware/auth.middleware";
import { asyncHandler } from "../middleware/async-handler";
import { requirePermission } from "../middleware/permission.middleware";

const router = Router();
router.get("/", requireApiUser, requirePermission("transfers:view"), asyncHandler(movementController.getTransfers));
router.post("/", requireApiUser, requirePermission("dispatch:create"), asyncHandler(movementController.dispatch));
router.get("/:id", requireApiUser, requirePermission("transfers:view"), asyncHandler(movementController.getTransfer));
router.post("/:id/receive", requireApiUser, requirePermission("van:receive"), asyncHandler(movementController.receiveTransfer));
router.patch("/", requireApiUser, requirePermission("dispatch:create"), asyncHandler(movementController.closeTransfer));
export default router;
