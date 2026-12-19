import { authIdentities, users, type User, type UpsertUser } from "@shared/models/auth";
import { db } from "../db";
import { and, eq, ne } from "drizzle-orm";

export interface ProviderProfile {
  subject: string;
  email: string | null;
  firstName: string | null;
  lastName: string | null;
  profileImageUrl: string | null;
  /** The guest workspace open in this browser, if any: it becomes the account when the identity is new. */
  guestId?: string;
}

class AuthStorage {
  async getUser(id: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user;
  }

  async upsertUser(userData: UpsertUser): Promise<User> {
    const [user] = await db
      .insert(users)
      .values(userData)
      .onConflictDoUpdate({ target: users.id, set: { ...userData, updatedAt: new Date() } })
      .returning();
    return user;
  }

  /** An email another user already holds is left off (emails are unique, and are never how we match). */
  private freeEmail(email: string | null, userId: string | null): string | null {
    if (!email) return null;
    const taken = db
      .select({ id: users.id })
      .from(users)
      .where(userId ? and(eq(users.email, email), ne(users.id, userId)) : eq(users.email, email))
      .get();
    return taken ? null : email;
  }

  /**
   * Returns the user to sign in for this provider account. Matching is by the provider's subject
   * only, never by email. A known identity signs in to its user (an open guest workspace is left
   * to expire). A new identity upgrades the open guest workspace, or else gets a new user.
   */
  async signInWithProvider(provider: string, profile: ProviderProfile): Promise<string> {
    return db.transaction((tx) => {
      const known = tx
        .select()
        .from(authIdentities)
        .where(and(eq(authIdentities.provider, provider), eq(authIdentities.subject, profile.subject)))
        .get();

      if (known) {
        // Keep the email and picture current. Names are left alone: the person may have changed them in Settings.
        tx.update(users)
          .set({
            email: this.freeEmail(profile.email, known.userId) ?? undefined,
            profileImageUrl: profile.profileImageUrl ?? undefined,
            lastSeenAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(users.id, known.userId))
          .run();
        return known.userId;
      }

      const guest = profile.guestId
        ? tx.select().from(users).where(and(eq(users.id, profile.guestId), eq(users.isGuest, true))).get()
        : undefined;

      const details = {
        email: this.freeEmail(profile.email, guest?.id ?? null),
        firstName: profile.firstName,
        lastName: profile.lastName,
        profileImageUrl: profile.profileImageUrl,
        isGuest: false,
        lastSeenAt: new Date(),
        updatedAt: new Date(),
      };

      let userId: string;
      if (guest) {
        tx.update(users).set(details).where(eq(users.id, guest.id)).run();
        userId = guest.id;
      } else {
        userId = tx.insert(users).values(details).returning({ id: users.id }).get().id;
      }
      tx.insert(authIdentities)
        .values({ userId, provider, subject: profile.subject, email: profile.email })
        .run();
      return userId;
    });
  }

  async identitiesFor(userId: string) {
    return db
      .select({ provider: authIdentities.provider, email: authIdentities.email, createdAt: authIdentities.createdAt })
      .from(authIdentities)
      .where(eq(authIdentities.userId, userId));
  }

  async updateName(userId: string, firstName: string | null, lastName: string | null) {
    await db.update(users).set({ firstName, lastName, updatedAt: new Date() }).where(eq(users.id, userId));
  }

  /** Deletes the user; every table that holds their data cascades from users. */
  async deleteUser(userId: string) {
    await db.delete(users).where(eq(users.id, userId));
  }
}

export const authStorage = new AuthStorage();
