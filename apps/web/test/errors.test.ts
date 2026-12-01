import { test } from 'node:test';
import assert from 'node:assert/strict';
import { metadataSchema, proofSchema } from '@nfticket/shared';
import { humanError } from '../src/lib/errors.js';
test('metadata validation errors are not mislabeled as QR errors', () => {
  const result = metadataSchema.safeParse({ name: 'EPU event', description: 'A valid event description', location: 'EPU hall', image: 'javascript:invalid', category: 'Công nghệ' });
  assert.equal(result.success, false);
  if (!result.success) { const message = humanError(result.error); assert.match(message, /image/); assert.doesNotMatch(message, /Dữ liệu QR/); }
});
test('proof schema failures retain the actionable QR explanation', () => {
  const result = proofSchema.safeParse({}); assert.equal(result.success, false);
  if (!result.success) assert.match(humanError(result.error), /Dữ liệu QR không đúng cấu trúc/);
});
