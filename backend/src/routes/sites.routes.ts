import { Router } from "express";
import * as sitesController from "../controllers/sites.controller";
import { requireApiUser } from "../middleware/auth.middleware";
import { asyncHandler } from "../middleware/async-handler";
import { requirePermission } from "../middleware/permission.middleware";

const router = Router();

router.get("/", requireApiUser, requirePermission("sites:manage"), asyncHandler(sitesController.list));
router.post("/", requireApiUser, requirePermission("sites:manage"), asyncHandler(sitesController.create));
router.patch("/", requireApiUser, requirePermission("sites:manage"), asyncHandler(sitesController.update));
router.patch("/:id", requireApiUser, requirePermission("sites:manage"), asyncHandler(sitesController.update));

export default router;
