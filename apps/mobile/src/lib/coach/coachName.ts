import { kv } from '../account/kv';

const KEY = 'coach-display-name';

/**
 * The name this phone already gave to the account (`PUT /me/profile`). The API has no "who am I"
 * read yet, so the first invite asks for it once per phone; the name is not a secret.
 */
export async function readCoachName(): Promise<string | null> {
  try {
    return await kv.get(KEY);
  } catch {
    return null;
  }
}

export async function saveCoachName(name: string): Promise<void> {
  try {
    await kv.set(KEY, name);
  } catch {
    // Best effort: the next invite asks again.
  }
}
