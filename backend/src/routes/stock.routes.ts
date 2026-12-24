import { Router } from "express";
import * as stockController from "../controllers/stock.controller";
import { requireApiUser } from "../middleware/auth.middleware";
import { asyncHandler } from "../middleware/async-handler";
import { requirePermission } from "../middleware/permission.middleware";
import { z } from "zod";

const router = Router();
const reverseSchema = z.object({
  movementId: z.string().min(1),
  reason: z.string().trim().min(2),
});

router.get("/find", requireApiUser, requirePermission("stock:find"), asyncHandler(stockController.findStock));
router.get("/card", requireApiUser, requirePermission("stock:card:view"), asyncHandler(stockController.getStockCard));
router.post("/card", requireApiUser, requirePermission("stock:card:reverse"), (req, res, next) => {
  const parsed = reverseSchema.safeParse(req.body);
  if (!parsed.success) {
    next(parsed.error);
    return;
  }
  req.body = parsed.data;
  next();
}, asyncHandler(stockController.reverseStockMovement));
router.get("/", requireApiUser, requirePermission("stock:find"), asyncHandler(stockController.getStockByProduct));

export default router;
