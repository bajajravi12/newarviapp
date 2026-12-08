import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hasUnreadIncomingMessages,
  shouldTriggerVisibilitySync,
  shouldSendPresenceHeartbeat,
  mergePartialChats,
} from './syncPolicy';
import { Chat, Message } from '../types';

const makeMsg = (overrides: Partial<Message>): Message => ({
  id: 'm1',
  chatId: 'c1',
  senderId: 'u2',
  senderName: 'Priya',
  text: 'hi',
  timestamp: '10:00 AM',
  isoDate: '2026-12-08T10:00:00.000Z',
  status: 'sent',
  isEncrypted: true,
  ...overrides,
});

const makeChat = (overrides: Partial<Chat>): Chat => ({
  id: 'c1',
  name: 'Priya',
  avatar: '',
  isGroup: false,
  isSecret: false,
  unreadCount: 0,
  pinned: false,
  members: [],
  encryptionFingerprint: 'KEY-1',
  ...overrides,
});

test('hasUnreadIncomingMessages skips markRead when all incoming messages are read or sent by self', () => {
  const selfId = 'u1';
  assert.equal(hasUnreadIncomingMessages([], selfId, 0), false);
  assert.equal(
    hasUnreadIncomingMessages([makeMsg({ senderId: selfId, status: 'sent' })], selfId, 0),
    false
  );
  assert.equal(
    hasUnreadIncomingMessages([makeMsg({ senderId: 'u2', status: 'read' })], selfId, 0),
    false
  );
  assert.equal(
    hasUnreadIncomingMessages([makeMsg({ senderId: 'u2', status: 'sent' })], selfId, 0),
    true
  );
  assert.equal(hasUnreadIncomingMessages([], selfId, 2), true);
});

test('shouldTriggerVisibilitySync prevents duplicate focus + visibilitychange bursts', () => {
  assert.equal(shouldTriggerVisibilitySync('hidden', 0, 10000), false);
  assert.equal(shouldTriggerVisibilitySync('visible', 8000, 10000, 5000), false);
  assert.equal(shouldTriggerVisibilitySync('visible', 4000, 10000, 5000), true);
});

test('shouldSendPresenceHeartbeat enforces 30s cooldown', () => {
  assert.equal(shouldSendPresenceHeartbeat(10000, 25000, 30000), false);
  assert.equal(shouldSendPresenceHeartbeat(10000, 40000, 30000), true);
});

test('mergePartialChats updates modified chats and appends newly created chats', () => {
  const existing = [makeChat({ id: 'c1', name: 'Old Name' })];
  const incoming = [
    makeChat({ id: 'c1', name: 'Updated Name' }),
    makeChat({ id: 'c2', name: 'New Chat' }),
  ];
  const merged = mergePartialChats(existing, incoming);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].id, 'c2');
  assert.equal(merged[1].name, 'Updated Name');
});
