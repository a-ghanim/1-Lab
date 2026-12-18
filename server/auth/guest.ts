import type { Request } from "express";
import { and, eq, isNull, like, lt, or } from "drizzle-orm";
import { users } from "@shared/schema";
import { db } from "../db";
import { spend } from "../limits";
import { addSampleCourse } from "../sampleCourse";
import { authStorage } from "./storage";

const GUEST_LIFETIME = 30 * 24 * 60 * 60 * 1000;

/** Creates a guest with their own copy of the sample course, and returns the user id. */
export async function openGuestAccount(req: Request): Promise<string> {
  spend(req, "guest");
  const guest = await authStorage.upsertUser({ id: `guest-${crypto.randomUUID()}`, firstName: "Guest" });
  addSampleCourse(guest.id);
  return guest.id;
}

/**
 * Guests are marked by their id (older ones by having no email and the name "Guest"), never by a
 * missing email alone: a signed-in user's provider may send none. Deleting a guest takes their
 * courses, notes and progress along.
 */
export async function deleteStaleGuests() {
  const isGuest = or(
    like(users.id, "guest-%"),
    and(isNull(users.email), eq(users.firstName, "Guest"), isNull(users.lastName)),
  );
  await db.delete(users).where(and(isGuest, lt(users.createdAt, new Date(Date.now() - GUEST_LIFETIME))));
}
