import * as client from "openid-client";
import { Strategy, type VerifyFunction } from "openid-client/passport";

import passport from "passport";
import session from "express-session";
import type { Express, Request, RequestHandler, Response } from "express";
import memoize from "memoizee";
import { LimitReached } from "../limits";
import { authStorage } from "./storage";
import { openGuestAccount } from "./guest";
import { DatabaseSessionStore } from "./sessionStore";

/**
 * Two ways in, side by side:
 * - a guest workspace, opened with one POST, no account needed (the public demo);
 * - Google, when GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are set.
 * Either way the session holds only `{ claims: { sub: <our user id> }, guest, expires_at }`.
 * Google's tokens are not kept: the app never calls Google, it only needs to know who signed in.
 */

const SESSION_DAYS = 30;
const sessionSeconds = () => Math.floor(Date.now() / 1000) + SESSION_DAYS * 24 * 60 * 60;

export interface SessionUser {
  claims: { sub: string };
  guest: boolean;
  expires_at: number;
}

export const googleConfigured = () => !!process.env.GOOGLE_CLIENT_ID && !!process.env.GOOGLE_CLIENT_SECRET;

/** The one address Google sends people back to; it must match the client's registered redirect. */
const appOrigin = (req: Request) => process.env.APP_ORIGIN ?? `${req.protocol}://${req.get("host")}`;

const googleConfig = memoize(
  () =>
    client.discovery(
      new URL("https://accounts.google.com"),
      process.env.GOOGLE_CLIENT_ID!,
      process.env.GOOGLE_CLIENT_SECRET!,
    ),
  { maxAge: 3600 * 1000, promise: true },
);

export function getSession() {
  const sessionTtl = SESSION_DAYS * 24 * 60 * 60 * 1000;
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("SESSION_SECRET must be set");

  return session({
    secret,
    store: new DatabaseSessionStore(sessionTtl),
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: "auto",
      maxAge: sessionTtl,
    },
  });
}

/** Signs the request in as `userId`. passport regenerates the session id, so an old one can't be reused. */
function signIn(req: Request, userId: string, guest: boolean): Promise<void> {
  const user: SessionUser = { claims: { sub: userId }, guest, expires_at: sessionSeconds() };
  return new Promise((resolve, reject) => req.login(user, (err) => (err ? reject(err) : resolve())));
}

// The page a GET to /api/login gets: it sends the POST that opens the guest account. Link
// previews and crawlers follow GETs, not forms, so they don't use up the day's guest places.
const OPEN_DEMO_PAGE = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>Opening 1Lab…</title>
<style>body{font:16px/1.5 Inter,system-ui,sans-serif;background:#f4f2ec;color:#1c1b19;display:grid;place-items:center;min-height:100vh;margin:0}
button{font:inherit;padding:.6rem 1rem;border:1px solid #1c1b19;background:#1c1b19;color:#f4f2ec;cursor:pointer}</style></head>
<body><form method="post" action="/api/login"><p>Opening 1Lab…</p><noscript><button type="submit">Continue as a guest</button></noscript></form>
<script>document.forms[0].submit()</script></body></html>`;

export async function setupAuth(app: Express) {
  app.set("trust proxy", 1);
  app.use(getSession());
  app.use(passport.initialize());
  app.use(passport.session());

  passport.serializeUser((user: Express.User, cb) => cb(null, user));
  passport.deserializeUser((user: Express.User, cb) => cb(null, user));

  // Which ways in this server offers, so the client shows only buttons that work.
  app.get("/api/auth/providers", (_req, res) => {
    res.json({ guest: true, google: googleConfigured() });
  });

  // Guest workspace.
  app.get("/api/login", (req, res) => {
    if (req.isAuthenticated()) return res.redirect("/");
    res.set("Cache-Control", "no-store").type("html").send(OPEN_DEMO_PAGE);
  });

  app.post("/api/login", async (req, res, next) => {
    if (req.isAuthenticated()) return res.redirect(303, "/");
    try {
      await signIn(req, await openGuestAccount(req), true);
      res.redirect(303, "/");
    } catch (err) {
      // This is a page load, not an API call, so the message has to read as a page.
      if (err instanceof LimitReached) return res.status(err.status).type("text").send(err.message);
      next(err);
    }
  });

  // Signing out is local: Google keeps its own session, and the app holds no Google token to revoke.
  const logout: RequestHandler = (req, res, next) => {
    req.logout((err) => {
      if (err) return next(err);
      req.session.destroy(() => {
        res.clearCookie("connect.sid");
        res.redirect(303, "/");
      });
    });
  };
  app.get("/api/logout", logout);
  app.post("/api/logout", logout);

  setupGoogle(app);
}

function setupGoogle(app: Express) {
  // The verify step only reports who Google says this is; linking happens in the callback,
  // where the current session (a guest, maybe) is still in reach.
  const verify: VerifyFunction = (tokens, verified) => {
    const claims = tokens.claims();
    if (!claims?.sub) return verified(new Error("Google did not say who signed in"));
    verified(null, claims as unknown as Express.User);
  };

  let strategyReady: Promise<void> | null = null;
  const ensureStrategy = (req: Request) =>
    (strategyReady ??= googleConfig()
      .then((config) => {
        passport.use(
          new Strategy(
            { name: "google", config, scope: "openid email profile", callbackURL: `${appOrigin(req)}/api/callback` },
            verify,
          ),
        );
      })
      .catch((err) => {
        strategyReady = null;
        throw err;
      }));

  const unavailable = (res: Response) =>
    res.status(503).type("text").send("Signing in with Google isn't set up on this server yet.");

  app.get("/api/auth/google", async (req, res, next) => {
    if (!googleConfigured()) return unavailable(res);
    // Start on the registered address, so the cookie set now is the one Google returns to.
    const origin = new URL(appOrigin(req));
    if (req.get("host") !== origin.host) return res.redirect(`${origin.origin}/api/auth/google`);
    try {
      await ensureStrategy(req);
      passport.authenticate("google", { prompt: "select_account" } as any)(req, res, next);
    } catch (err) {
      next(err);
    }
  });

  app.get("/api/callback", async (req, res, next) => {
    if (!googleConfigured()) return unavailable(res);
    try {
      await ensureStrategy(req);
    } catch (err) {
      return next(err);
    }
    passport.authenticate("google", { session: false }, async (err: unknown, claims: any, info: unknown) => {
      if (err || !claims) {
        console.error("Google sign-in failed:", err ?? info);
        return res.redirect(303, req.user ? "/settings?signin=failed" : "/?signin=failed");
      }
      try {
        const current = req.user as SessionUser | undefined;
        const userId = await authStorage.signInWithProvider("google", {
          subject: String(claims.sub),
          email: claims.email_verified === false ? null : (claims.email ?? null),
          firstName: claims.given_name ?? null,
          lastName: claims.family_name ?? null,
          profileImageUrl: claims.picture ?? null,
          // A guest signing in keeps their workspace: it becomes the account.
          guestId: current && current.guest !== false ? current.claims.sub : undefined,
        });
        await signIn(req, userId, false);
        res.redirect(303, "/dashboard");
      } catch (error) {
        next(error);
      }
    })(req, res, next);
  });
}

export const isAuthenticated: RequestHandler = (req, res, next) => {
  const user = req.user as SessionUser | undefined;
  if (!req.isAuthenticated() || !user?.expires_at || Math.floor(Date.now() / 1000) > user.expires_at) {
    return res.status(401).json({ message: "Unauthorized" });
  }
  next();
};
