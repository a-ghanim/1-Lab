import * as client from "openid-client";
import { Strategy, type VerifyFunction } from "openid-client/passport";

import passport from "passport";
import session from "express-session";
import type { Express, RequestHandler } from "express";
import memoize from "memoizee";
import { LimitReached } from "../limits";
import { authStorage } from "./storage";
import { openGuestAccount } from "./guest";
import { DatabaseSessionStore } from "./sessionStore";

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} must be set`);
  }
  return value;
}

// Without an OIDC provider, signing in opens a private guest workspace.
const GUESTS_ONLY = () => !process.env.OIDC_ISSUER_URL;

const getOidcConfig = memoize(
  async () => {
    return client.discovery(
      new URL(requiredEnv("OIDC_ISSUER_URL")),
      requiredEnv("OIDC_CLIENT_ID"),
    );
  },
  { maxAge: 3600 * 1000 },
);

export function getSession() {
  const sessionTtl = 30 * 24 * 60 * 60 * 1000;

  return session({
    secret: requiredEnv("SESSION_SECRET"),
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

function updateUserSession(
  user: Record<string, unknown>,
  tokens: client.TokenEndpointResponse & client.TokenEndpointResponseHelpers,
) {
  const claims = tokens.claims();
  user.claims = claims;
  user.access_token = tokens.access_token;
  user.refresh_token = tokens.refresh_token;
  user.expires_at = claims?.exp;
}

async function upsertUser(claims: Record<string, any>) {
  await authStorage.upsertUser({
    id: claims.sub,
    email: claims.email,
    firstName: claims.first_name,
    lastName: claims.last_name,
    profileImageUrl: claims.profile_image_url,
  });
}

export async function setupAuth(app: Express) {
  app.set("trust proxy", 1);
  app.use(getSession());
  app.use(passport.initialize());
  app.use(passport.session());

  passport.serializeUser((user: Express.User, cb) => cb(null, user));
  passport.deserializeUser((user: Express.User, cb) => cb(null, user));

  if (GUESTS_ONLY()) {
    setupGuestAuth(app);
    return;
  }

  const config = await getOidcConfig();

  const verify: VerifyFunction = async (tokens, verified) => {
    const user: Record<string, unknown> = {};
    updateUserSession(user, tokens);
    const claims = tokens.claims();
    if (claims) {
      await upsertUser(claims as Record<string, any>);
    }
    verified(null, user);
  };

  const registeredStrategies = new Set<string>();

  const ensureStrategy = (domain: string) => {
    const strategyName = `oidc:${domain}`;
    if (!registeredStrategies.has(strategyName)) {
      const strategy = new Strategy(
        {
          name: strategyName,
          config,
          scope: "openid email profile offline_access",
          callbackURL: `${process.env.APP_ORIGIN ?? `https://${domain}`}/api/callback`,
        },
        verify,
      );
      passport.use(strategy);
      registeredStrategies.add(strategyName);
    }
  };

  app.get("/api/login", (req, res, next) => {
    ensureStrategy(req.hostname);
    passport.authenticate(`oidc:${req.hostname}`, {
      prompt: "login consent",
      scope: ["openid", "email", "profile", "offline_access"],
    })(req, res, next);
  });

  app.get("/api/callback", (req, res, next) => {
    ensureStrategy(req.hostname);
    passport.authenticate(`oidc:${req.hostname}`, {
      successReturnToOrRedirect: "/",
      failureRedirect: "/api/login",
    })(req, res, next);
  });

  app.get("/api/logout", (req, res) => {
    req.logout(() => {
      res.redirect(
        client.buildEndSessionUrl(config, {
          client_id: requiredEnv("OIDC_CLIENT_ID"),
          post_logout_redirect_uri: process.env.APP_ORIGIN ?? `${req.protocol}://${req.hostname}`,
        }).href,
      );
    });
  });
}

// The page a GET to /api/login gets: it sends the POST that opens the guest account. Link
// previews and crawlers follow GETs, not forms, so they no longer use up the day's guest places.
const OPEN_DEMO_PAGE = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>Opening 1Lab…</title>
<style>body{font:16px/1.5 Inter,system-ui,sans-serif;background:#f4f2ec;color:#1c1b19;display:grid;place-items:center;min-height:100vh;margin:0}
button{font:inherit;padding:.6rem 1rem;border:1px solid #1c1b19;background:#1c1b19;color:#f4f2ec;cursor:pointer}</style></head>
<body><form method="post" action="/api/login"><p>Opening the demo…</p><noscript><button type="submit">Open the demo</button></noscript></form>
<script>document.forms[0].submit()</script></body></html>`;

function setupGuestAuth(app: Express) {
  app.get("/api/login", (req, res) => {
    if (req.isAuthenticated()) return res.redirect("/");
    res.set("Cache-Control", "no-store").type("html").send(OPEN_DEMO_PAGE);
  });

  app.post("/api/login", async (req, res, next) => {
    if (req.isAuthenticated()) return res.redirect(303, "/");
    try {
      const claims = { sub: await openGuestAccount(req) };
      const user = { claims, expires_at: Math.floor(Date.now() / 1000) + 365 * 24 * 60 * 60 };
      req.login(user, (err) => (err ? next(err) : res.redirect(303, "/")));
    } catch (err) {
      // This is a page load, not an API call, so the message has to read as a page.
      if (err instanceof LimitReached) return res.status(err.status).type("text").send(err.message);
      next(err);
    }
  });

  app.get("/api/logout", (req, res) => {
    req.logout(() => res.redirect("/"));
  });
}

export const isAuthenticated: RequestHandler = async (req, res, next) => {
  const user = req.user as any;

  if (!req.isAuthenticated() || !user.expires_at) {
    return res.status(401).json({ message: "Unauthorized" });
  }

  const now = Math.floor(Date.now() / 1000);
  if (now <= user.expires_at) {
    return next();
  }

  const refreshToken = user.refresh_token;
  if (!refreshToken) {
    return res.status(401).json({ message: "Unauthorized" });
  }

  try {
    const config = await getOidcConfig();
    const tokenResponse = await client.refreshTokenGrant(config, refreshToken);
    updateUserSession(user, tokenResponse);
    return next();
  } catch (_error) {
    return res.status(401).json({ message: "Unauthorized" });
  }
};
