import { Router } from "express";
import * as authController from "../controllers/auth.controller";
import { requireApiUser } from "../middleware/auth.middleware";
import { asyncHandler } from "../middleware/async-handler";
import { authRateLimit } from "../middleware/rate-limit.middleware";

const router = Router();

router.get("/organization-sites", asyncHandler(authController.getOrganizationSites));
router.post("/login", authRateLimit, asyncHandler(authController.login));
router.get("/me", asyncHandler(authController.getCurrentUser));
router.patch("/me", requireApiUser, asyncHandler(authController.switchActiveSite));
router.post("/logout", asyncHandler(authController.logout));
router.post("/change-password", requireApiUser, asyncHandler(authController.changePassword));
router.post("/signup", authRateLimit, asyncHandler(authController.signup));

export default router;
