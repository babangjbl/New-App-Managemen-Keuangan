import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import { users } from './schema.ts';

export async function getOrCreateUser(
  uid: string,
  email: string,
  name?: string,
  avatarUrl?: string
) {
  try {
    const existing = await db
      .select()
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);

    if (existing.length > 0) {
      const result = await db
        .update(users)
        .set({
          email,
          ...(avatarUrl ? { avatarUrl } : {}),
        })
        .where(eq(users.uid, uid))
        .returning();
      return result[0];
    }

    const inserted = await db
      .insert(users)
      .values({
        uid,
        email,
        name: name || email.split('@')[0] || 'Administrator Keuangan',
        role: 'Super Admin',
        avatarUrl: avatarUrl || null,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          ...(avatarUrl ? { avatarUrl } : {}),
        },
      })
      .returning();

    return inserted[0];
  } catch (error) {
    console.error('Database query failed in getOrCreateUser:', error);
    throw new Error('Failed to synchronize user account.', { cause: error });
  }
}

export async function updateUserProfile(
  userId: number,
  updates: { name?: string; role?: string }
) {
  try {
    const result = await db
      .update(users)
      .set({
        ...(updates.name !== undefined ? { name: updates.name } : {}),
        ...(updates.role !== undefined ? { role: updates.role } : {}),
      })
      .where(eq(users.id, userId))
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database query failed in updateUserProfile:', error);
    throw new Error('Failed to update user profile.', { cause: error });
  }
}

export async function updateUserGoogleSync(
  userId: number,
  updates: {
    spreadsheetId?: string | null;
    spreadsheetTitle?: string | null;
    spreadsheetUrl?: string | null;
    lastSyncTime?: string | null;
  }
) {
  try {
    const result = await db
      .update(users)
      .set({
        ...(updates.spreadsheetId !== undefined
          ? { spreadsheetId: updates.spreadsheetId }
          : {}),
        ...(updates.spreadsheetTitle !== undefined
          ? { spreadsheetTitle: updates.spreadsheetTitle }
          : {}),
        ...(updates.spreadsheetUrl !== undefined
          ? { spreadsheetUrl: updates.spreadsheetUrl }
          : {}),
        ...(updates.lastSyncTime !== undefined
          ? { lastSyncTime: updates.lastSyncTime }
          : {}),
      })
      .where(eq(users.id, userId))
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database query failed in updateUserGoogleSync:', error);
    throw new Error('Failed to update spreadsheet sync metadata.', {
      cause: error,
    });
  }
}
