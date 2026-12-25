import "dotenv/config";
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import swaggerUi from "swagger-ui-express";
import { swaggerSpec } from "./config/swagger";
import { errorHandler } from "./middleware/error.middleware";
import { notFoundHandler } from "./middleware/not-found.middleware";
import authRouter from "./routes/auth.routes";
import adjustmentsRouter from "./routes/adjustments.routes";
import dashboardRouter from "./routes/dashboard.routes";
import healthRouter from "./routes/health.routes";
import itemsRouter from "./routes/items.routes";
import sitesRouter from "./routes/sites.routes";
import suppliersRouter from "./routes/suppliers.routes";
import usersRouter from "./routes/users.routes";
import stockRouter from "./routes/stock.routes";
import receiptsRouter from "./routes/receipts.routes";
import transfersRouter from "./routes/transfers.routes";
import dispatchRouter from "./routes/dispatch.routes";
import arrivalsRouter from "./routes/van-arrivals.routes";
import issuesRouter from "./routes/issues.routes";
import importsRouter from "./routes/import.routes";
import ordersRouter from "./routes/orders.routes";
import requestsRouter from "./routes/requests.routes";
import scheduleHRoutes from "./routes/schedule-h.routes";
import countsRouter from "./routes/counts.routes";
import approvalsRouter from "./routes/approvals.routes";
import returnsRouter from "./routes/returns.routes";
import { unimplementedRouter } from "./routes/unimplemented.routes";
import { apiRateLimit } from "./middleware/rate-limit.middleware";
import { notifyStockChangesAfterCommit } from "./realtime/stock-realtime";

const app = express();
const allowedOrigin = process.env.FRONTEND_URL || "http://localhost:3000";
const trustedProxy = process.env.TRUST_PROXY?.trim();

app.disable("x-powered-by");
if (trustedProxy?.toLowerCase() === "true") {
  app.set("trust proxy", 1);
} else if (trustedProxy && trustedProxy.toLowerCase() !== "false") {
  const hopCount = /^\d+$/.test(trustedProxy) ? Number(trustedProxy) : trustedProxy;
  app.set("trust proxy", hopCount);
} else if (!trustedProxy && process.env.NODE_ENV === "production") {
  app.set("trust proxy", 1);
}
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        baseUri: ["'self'"],
        fontSrc: ["'self'", "data:"],
        formAction: ["'self'"],
        frameAncestors: ["'self'"],
        imgSrc: ["'self'", "data:"],
        objectSrc: ["'none'"],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
      },
    },
  })
);
app.use(cors({ origin: allowedOrigin, credentials: true }));
app.use(express.json({ limit: "1mb", strict: true }));
app.use(cookieParser());
app.use("/api", apiRateLimit);
app.use(notifyStockChangesAfterCommit);

app.get("/api/docs.json", (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json(swaggerSpec);
});
app.use(
  "/api/docs",
  swaggerUi.serve,
  swaggerUi.setup(swaggerSpec, {
    customSiteTitle: "StockRoom API Documentation",
    swaggerOptions: {
      persistAuthorization: true,
      withCredentials: true,
    },
  })
);

app.use("/api/health", healthRouter);
app.use("/api/v1/health", healthRouter);
app.use("/api/auth", authRouter);
app.use("/api/v1/auth", authRouter);
app.use("/api/items", itemsRouter);
app.use("/api/v1/products", itemsRouter);
app.use("/api/dashboard", dashboardRouter);
app.use("/api/setup/sites", sitesRouter);
app.use("/api/setup/suppliers", suppliersRouter);
app.use("/api/setup/users", usersRouter);
app.use("/api/setup/import", importsRouter);
app.use("/api/movement/orders", ordersRouter);
app.use("/api/movement/requests", requestsRouter);
app.use("/api/stock", stockRouter);
app.use("/api/v1/stock", stockRouter);
app.use("/api/movement/receive", receiptsRouter);
app.use("/api/v1/receipts", receiptsRouter);
app.use("/api/movement/transfers", transfersRouter);
app.use("/api/movement/dispatch", dispatchRouter);
app.use("/api/v1/transfers", transfersRouter);
app.use("/api/movement/van-arrivals", arrivalsRouter);
app.use("/api/movement/issue", issuesRouter);
app.use("/api/v1/issues", issuesRouter);
app.use("/api/control/count", countsRouter);
app.use("/api/v1/counts", countsRouter);
app.use("/api/control/approvals", approvalsRouter);
app.use("/api/control/adjust", adjustmentsRouter);
app.use("/api/control/schedule-h", scheduleHRoutes);
app.use("/api/control/expiring", returnsRouter);
app.use("/api/v1/reports/returns", returnsRouter);

for (const path of [
  "/api/control",
  "/api/movement",
]) {
  app.use(path, unimplementedRouter);
}

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
