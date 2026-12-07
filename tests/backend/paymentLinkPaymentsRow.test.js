import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const dir = path.resolve(process.cwd(), 'supabase/migrations');
const allSql = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()
  .map((f) => readFileSync(path.join(dir, f), 'utf8')).join('\n');
const handler = readFileSync(path.resolve(process.cwd(), 'backend/routes/payment/links.handlers.js'), 'utf8');

describe('a payment link can record its payments row', () => {
  it('the link checkout writes a payments row with no quote or inquiry', () => {
    const insert = handler.slice(handler.indexOf("from('payments').insert({"), handler.indexOf('if (paymentInsertError)'));
    expect(insert).toContain('payment_link_token');
    expect(insert).not.toMatch(/quote_id|inquiry_id/);
  });

  it.each(['quote_id', 'inquiry_id'])('payments.%s is allowed to be empty', (column) => {
    expect(allSql).toMatch(new RegExp(`alter table (public\\.)?payments\\s+alter column ${column} drop not null`, 'i'));
  });
});
