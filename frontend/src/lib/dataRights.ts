import { authBackend } from './auth'
import type { AppUser } from './authTypes'
import { removeCustomBackdrop } from './backdrop'
import { bpt } from './bpt'
import { removeProfilePicture } from './profilePicture'
import { social } from './social'

// The player's data rights: download a copy of their data (GDPR access and portability, DPDP, CCPA) and, when they
// delete their account, clear what this device keeps for them too.

/** Reads a part of the export, or notes that it couldn't be read, so one failing part doesn't stop the download. */
async function part<T>(read: () => Promise<T>): Promise<T | { error: string }> {
  try {
    return await read()
  } catch {
    return { error: 'Couldn’t read this part. Email us for a full copy.' }
  }
}

function readLocal(key: string): unknown {
  try {
    const raw = localStorage.getItem(key)
    return raw === null ? null : JSON.parse(raw)
  } catch {
    return null
  }
}

/** Collects the signed-in player's data and downloads it as a JSON file. */
export async function downloadMyData(user: AppUser): Promise<void> {
  const friends = await part(async () => (social ? social.listFriends() : null))
  const messages =
    social && friends && 'friends' in friends
      ? await part(async () =>
          Object.fromEntries(
            await Promise.all(friends.friends.map(async (f) => [f.username, await social!.getMessages(f.userId)] as const)),
          ),
        )
      : null
  const data = {
    exportedAt: new Date().toISOString(),
    account: { id: user.id, email: user.email, username: user.username, createdAt: user.createdAt, isGuest: user.isGuest },
    stats: await part(async () => authBackend?.getStats() ?? null),
    friends,
    messages,
    bpt: await part(() => bpt.balances()),
    onThisDevice: {
      gameHistory: readLocal(`history:${user.id}`),
      hasProfilePicture: readLocalRaw(`profile-picture:${user.id}`) !== null,
    },
  }
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'board-playable-my-data.json'
  link.click()
  URL.revokeObjectURL(url)
}

function readLocalRaw(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

/** After an account is deleted: removes its profile picture and game history, and the custom background, from this
 *  device. The server side is deleted by the account deletion itself. */
export function clearDeviceData(userId: string): void {
  removeProfilePicture(userId)
  try {
    removeCustomBackdrop()
    localStorage.removeItem(`history:${userId}`)
  } catch {
    // Storage blocked: nothing was kept.
  }
}
