import { Router } from "express";

export const unimplementedRouter = Router();

unimplementedRouter.use((req, res) => {
  res.status(501).json({
    error: {
      code: "NOT_IMPLEMENTED",
      message: `The Express route ${req.method} ${req.originalUrl} is not implemented yet.`,
    },
  });
});
