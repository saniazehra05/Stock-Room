import { Router } from "express";
import * as requestsController from "../controllers/requests.controller";
import { asyncHandler } from "../middleware/async-handler";
import { requireApiUser } from "../middleware/auth.middleware";
import { requirePermission } from "../middleware/permission.middleware";

const router = Router();
router.get("/", requireApiUser, requirePermission("requests:view"), asyncHandler(requestsController.list));
router.post("/", requireApiUser, requirePermission("requests:create"), asyncHandler(requestsController.create));
export default router;
