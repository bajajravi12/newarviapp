import { Chat, Message } from '../types';

/**
 * Returns true only when the chat actually has unread incoming messages
 * from another participant, preventing unnecessary POST /api/chats/:id/read
 * D1 writes when the conversation is already read.
 */
export function hasUnreadIncomingMessages(
  messages: Message[] | undefined,
  currentUserId: string | undefined,
  chatUnreadCount?: number
): boolean {
  if (!currentUserId) return false;
  if ((chatUnreadCount || 0) > 0) return true;
  if (!messages || messages.length === 0) return false;

  return messages.some(
    (msg) => msg.senderId !== currentUserId && msg.status !== 'read'
  );
}

/**
 * Guards visibility/focus-triggered syncs so rapid focus + visibilitychange
 * events do not trigger duplicate /api/sync D1 read bursts.
 */
export function shouldTriggerVisibilitySync(
  visibilityState: string,
  lastSyncAttemptMs: number,
  nowMs: number,
  minIntervalMs = 5000
): boolean {
  if (visibilityState !== 'visible') return false;
  return nowMs - lastSyncAttemptMs >= minIntervalMs;
}

/**
 * Guards redundant online presence writes within a cooldown window.
 */
export function shouldSendPresenceHeartbeat(
  lastSentMs: number,
  nowMs: number,
  cooldownMs = 30000
): boolean {
  return nowMs - lastSentMs >= cooldownMs;
}

/**
 * Merges partial /api/sync chat updates into the existing chat list,
 * updating modified chats while preserving existing ones and appending any newly created chats.
 */
export function mergePartialChats(
  prevChats: Chat[] | undefined,
  updatedChats: Chat[]
): Chat[] {
  const existing = prevChats || [];
  const updatedMap = new Map(updatedChats.map((c) => [c.id, c]));
  const merged = existing.map((c) => updatedMap.get(c.id) || c);

  const existingIds = new Set(existing.map((c) => c.id));
  for (const chat of updatedChats) {
    if (!existingIds.has(chat.id)) {
      merged.unshift(chat);
    }
  }
  return merged;
}
