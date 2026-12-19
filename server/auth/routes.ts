import type { Express, Request, Response } from "express";
import { getTableColumns, getTableName, inArray, sql, eq } from "drizzle-orm";
import type { SQLiteTable } from "drizzle-orm/sqlite-core";
import { sessions } from "@shared/models/auth";
import * as schema from "@shared/schema";
import { db } from "../db";
import { authStorage } from "./storage";
import { isAuthenticated, type SessionUser } from "./oidcAuth";
import { cancelSubscriptionsFor } from "../billing";

const userId = (req: Request) => (req.user as SessionUser).claims.sub;

// Every table that holds a learner's own rows, found from the schema so a new table is exported
// without anyone remembering to add it here. Keyed by user, or by course for a course's parts.
const NOT_EXPORTED = new Set(["users", "sessions", "auth_identities", "usage", "courses"]);
const userTables: SQLiteTable[] = [];
const courseTables: SQLiteTable[] = [];
for (const value of Object.values(schema)) {
  if (!value || typeof value !== "object" || !(Symbol.for("drizzle:Name") in (value as object))) continue;
  const table = value as SQLiteTable;
  if (NOT_EXPORTED.has(getTableName(table))) continue;
  const columns = getTableColumns(table);
  if ("userId" in columns) userTables.push(table);
  else if ("courseId" in columns) courseTables.push(table);
}

/** Rows whose column is in `ids`, 90 ids a query: the database takes at most 100 bound values. */
function rowsIn(table: SQLiteTable, column: any, ids: string[]) {
  const rows: unknown[] = [];
  for (let i = 0; i < ids.length; i += 90) rows.push(...db.select().from(table).where(inArray(column, ids.slice(i, i + 90))).all());
  return rows;
}

/** Everything the account holds, as plain rows grouped by table. */
function exportAll(id: string) {
  const out: Record<string, unknown[]> = {};
  const courses = db.select().from(schema.courses).where(eq(schema.courses.userId, id)).all();
  out.courses = courses;
  const courseIds = courses.map((c) => c.id);
  for (const table of userTables) {
    const column = getTableColumns(table).userId;
    out[getTableName(table)] = db.select().from(table).where(eq(column, id)).all();
  }
  for (const table of courseTables) {
    const column = getTableColumns(table).courseId;
    out[getTableName(table)] = rowsIn(table, column, courseIds);
  }
  // Quiz questions hang off modules, not courses.
  const moduleIds = (out.modules as { id: string }[] | undefined)?.map((m) => m.id) ?? [];
  out.quizzes = rowsIn(schema.quizzes, schema.quizzes.moduleId, moduleIds);
  return out;
}

/** Ends every session of this user, in every browser. */
function endAllSessions(id: string) {
  db.delete(sessions).where(sql`json_extract(${sessions.sess}, '$.passport.user.claims.sub') = ${id}`).run();
}

export function registerAuthRoutes(app: Express): void {
  // The signed-in user, with how they sign in. `isGuest` comes from the database, not the session.
  app.get("/api/auth/user", isAuthenticated, async (req, res) => {
    try {
      const user = await authStorage.getUser(userId(req));
      if (!user) return res.status(401).json({ message: "Unauthorized" });
      const identities = await authStorage.identitiesFor(user.id);
      res.json({ ...user, identities });
    } catch (error) {
      console.error("Error fetching user:", error);
      res.status(500).json({ message: "Failed to fetch user" });
    }
  });

  app.patch("/api/auth/user", isAuthenticated, async (req, res) => {
    const clean = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 80) : null);
    await authStorage.updateName(userId(req), clean(req.body?.firstName), clean(req.body?.lastName));
    res.json(await authStorage.getUser(userId(req)));
  });

  // Everything the account holds, as one JSON file.
  app.get("/api/auth/export", isAuthenticated, async (req, res) => {
    try {
      const id = userId(req);
      const user = await authStorage.getUser(id);
      const day = new Date().toISOString().slice(0, 10);
      res
        .set("Content-Disposition", `attachment; filename="1lab-export-${day}.json"`)
        .json({
          exportedAt: new Date().toISOString(),
          user,
          identities: await authStorage.identitiesFor(id),
          ...exportAll(id),
        });
    } catch (error) {
      console.error("Export error:", error);
      res.status(500).json({ error: "Couldn't export your data. Try again." });
    }
  });

  app.post("/api/auth/sign-out-everywhere", isAuthenticated, (req, res) => {
    endAllSessions(userId(req));
    res.json({ success: true });
  });

  // Deletes the account and everything in it, and signs out every browser.
  app.delete("/api/auth/user", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const id = userId(req);
      const user = await authStorage.getUser(id);
      // The person types their email (or "delete" for a guest) to confirm; the server checks it too.
      const expected = (user?.email ?? "delete").toLowerCase();
      if (String(req.body?.confirm ?? "").trim().toLowerCase() !== expected) {
        return res.status(400).json({ error: "The confirmation didn't match." });
      }
      // Stop the charges first: a deleted account must never keep being billed.
      try {
        await cancelSubscriptionsFor(id);
      } catch (error) {
        console.error("Couldn't cancel the subscription before deleting:", error);
        return res.status(502).json({ error: "Couldn't cancel your subscription, so nothing was deleted. Try again." });
      }
      await authStorage.deleteUser(id);
      endAllSessions(id);
      res.json({ success: true });
    } catch (error) {
      console.error("Delete account error:", error);
      res.status(500).json({ error: "Couldn't delete the account. Try again." });
    }
  });
}
