import test from 'node:test';
import assert from 'node:assert/strict';
import { getInitials, getDisplayAvatar, isPlaceholderAvatar } from './avatar';
import { parseUtcDate, formatMessageTime } from './date';
import { formatLastSeen } from './presence';

test('getInitials extracts single and multi-word initials cleanly', () => {
  assert.equal(getInitials('Aarav'), 'A');
  assert.equal(getInitials('Aarav Sharma'), 'AS');
  assert.equal(getInitials('   '), 'U');
});

test('getDisplayAvatar falls back to generated SVG for placeholder URLs', () => {
  assert.equal(isPlaceholderAvatar('https://images.unsplash.com/photo-1534528741775-53994a69daeb'), true);
  assert.equal(isPlaceholderAvatar('data:image/png;base64,abc'), false);
  const avatar = getDisplayAvatar('Aarav Sharma', '', '@aarav');
  assert.ok(avatar.startsWith('data:image/svg+xml;utf8,'));
});

test('parseUtcDate handles SQL datetime and numeric epoch strings', () => {
  const sqlDate = parseUtcDate('2026-08-08 18:18:55');
  assert.ok(sqlDate instanceof Date);
  assert.equal(sqlDate?.toISOString(), '2026-08-08T18:18:55.000Z');

  const epochDate = parseUtcDate('1786126735000');
  assert.equal(epochDate?.getTime(), 1786126735000);
});

test('formatMessageTime returns non-empty formatted time for ISO strings', () => {
  const formatted = formatMessageTime('2026-08-08T18:18:55.000Z');
  assert.ok(formatted.length > 0);
});

test('formatLastSeen enforces 45s presence timeout', () => {
  const recent = Date.now() - 5000;
  assert.deepEqual(formatLastSeen('online', recent), { text: 'Online', isOnline: true });

  const stale = Date.now() - 60000;
  const result = formatLastSeen('online', stale);
  assert.equal(result.isOnline, false);
  assert.ok(result.text.startsWith('Last seen'));
});
