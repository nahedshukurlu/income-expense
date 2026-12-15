import { describe, expect, it } from 'vitest';
import {
  createTransactionBodySchema,
  descriptionSchema,
  listTransactionsQuerySchema,
  updateTransactionBodySchema,
} from './transaction';

const base = { amountMinor: 1250, categoryId: 'cat_1', date: '2026-12-10' };

describe('description validation', () => {
  it('trims surrounding whitespace', () => {
    expect(descriptionSchema.parse('  Həftəlik bazarlıq, Araz market  ')).toBe(
      'Həftəlik bazarlıq, Araz market',
    );
  });

  it('stores empty, whitespace-only, null and missing as null', () => {
    expect(descriptionSchema.parse('')).toBeNull();
    expect(descriptionSchema.parse('   \n ')).toBeNull();
    expect(descriptionSchema.parse(null)).toBeNull();
    expect(createTransactionBodySchema.parse(base).description).toBeNull();
  });

  it('accepts exactly 500 characters and rejects 501', () => {
    expect(descriptionSchema.parse('a'.repeat(500))).toHaveLength(500);
    expect(descriptionSchema.safeParse('a'.repeat(501)).success).toBe(false);
  });

  it('counts the limit after trimming', () => {
    expect(descriptionSchema.parse(`  ${'a'.repeat(500)}  `)).toHaveLength(500);
  });

  it('counts Azerbaijani letters as single characters', () => {
    expect(descriptionSchema.safeParse('ə'.repeat(500)).success).toBe(true);
  });

  it('keeps multi-line text', () => {
    expect(descriptionSchema.parse('Süd\nÇörək')).toBe('Süd\nÇörək');
  });

  it('in an update, an omitted description stays omitted (does not clear it)', () => {
    expect(updateTransactionBodySchema.parse({ amountMinor: 500 }).description).toBeUndefined();
    expect(updateTransactionBodySchema.parse({ description: '' }).description).toBeNull();
  });
});

describe('transactions are day-level expenses', () => {
  it('has no type field (a sent type is ignored)', () => {
    expect(createTransactionBodySchema.parse({ ...base, type: 'INCOME' })).not.toHaveProperty(
      'type',
    );
  });

  it('keeps the essential override: true, false or null (use the category)', () => {
    for (const v of [true, false, null]) {
      expect(createTransactionBodySchema.parse({ ...base, isEssential: v }).isEssential).toBe(v);
    }
  });

  it('parses list filters', () => {
    expect(listTransactionsQuerySchema.parse({ essential: 'true' }).essential).toBe(true);
    expect(listTransactionsQuerySchema.parse({ essential: 'false' }).essential).toBe(false);
    expect(listTransactionsQuerySchema.parse({ essential: '' }).essential).toBeUndefined();
    expect(listTransactionsQuerySchema.safeParse({ essential: 'yes' }).success).toBe(false);
  });
});
