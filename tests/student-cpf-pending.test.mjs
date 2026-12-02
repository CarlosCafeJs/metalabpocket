import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CPF_PENDING_WINDOW_MS,
  getCpfPendingStatus,
  isValidCpf,
  normalizeCpf
} from '../src/domain/cpf-policy.mjs';

test('CPF normalization strips formatting and leaves an absent CPF empty', () => {
  assert.equal(normalizeCpf('529.982.247-25'), '52998224725');
  assert.equal(normalizeCpf(''), '');
  assert.equal(normalizeCpf(null), '');
});

test('CPF validation accepts a valid CPF and rejects invalid check digits and repeated digits', () => {
  assert.equal(isValidCpf('529.982.247-25'), true);
  assert.equal(isValidCpf('529.982.247-24'), false);
  assert.equal(isValidCpf('111.111.111-11'), false);
  assert.equal(isValidCpf('1234567890'), false);
});

test('pending access window is exactly 24 hours from account creation', () => {
  const createdAt = Date.parse('2026-12-02T12:30:00.000Z');
  const expiresAt = createdAt + CPF_PENDING_WINDOW_MS;
  assert.equal(CPF_PENDING_WINDOW_MS, 24 * 60 * 60 * 1000);
  assert.equal(new Date(expiresAt).toISOString(), '2026-12-03T12:30:00.000Z');
});

test('pending access expires at the server-provided deadline, including its exact boundary', () => {
  const expiresAt = '2026-12-03T12:30:00.000Z';
  assert.equal(getCpfPendingStatus(expiresAt, Date.parse('2026-12-03T12:29:59.999Z')), 'pending');
  assert.equal(getCpfPendingStatus(expiresAt, Date.parse(expiresAt)), 'expired');
  assert.equal(getCpfPendingStatus(expiresAt, Date.parse('2026-12-03T12:30:00.001Z')), 'expired');
});

test('regularized accounts are not pending and malformed deadlines are not treated as valid access', () => {
  assert.equal(getCpfPendingStatus(null, Date.now()), 'complete');
  assert.equal(getCpfPendingStatus('not-a-date', Date.now()), 'unknown');
});
