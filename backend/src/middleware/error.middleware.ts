import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import { ApiError } from "../errors/api-error";

export const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error instanceof ApiError) {
    res.status(error.status).json({
      error: {
        code: error.code,
        message: error.message,
        ...(error.details === undefined ? {} : { details: error.details }),
      },
    });
    return;
  }

  if (error instanceof ZodError) {
    res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: error.issues[0]?.message || "Invalid input provided.",
        details: error.issues,
      },
    });
    return;
  }

  if (error instanceof Error && error.name === "SetupRequiredError") {
    res.status(500).json({
      error: { code: "SETUP_REQUIRED", message: error.message },
    });
    return;
  }

  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "P2025"
  ) {
    res.status(404).json({
      error: { code: "NOT_FOUND", message: "Resource not found." },
    });
    return;
  }

  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "P2002"
  ) {
    res.status(409).json({
      error: { code: "DUPLICATE_RECORD", message: "A record with the same unique value already exists." },
    });
    return;
  }

  console.error("[API Error]", error);
  res.status(500).json({
    error: { code: "INTERNAL_ERROR", message: "An unexpected server error occurred." },
  });
};
