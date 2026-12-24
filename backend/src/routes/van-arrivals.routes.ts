import { Router } from "express";
import * as movementController from "../controllers/movement.controller";
import { requireApiUser } from "../middleware/auth.middleware";
import { asyncHandler } from "../middleware/async-handler";
import { requirePermission } from "../middleware/permission.middleware";

const router = Router();
router.get("/", requireApiUser, requirePermission("van:receive"), asyncHandler(movementController.getPendingArrivals));
router.post("/", requireApiUser, requirePermission("van:receive"), asyncHandler(movementController.receiveTransfer));
export default router;
