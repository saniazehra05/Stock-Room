import { Router } from "express";
import * as ordersController from "../controllers/orders.controller";
import { asyncHandler } from "../middleware/async-handler";
import { requireApiUser } from "../middleware/auth.middleware";
import { requirePermission } from "../middleware/permission.middleware";

const router = Router();
router.get("/", requireApiUser, requirePermission("po:view"), asyncHandler(ordersController.list));
router.post("/", requireApiUser, requirePermission("po:create"), asyncHandler(ordersController.create));
export default router;
