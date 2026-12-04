// Пароли локальных аккаунтов хранятся только как PBKDF2-HMAC-SHA256 (120 000 итераций)
// с индивидуальной солью. Нужен защищённый контекст: file:// или https.

const ITERATIONS = 120_000;
const encoder = new TextEncoder();

async function deriveBits(password, salt) {
  if (!globalThis.crypto?.subtle) {
    throw new Error('Браузер не поддерживает защищённое хранение паролей. Откройте приложение по https или из файла.');
  }
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' }, key, 256);
  return new Uint8Array(bits);
}

export async function makePasswordRecord(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await deriveBits(password, salt);
  return { salt, hash };
}

export async function verifyPassword(password, record) {
  if (!record?.hash || !record?.salt) return false;
  const candidate = await deriveBits(password, record.salt);
  const expected = new Uint8Array(record.hash);
  if (candidate.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < candidate.length; i += 1) diff |= candidate[i] ^ expected[i];
  return diff === 0;
}
