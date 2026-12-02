export const CPF_PENDING_WINDOW_MS = 24 * 60 * 60 * 1000;

export function normalizeCpf(value) {
  return String(value ?? '').replace(/\D/gu, '');
}

export function isValidCpf(value) {
  const cpf = normalizeCpf(value);
  if (!/^\d{11}$/u.test(cpf) || /^(\d)\1{10}$/u.test(cpf)) return false;
  const digit = length => {
    const sum = cpf.slice(0, length).split('').reduce(
      (total, character, index) => total + Number(character) * (length + 1 - index),
      0
    );
    const remainder = (sum * 10) % 11;
    return remainder === 10 ? 0 : remainder;
  };
  return digit(9) === Number(cpf[9]) && digit(10) === Number(cpf[10]);
}

export function getCpfPendingStatus(expiresAt, nowMs) {
  if (!expiresAt) return 'complete';
  const expiry = expiresAt instanceof Date ? expiresAt.getTime() : Date.parse(expiresAt);
  if (!Number.isFinite(expiry)) return 'unknown';
  return expiry <= nowMs ? 'expired' : 'pending';
}
