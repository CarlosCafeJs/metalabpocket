import test from 'node:test';
import assert from 'node:assert/strict';
import { getInstaFlowConversionAmount } from '../src/domain/cafecoins-policy.mjs';

test('converts each 1,000 GameFlows CaféCoins to 10 InstaFlow CaféCoins', () => {
  assert.equal(getInstaFlowConversionAmount(1000), 10);
  assert.equal(getInstaFlowConversionAmount(25000), 250);
});

test('rejects non-positive, fractional, unsafe, or non-multiple amounts', () => {
  for (const amount of [0, -1000, 999, 1001, 1.5, Number.MAX_SAFE_INTEGER + 1, NaN]) {
    assert.equal(getInstaFlowConversionAmount(amount), null);
  }
});
