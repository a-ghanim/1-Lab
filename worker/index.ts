import { DurableObject } from "cloudflare:workers";

// Runs 1Lab's Express server (the repo's Dockerfile) in Cloudflare Containers.
// Sessions live in Postgres, so any instance can serve any request.

const PORT = 5000;
const INSTANCE_COUNT = 2;
const INACTIVITY_TIMEOUT_MS = 30 * 60 * 1000;

// Worker secrets handed to the app at start. Set by the deploy workflow from GitHub secrets.
const APP_ENV_KEYS = [
  "DATABASE_URL",
  "SESSION_SECRET",
  "OIDC_ISSUER_URL",
  "OIDC_CLIENT_ID",
  "ANTHROPIC_API_KEY",
  "APP_ORIGIN",
] as const;

type Env = Partial<Record<(typeof APP_ENV_KEYS)[number], string>> & {
  APP: DurableObjectNamespace<App>;
  VERSION: WorkerVersionMetadata;
};

export class App extends DurableObject<Env> {
  private starting: Promise<void> | undefined;
  // True once this deploy's container answered its health check; cleared when it exits.
  private ready = false;
  private monitoring: Promise<void> | undefined;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const container = ctx.container!;
    if (container.running) {
      void ctx.blockConcurrencyWhile(() => container.setInactivityTimeout(INACTIVITY_TIMEOUT_MS));
    }
  }

  async fetch(request: Request): Promise<Response> {
    if (!this.ready) {
      // Concurrent requests share one startup and readiness check.
      this.starting ??= this.startAndWaitForPort().finally(() => {
        this.starting = undefined;
      });
      await this.starting;
    }

    const incoming = new URL(request.url);
    const url = new URL(request.url);
    url.protocol = "http:";
    url.host = "container";
    const forwarded = new Request(url, request);
    forwarded.headers.delete("host");
    // The app trusts one proxy hop: these keep its host, https cookies and OIDC callback right.
    forwarded.headers.set("x-forwarded-host", incoming.host);
    forwarded.headers.set("x-forwarded-proto", incoming.protocol.replace(":", ""));
    return this.ctx.container!.getTcpPort(PORT).fetch(forwarded);
  }

  private async startAndWaitForPort(): Promise<void> {
    const container = this.ctx.container!;
    // A container started by an earlier deploy keeps its old image and secrets: replace it.
    if (container.running) {
      const info = await container.inspect();
      if (info?.labels.version !== this.env.VERSION.id) await container.destroy();
    }
    if (!container.running) {
      const env: Record<string, string> = { NODE_ENV: "production", PORT: String(PORT) };
      for (const key of APP_ENV_KEYS) {
        const value = this.env[key];
        if (value) env[key] = value;
      }
      // The app reaches Postgres, the OIDC provider and Anthropic, so it needs the Internet.
      container.start({
        image: container.images.base,
        instance: "basic",
        enableInternet: true,
        env,
        labels: { version: this.env.VERSION.id },
      });
    }
    await container.setInactivityTimeout(INACTIVITY_TIMEOUT_MS);

    const port = container.getTcpPort(PORT);
    let lastError: unknown;
    for (let attempt = 0; attempt < 150; attempt++) {
      try {
        const response = await port.fetch("http://container/api/health", {
          signal: AbortSignal.timeout(1000),
        });
        await response.body?.cancel();
        if (!response.ok) throw new Error(`Health check returned ${response.status}`);
        this.ready = true;
        this.observeExit();
        return;
      } catch (error) {
        lastError = error;
        await scheduler.wait(200);
      }
    }
    throw new Error(`The app did not become ready on port ${PORT}`, { cause: lastError });
  }

  private observeExit(): void {
    if (this.monitoring) return;
    this.monitoring = this.ctx
      .container!.monitor()
      .catch((error) => console.error("App container failed:", error))
      .finally(() => {
        this.ready = false;
        this.monitoring = undefined;
      });
    this.ctx.waitUntil(this.monitoring);
  }
}

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    const index = Math.floor(Math.random() * INSTANCE_COUNT);
    return env.APP.getByName(`instance-${index}`).fetch(request);
  },
} satisfies ExportedHandler<Env>;
