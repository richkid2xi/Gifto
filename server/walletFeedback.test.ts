import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import test from 'node:test';
import { getBase58Decoder } from '@solana/kit';
import { createWalletFeedbackMessage, verifyWalletMessageSignature } from './walletFeedback';

test('requires a valid signature over the wallet-bound one-time challenge', () => {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const publicKeyBytes = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32);
  const walletAddress = getBase58Decoder().decode(publicKeyBytes);
  const nonce = 'one-time-challenge';
  const message = createWalletFeedbackMessage(walletAddress, nonce);
  const signature = sign(null, Buffer.from(message, 'utf8'), privateKey).toString('base64');

  assert.equal(verifyWalletMessageSignature(walletAddress, message, signature), true);
  assert.equal(verifyWalletMessageSignature(walletAddress, `${message} changed`, signature), false);
  assert.equal(verifyWalletMessageSignature(walletAddress, message, 'invalid'), false);
});
