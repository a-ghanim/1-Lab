import type { Request } from "express";
import { and, isNull, lt } from "drizzle-orm";
import { users } from "@shared/schema";
import { db } from "../db";
import { spend } from "../limits";
import { addSampleCourse } from "../sampleCourse";
import { authStorage } from "./storage";

const GUEST_LIFETIME = 30 * 24 * 60 * 60 * 1000;

/** Creates a guest with their own copy of the sample course, and returns the user id. */
export async function openGuestAccount(req: Request): Promise<string> {
  spend(req, "guest");
  const guest = await authStorage.upsertUser({ id: crypto.randomUUID(), firstName: "Guest" });
  addSampleCourse(guest.id);
  return guest.id;
}

/** Guests have no email. Deleting one takes their courses, notes and progress along. */
export async function deleteStaleGuests() {
  await db.delete(users).where(and(isNull(users.email), lt(users.createdAt, new Date(Date.now() - GUEST_LIFETIME))));
}
