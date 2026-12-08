-- Migration: Further optimize Cloudflare D1 row reads and writes for multi-user chat
-- Fixes remaining full-table scans & redundant per-poll queries:
-- 1. Index messages(client_msg_id, sender_id) for idempotency checks on send
-- 2. Index users(LOWER(username)) for login/register lookups
-- 3. Add chats.updated_at + index so incremental /api/sync skips idle chats
-- 4. Ensure composite indexes for unread counts, markRead, and chat_members

ALTER TABLE chats ADD COLUMN updated_at TEXT;

UPDATE chats
SET updated_at = COALESCE(updated_at, created_at, CURRENT_TIMESTAMP)
WHERE updated_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_chats_updated_at
  ON chats(updated_at);

CREATE INDEX IF NOT EXISTS idx_messages_client_msg_id
  ON messages(client_msg_id, sender_id);

CREATE INDEX IF NOT EXISTS idx_users_lower_username
  ON users(LOWER(username));

CREATE INDEX IF NOT EXISTS idx_messages_chat_updated_at
  ON messages(chat_id, updated_at);

CREATE INDEX IF NOT EXISTS idx_messages_chat_sender_status
  ON messages(chat_id, sender_id, status);

CREATE INDEX IF NOT EXISTS idx_messages_chat_status_sender
  ON messages(chat_id, status, sender_id);

CREATE INDEX IF NOT EXISTS idx_chat_members_user_id_chat_id
  ON chat_members(user_id, chat_id);
