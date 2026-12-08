import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './index';

interface ExecutedQuery {
  sql: string;
  params: any[];
}

function createMockD1(options?: {
  changedChatRows?: Array<{ id: string; created_at?: string }>;
  existingChat?: any;
  memberIds?: string[];
  typingRow?: any;
}) {
  const queries: ExecutedQuery[] = [];

  const makeStmt = (sql: string) => {
    let bound: any[] = [];
    const stmt = {
      sql,
      bind(...params: any[]) {
        bound = params;
        return stmt;
      },
      async first() {
        queries.push({ sql, params: bound });
        if (sql.includes('FROM chats') && !sql.includes('JOIN')) {
          return options?.existingChat ?? {
            id: 'chat-1',
            name: 'Priya',
            avatar: '',
            is_group: 0,
            is_secret: 0,
            encryption_fingerprint: 'KEY-1',
            self_destruct_timer: 0,
            created_at: '2026-12-08T00:00:00.000Z',
          };
        }
        if (sql.includes('FROM typing_status')) {
          return options?.typingRow ?? null;
        }
        if (sql.includes('FROM messages WHERE client_msg_id')) {
          return null;
        }
        if (sql.includes('FROM users WHERE id')) {
          return {
            id: bound[0] || 'usr-1',
            name: 'Aarav',
            username: '@aarav',
            avatar: '',
            bio: '',
            public_key: 'K1',
            pin_hash: '1234',
            status: 'online',
            last_seen: '2026-12-08T00:00:00.000Z',
            is_verified: 1,
          };
        }
        return null;
      },
      async all() {
        queries.push({ sql, params: bound });
        if (sql.includes('PRAGMA table_info')) {
          return { results: [{ name: 'updated_at' }] };
        }
        if (sql.includes('FROM chats c') && sql.includes('JOIN chat_members cm')) {
          return { results: options?.changedChatRows ?? [] };
        }
        if (sql.includes('SELECT user_id FROM chat_members')) {
          return { results: (options?.memberIds ?? ['usr-1', 'usr-2']).map((id) => ({ user_id: id })) };
        }
        if (sql.includes('UPDATE messages') && sql.includes('RETURNING id')) {
          return { results: [] };
        }
        return { results: [] };
      },
      async run() {
        queries.push({ sql, params: bound });
        return { meta: { changes: 0 } };
      },
    };
    return stmt;
  };

  return {
    queries,
    db: {
      prepare(sql: string) {
        return makeStmt(sql);
      },
      async batch(stmts: any[]) {
        const results = [];
        for (const s of stmts) {
          results.push(await s.run());
        }
        return results;
      },
    },
  };
}

async function createSignedTestToken(userId: string, secret: string) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({ id: userId, username: '@aarav', name: 'Aarav', exp: Math.floor(Date.now() / 1000) + 3600 })
  ).toString('base64url');
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${header}.${payload}`));
  const sigB64 = Buffer.from(sig).toString('base64url');
  return `${header}.${payload}.${sigB64}`;
}

test('Worker /api/sync?since=... runs only 1 chat query and 0 message queries when idle', async () => {
  const mock = createMockD1({ changedChatRows: [] });
  const secret = 'test-secret';
  const token = await createSignedTestToken('usr-1', secret);
  const ctx = { waitUntil: () => {}, passThroughOnException: () => {} };

  // Warm isolate startup DDL once
  await worker.fetch(
    new Request('https://example.com/api/health', { method: 'GET' }),
    { DB: mock.db, JWT_SECRET: secret },
    ctx
  );
  mock.queries.length = 0;

  const res = await worker.fetch(
    new Request('https://example.com/api/sync?since=2026-12-08T10:00:00.000Z', {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    }),
    { DB: mock.db, JWT_SECRET: secret },
    ctx
  );

  assert.equal(res.status, 200);
  const json: any = await res.json();
  assert.equal(json.isPartial, true);
  assert.equal(json.chats, undefined);
  assert.deepEqual(json.messagesMap, {});

  // Exactly 1 D1 query (chats JOIN chat_members), ZERO messages/users/unread queries
  assert.equal(mock.queries.length, 1);
  assert.ok(mock.queries[0].sql.includes('FROM chats c'));
  assert.ok(mock.queries[0].sql.includes('c.updated_at > ?'));
});

test('Worker GET /api/chats/:id/typing runs 1 read-only JOIN query and 0 DELETE writes', async () => {
  const mock = createMockD1({
    typingRow: { user_id: 'usr-2', user_name: 'Priya', expires_at: Date.now() + 3000 },
  });
  const secret = 'test-secret';
  const token = await createSignedTestToken('usr-1', secret);
  const ctx = { waitUntil: () => {}, passThroughOnException: () => {} };

  const res = await worker.fetch(
    new Request('https://example.com/api/chats/chat-1/typing', {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    }),
    { DB: mock.db, JWT_SECRET: secret },
    ctx
  );

  assert.equal(res.status, 200);
  const json: any = await res.json();
  assert.equal(json.typing?.userName, 'Priya');
  assert.equal(mock.queries.length, 1);
  assert.equal(mock.queries.some((q) => q.sql.includes('DELETE FROM typing_status')), false);
});

test('Worker POST /api/messages updates chats.updated_at without rewriting chat_members', async () => {
  const mock = createMockD1();
  const secret = 'test-secret';
  const token = await createSignedTestToken('usr-1', secret);
  const ctx = { waitUntil: () => {}, passThroughOnException: () => {} };

  const res = await worker.fetch(
    new Request('https://example.com/api/messages', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        chatId: 'chat-1',
        text: 'Hello D1 optimization',
        clientMsgId: 'client-123',
      }),
    }),
    { DB: mock.db, JWT_SECRET: secret },
    ctx
  );

  assert.equal(res.status, 201);
  assert.equal(
    mock.queries.some((q) => q.sql.includes('INSERT INTO chat_members')),
    false
  );
  assert.equal(
    mock.queries.some((q) => q.sql.includes('UPDATE chats SET updated_at = ?')),
    true
  );
});
