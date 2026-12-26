/** HMAC-SHA256 signing for the calls between Convex and n8n. */

export const TIMESTAMP_HEADER = "x-lendloop-timestamp";
export const SIGNATURE_HEADER = "x-lendloop-signature";
export const TOLERANCE_SECONDS = 300;

const encoder = new TextEncoder();

function hmacKey(secret: string) {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

export async function sign(secret: string, message: string) {
  const bytes = await crypto.subtle.sign(
    "HMAC",
    await hmacKey(secret),
    encoder.encode(message),
  );
  const hex = Array.from(new Uint8Array(bytes), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  return `sha256=${hex}`;
}

/**
 * Checks signature and age. `crypto.subtle.verify` compares in constant time.
 */
export async function verify(options: {
  secret: string;
  message: string;
  signature: string | null;
  timestamp: string | null;
  now: number;
}) {
  const { secret, message, signature, timestamp, now } = options;
  if (!signature || !/^sha256=[0-9a-f]{64}$/.test(signature)) return false;
  if (!timestamp || !/^\d+$/.test(timestamp)) return false;
  if (Math.abs(now / 1000 - Number(timestamp)) > TOLERANCE_SECONDS) {
    return false;
  }
  const bytes = Uint8Array.from(signature.slice(7).match(/../g)!, (pair) =>
    parseInt(pair, 16),
  );
  return await crypto.subtle.verify(
    "HMAC",
    await hmacKey(secret),
    bytes,
    encoder.encode(message),
  );
}

/** Throws rather than sign or accept anything with an empty secret. */
export function requireEnv(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set on the Convex deployment`);
  return value;
}
