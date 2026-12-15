import { describe, expect, it } from 'vitest';
import { decodeCursor, encodeCursor } from './cursor.ts';

describe('pagination cursor', () => {
  it('round-trips', () => {
    const c = { spentAt: new Date('2026-12-01T10:00:00.123Z'), id: 'cmabc123' };
    const encoded = encodeCursor(c);
    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/); // opaque, URL-safe base64
    expect(decodeCursor(encoded)).toEqual(c);
  });

  it.each([
    '',
    'not-base64!',
    Buffer.from('{"a":1}').toString('base64url'),
    Buffer.from('["nope","id"]').toString('base64url'),
    Buffer.from('["2026-12-01T00:00:00Z",""]').toString('base64url'),
  ])('rejects malformed cursor %s', (raw) => {
    expect(decodeCursor(raw)).toBeNull();
  });
});
