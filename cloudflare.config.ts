import { bindings, defineConfig, exports } from "cf/config";

/**
 * All of 1Lab is one Worker: the built client as static assets, and the API (server/worker.ts), which hands each
 * request to one Durable Object running the Express app next to its own SQLite.
 */
export default defineConfig({
  accountId: "4dc5a165a1b4a545c3c4dc78b682adbb",
  worker: {
    name: "1-lab-api",
    entrypoint: "server/worker.ts",
    compatibilityDate: "2026-12-01",
    compatibilityFlags: ["nodejs_compat"],
    // Reachable only through the Pages project that holds the public address (pages/).
    workersDev: false,
    previewUrls: false,
    observability: { enabled: true },
    assets: { notFoundHandling: "single-page-application", runWorkerFirst: ["/api/*"] },
    exports: { Server: exports.durableObject({ storage: "sqlite" }) },
    env: {
      SERVER: bindings.durableObject({ worker: "1-lab-api", exportName: "Server" }),
      // Requests per visitor per minute, checked before the app is reached.
      FLOOD: bindings.rateLimit({ namespace: "1101", simple: { limit: 300, period: 60 } }),
      // Where Google sends people back after signing in. Register <APP_ORIGIN>/api/callback with the Google OAuth
      // client; change both together when the app moves to its own domain.
      APP_ORIGIN: bindings.text("https://1-lab.pages.dev"),
      // Paddle, the live account. These four are public: the price id and the client token are meant for the browser.
      PADDLE_ENV: bindings.text("production"),
      PADDLE_PRICE_ID: bindings.text("pri_01ma6s08std27f8z1j8fxm53cs"),
      PADDLE_CLIENT_TOKEN: bindings.text("live_8a1638fab0849a36e71c0ae6655"),
      // The webhook destination; the server reads its signing secret from Paddle with the API key.
      PADDLE_NOTIFICATION_SETTING_ID: bindings.text("ntfset_01ma6s73qcezwje2gddmzhvh9a"),
      // Secrets: `cf workers secrets update <NAME> --worker 1-lab-api`.
      SESSION_SECRET: bindings.secret(),
      AI_API_KEY: bindings.secret(),
      PADDLE_API_KEY: bindings.secret(),
      // "Continue with Google" shows itself only while these are set.
      GOOGLE_CLIENT_ID: bindings.secret(),
      GOOGLE_CLIENT_SECRET: bindings.secret(),
    },
  },
});
