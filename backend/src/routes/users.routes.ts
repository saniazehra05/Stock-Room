import { Router } from "express";
import * as usersController from "../controllers/users.controller";
import { asyncHandler } from "../middleware/async-handler";
import { requireApiUser } from "../middleware/auth.middleware";
import { requirePermission } from "../middleware/permission.middleware";

const router = Router();
router.use(requireApiUser, requirePermission("users:manage"));
router.get("/", asyncHandler(usersController.list));
router.post("/", asyncHandler(usersController.create));
router.patch("/:id", asyncHandler(usersController.setActive));

export default router;
