import { createPublicKey, verify as verifySignature } from "node:crypto";
import { getBase58Encoder } from "@solana/kit";

const base58Encoder = getBase58Encoder();
const ed25519SpkiPrefix = Buffer.from("302a300506032b6570032100", "hex");

export function createWalletFeedbackMessage(walletAddress: string, nonce: string): string {
  return `Authorize Gifto to show private recipient feedback for ${walletAddress}.\nOne-time challenge: ${nonce}`;
}

export function verifyWalletMessageSignature(
  walletAddress: string,
  message: string,
  signatureBase64: string,
): boolean {
  if (!/^[A-Za-z0-9+/]{86}==$/.test(signatureBase64)) return false;
  const signature = Buffer.from(signatureBase64, "base64");
  if (signature.length !== 64) return false;

  const publicKeyBytes = base58Encoder.encode(walletAddress);
  const publicKey = createPublicKey({
    key: Buffer.concat([ed25519SpkiPrefix, Buffer.from(publicKeyBytes)]),
    format: "der",
    type: "spki",
  });
  return verifySignature(null, Buffer.from(message, "utf8"), publicKey, signature);
}
