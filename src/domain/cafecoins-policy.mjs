export function getInstaFlowConversionAmount(gameflowsCafeCoins) {
  if (!Number.isSafeInteger(gameflowsCafeCoins) || gameflowsCafeCoins < 1000 || gameflowsCafeCoins % 1000 !== 0) return null;
  return gameflowsCafeCoins / 100;
}
