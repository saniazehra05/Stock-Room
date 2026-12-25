import "dotenv/config";
import { createServer } from "node:http";
import app from "./app";
import { Server } from "socket.io";
import { attachStockRealtime } from "./realtime/stock-realtime";

const port = Number(process.env.PORT || 4000);
const allowedOrigin = process.env.FRONTEND_URL || "http://localhost:3000";
const httpServer = createServer(app);
const socketServer = new Server(httpServer, {
  cors: { origin: allowedOrigin, credentials: true },
});

attachStockRealtime(socketServer);

httpServer.listen(port, () => {
  console.log(`StockRoom backend listening on http://localhost:${port}`);
});
