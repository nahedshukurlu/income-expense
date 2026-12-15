/**
 * Opaque pagination cursor: base64url of `[spentAtISO, id]` of the last item on a page.
 * Pages are ordered by (spentAt DESC, id DESC), so the next page starts strictly after it.
 */
export interface Cursor {
  spentAt: Date;
  id: string;
}

export function encodeCursor(c: Cursor): string {
  return Buffer.from(JSON.stringify([c.spentAt.toISOString(), c.id])).toString('base64url');
}

/** Returns null for anything malformed. */
export function decodeCursor(raw: string): Cursor | null {
  try {
    const value: unknown = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
    if (!Array.isArray(value) || value.length !== 2) return null;
    const [iso, id] = value as unknown[];
    if (typeof iso !== 'string' || typeof id !== 'string' || id.length === 0 || id.length > 40)
      return null;
    const spentAt = new Date(iso);
    if (Number.isNaN(spentAt.getTime())) return null;
    return { spentAt, id };
  } catch {
    return null;
  }
}
