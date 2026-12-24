import multer from "multer";
import { Router } from "express";
import * as importsController from "../controllers/imports.controller";
import { ApiError } from "../errors/api-error";
import { asyncHandler } from "../middleware/async-handler";
import { requireApiUser } from "../middleware/auth.middleware";
import { requirePermission } from "../middleware/permission.middleware";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
});
const parseUpload: import("express").RequestHandler = (req, res, next) => {
  upload.single("file")(req, res, (error) => {
    if (error instanceof multer.MulterError) {
      if (error.code === "LIMIT_FILE_SIZE") {
        next(new ApiError(413, "FILE_TOO_LARGE", "Import files must be 10 MB or smaller."));
        return;
      }
      next(new ApiError(400, "INVALID_FILE", "The uploaded file could not be processed."));
      return;
    }
    if (error) {
      next(error);
      return;
    }
    next();
  });
};

const router = Router();
router.get("/", requireApiUser, requirePermission("import:manage"), asyncHandler(importsController.list));
router.post(
  "/",
  requireApiUser,
  requirePermission("import:manage"),
  parseUpload,
  asyncHandler(importsController.process)
);
export default router;
