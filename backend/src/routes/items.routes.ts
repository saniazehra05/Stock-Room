import { Router } from "express";
import * as itemsController from "../controllers/items.controller";
import { requireApiUser } from "../middleware/auth.middleware";
import { asyncHandler } from "../middleware/async-handler";
import { requirePermission } from "../middleware/permission.middleware";

const router = Router();

router.get("/", requireApiUser, requirePermission("items:view"), asyncHandler(itemsController.list));
router.post("/", requireApiUser, requirePermission("items:manage"), asyncHandler(itemsController.create));
router.get("/:id", requireApiUser, requirePermission("items:view"), asyncHandler(itemsController.getById));
router.patch("/:id", requireApiUser, requirePermission("items:manage"), asyncHandler(itemsController.update));

export default router;
