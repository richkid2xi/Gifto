import {
  createHash,
  randomBytes,
  randomInt,
  scrypt as callbackScrypt,
  timingSafeEqual,
} from "node:crypto";

const hashLength = 64;
const scryptOptions = {
  N: 32_768,
  r: 8,
  p: 1,
  maxmem: 128 * 1024 * 1024,
};

function derivePin(pin: string, salt: Buffer, pepper: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    callbackScrypt(`${pin}:${pepper}`, salt, hashLength, scryptOptions, (error, derived) => {
      if (error) reject(error);
      else resolve(derived as Buffer);
    });
  });
}

export function createClaimToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashClaimToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function createPin(): string {
  return String(randomInt(0, 10_000)).padStart(4, "0");
}

export async function hashPin(pin: string, pepper: string) {
  const salt = randomBytes(16);
  const derived = await derivePin(pin, salt, pepper);

  return {
    salt: salt.toString("base64url"),
    hash: derived.toString("base64url"),
  };
}

export async function verifyPin(
  pin: string,
  saltValue: string,
  hashValue: string,
  pepper: string,
): Promise<boolean> {
  const salt = Buffer.from(saltValue, "base64url");
  const expected = Buffer.from(hashValue, "base64url");
  if (salt.length !== 16 || expected.length !== hashLength) return false;
  const actual = await derivePin(pin, salt, pepper);
  return timingSafeEqual(actual, expected);
}
