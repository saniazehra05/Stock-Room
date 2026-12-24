import { Router } from "express";
import * as returnsController from "../controllers/returns.controller";
import { requireApiUser } from "../middleware/auth.middleware";
import { asyncHandler } from "../middleware/async-handler";
import { requirePermission } from "../middleware/permission.middleware";

const router = Router();
router.get("/", requireApiUser, requirePermission("expiring:view"), asyncHandler(returnsController.getExpiringReturns));
router.post("/", requireApiUser, requirePermission("returns:manage"), asyncHandler(returnsController.manageSupplierReturn));
export default router;
