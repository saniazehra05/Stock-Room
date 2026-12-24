import { Router } from "express";
import * as suppliersController from "../controllers/suppliers.controller";
import { requireApiUser } from "../middleware/auth.middleware";
import { asyncHandler } from "../middleware/async-handler";
import { requirePermission } from "../middleware/permission.middleware";

const router = Router();

router.get("/", requireApiUser, requirePermission("suppliers:manage"), asyncHandler(suppliersController.list));
router.post("/", requireApiUser, requirePermission("suppliers:manage"), asyncHandler(suppliersController.create));
router.patch("/", requireApiUser, requirePermission("suppliers:manage"), asyncHandler(suppliersController.update));

export default router;
