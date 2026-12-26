import express, { type Request, type Response, type NextFunction } from "express";
import { registerRoutes } from "./routes";
import { LimitReached, spend } from "./limits";
import { registerAuthRoutes, setupAuth } from "./auth";
import { registerBillingRoutes, registerBillingWebhook } from "./billing";

export async function createApp() {
  const app = express();
  app.disable("x-powered-by");
  // Before the JSON parser (Paddle signs the raw bytes) and the write allowance (Paddle's retries
  // come from a few addresses and must never be refused).
  registerBillingWebhook(app);
  app.use(express.json({ limit: "100kb" }));

  app.use((req, res, next) => {
    const start = Date.now();
    res.on("finish", () => {
      console.log(`${req.method} ${req.path} ${res.statusCode} in ${Date.now() - start}ms`);
    });
    next();
  });

  await setupAuth(app);
  app.use("/api", (req, _res, next) => {
    if (req.method !== "GET" && req.method !== "HEAD") spend(req, "write");
    next();
  });
  // After the write allowance, so renaming and deleting count against it like any other write.
  registerAuthRoutes(app);
  registerBillingRoutes(app);
  await registerRoutes(app);

  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  app.use((err: any, _req: Request, res: Response, next: NextFunction) => {
    console.error("Unhandled error:", err);
    if (res.headersSent) return next(err);
    const status = err.status || err.statusCode || 500;
    // A day's limit says so, with what the person can do: the client keeps it on screen. Other 429s don't.
    const limit = err instanceof LimitReached && { limit: true, action: err.action };
    res.status(status).json({ error: status < 500 ? err.message : "Something went wrong", ...limit });
  });

  return app;
}
