/**
 * Lightweight deterministic password hash helper for client-side network lock verification.
 * Note: For real backend authentication, use server-side bcrypt/Argon2 verification over HTTPS.
 */
export function hashNetworkSecret(secret: string): string {
  const salted = `kozgu_vms_net::${secret}`;
  let h1 = 0xdeadbeef ^ salted.length;
  let h2 = 0x41c6ce57 ^ salted.length;
  for (let i = 0; i < salted.length; i++) {
    const ch = salted.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
    Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
    Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0)
    .toString(16)
    .padStart(8, '0')}`;
}

export function verifyNetworkSecret(input: string, storedHash: string): boolean {
  if (!storedHash) return true;
  return hashNetworkSecret(input) === storedHash;
}
