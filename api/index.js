// server/index.ts
import "dotenv/config";
import { createHash as createHash3, randomBytes as randomBytes2, randomUUID } from "node:crypto";
import express from "express";
import { Prisma, PrismaClient } from "@prisma/client";
import { address as address2 } from "@solana/kit";
import { z as z2 } from "zod";

// server/config.ts
var DEFAULT_COINGECKO_API_BASE_URL = "https://pro-api.coingecko.com/api/v3";
var DEFAULT_COINGECKO_API_KEY_HEADER = "x-cg-pro-api-key";
var DEFAULT_PAYSTACK_API_BASE_URL = "https://api.paystack.co";
var DEFAULT_DISPLAY_CURRENCIES = "ghs,usd";
var COINGECKO_COIN_IDS = {
  SOL: "solana",
  USDC: "usd-coin",
  PYTH: "pyth-network",
};
var SOLANA_DEVNET_USDC_MINT = "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU";

// server/solana.ts
import { createHash } from "node:crypto";
import {
  appendTransactionMessageInstruction,
  address,
  blockhash,
  createKeyPairSignerFromBytes,
  createTransactionMessage,
  getSignatureFromTransaction,
  getTransactionEncoder,
  getAddressDecoder,
  getAddressEncoder,
  getProgramDerivedAddress,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
} from "@solana/kit";
var TOKEN_PROGRAM_ID = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
var TOKEN_2022_PROGRAM_ID = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
var ASSOCIATED_TOKEN_PROGRAM_ID = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";
var SYSTEM_PROGRAM_ID = "11111111111111111111111111111111";
var addressEncoder = getAddressEncoder();
var addressDecoder = getAddressDecoder();
var ConfigurationError = class extends Error {
  constructor(missing) {
    super(`Missing required configuration: ${missing.join(", ")}`);
    this.missing = missing;
  }
  missing;
};
function getSolanaRpcUrl() {
  const missing = ["SOLANA_RPC_URL", "SOLANA_NETWORK", "SOLANA_ESCROW_PROGRAM_ID"].filter(
    (name) => !process.env[name]?.trim(),
  );
  if (missing.length) throw new ConfigurationError(missing);
  if (process.env.SOLANA_NETWORK?.trim().toLowerCase() !== "devnet") {
    throw new ConfigurationError(["SOLANA_NETWORK must be devnet"]);
  }
  return process.env.SOLANA_RPC_URL.trim();
}
function getProgramId() {
  const value = process.env.SOLANA_ESCROW_PROGRAM_ID?.trim();
  if (!value) throw new ConfigurationError(["SOLANA_ESCROW_PROGRAM_ID"]);
  try {
    return address(value);
  } catch {
    throw new ConfigurationError(["SOLANA_ESCROW_PROGRAM_ID must be a valid address"]);
  }
}
function getAssetMint(asset) {
  if (asset === "SOL") return null;
  const value = asset === "USDC" ? SOLANA_DEVNET_USDC_MINT : process.env.SOLANA_PYTH_MINT?.trim();
  if (!value) {
    throw new ConfigurationError([
      "SOLANA_PYTH_MINT (a verified custom Devnet PYTH mint is required; the official PYTH mint is Mainnet-only)",
    ]);
  }
  try {
    return address(value);
  } catch {
    throw new ConfigurationError([`${asset} mint address must be a valid base58 Solana address`]);
  }
}
async function solanaRpcCall(method, params) {
  const rpcUrl = getSolanaRpcUrl();
  const response = await fetch(rpcUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  if (!response.ok) throw new Error(`Solana RPC request failed (${response.status}).`);
  const payload = await response.json();
  if (payload.error) throw new Error(payload.error.message || "Solana RPC returned an error.");
  if (payload.result === void 0) throw new Error("Solana RPC returned an empty result.");
  return payload.result;
}
async function deriveAddress(programAddress, seeds) {
  const [derivedAddress, bump] = await getProgramDerivedAddress({
    programAddress,
    seeds: seeds.map((seed) => new Uint8Array(seed)),
  });
  return { address: derivedAddress, bump };
}
async function getMintMetadata(mintAddress) {
  const result = await solanaRpcCall("getAccountInfo", [
    mintAddress,
    { commitment: "confirmed", encoding: "base64" },
  ]);
  const account = result.value;
  if (!account) {
    throw new Error(
      `Token mint ${mintAddress} was not found on the configured Solana cluster. Set a valid mint for this network.`,
    );
  }
  const isSupportedProgram =
    account.owner === TOKEN_PROGRAM_ID || account.owner === TOKEN_2022_PROGRAM_ID;
  if (!isSupportedProgram) {
    if (account.owner === SYSTEM_PROGRAM_ID) {
      throw new Error(
        `Token mint ${mintAddress} exists on this cluster but is not initialized as a token mint (owned by the System Program). Configure a real SPL Token or Token-2022 mint for this network.`,
      );
    }
    throw new Error(
      `Token mint ${mintAddress} is owned by an unscient program (${account.owner}). Only SPL Token or Token-2022 mints are supported.`,
    );
  }
  const data = Buffer.from(account.data[0], "base64");
  if (data.length < 82)
    throw new Error(
      `Token mint ${mintAddress} account data is too short (${data.length} bytes) to be a valid mint.`,
    );
  const decimals = data[44];
  const isInitialized = data[45];
  if (isInitialized !== 1)
    throw new Error(`Token mint ${mintAddress} is not initialized as a mint account.`);
  if (decimals > 18)
    throw new Error(
      `Token mint ${mintAddress} reports an unsupported decimal precision (${decimals}).`,
    );
  return { decimals, tokenProgramId: address(account.owner) };
}
function instructionDiscriminator(name) {
  return createHash("sha256").update(`global:${name}`).digest().subarray(0, 8);
}
function encodeLockData(name, giftId, amount, expiresAt) {
  if (amount <= 0n || amount > 18446744073709551615n) {
    throw new Error("The transfer amount is outside the supported on-chain range.");
  }
  const amountBytes = Buffer.alloc(8);
  const expiryBytes = Buffer.alloc(8);
  amountBytes.writeBigUInt64LE(amount);
  expiryBytes.writeBigInt64LE(expiresAt);
  return Buffer.concat([instructionDiscriminator(name), giftId, amountBytes, expiryBytes]).toString(
    "base64",
  );
}
async function deriveAssociatedTokenAddress(owner, mint, tokenProgramId) {
  const result = await deriveAddress(address(ASSOCIATED_TOKEN_PROGRAM_ID), [
    new Uint8Array(addressEncoder.encode(owner)),
    new Uint8Array(addressEncoder.encode(tokenProgramId)),
    new Uint8Array(addressEncoder.encode(mint)),
  ]);
  return result.address;
}
async function buildLockInstruction(input) {
  const programId = getProgramId();
  const [configAddress] = await Promise.all([
    deriveAddress(programId, [new TextEncoder().encode("config")]),
  ]);
  const configAccount = await solanaRpcCall("getAccountInfo", [
    configAddress.address,
    { commitment: "confirmed", encoding: "base64" },
  ]);
  if (!configAccount.value || configAccount.value.owner !== programId) {
    throw new ConfigurationError(["The escrow program config has not been initialized on Devnet"]);
  }
  const escrow = await deriveAddress(programId, [
    new TextEncoder().encode("escrow"),
    new Uint8Array(addressEncoder.encode(input.sender)),
    input.giftId,
  ]);
  const expiresAt = BigInt(Math.floor(input.expiresAt.getTime() / 1e3));
  const accounts = [
    { address: configAddress.address, role: 0 },
    { address: escrow.address, role: 1 },
  ];
  let name = "lock_sol";
  if (input.asset === "SOL") {
    accounts.push({ address: input.sender, role: 3 }, { address: SYSTEM_PROGRAM_ID, role: 0 });
  } else {
    const mint = getAssetMint(input.asset);
    if (!mint) throw new ConfigurationError([`Mint configuration for ${input.asset}`]);
    const metadata = await getMintMetadata(mint);
    const senderTokenAddress = await deriveAssociatedTokenAddress(
      input.sender,
      mint,
      metadata.tokenProgramId,
    );
    const vaultAddress = await deriveAssociatedTokenAddress(
      escrow.address,
      mint,
      metadata.tokenProgramId,
    );
    const senderToken = await solanaRpcCall("getAccountInfo", [
      senderTokenAddress,
      { commitment: "confirmed", encoding: "base64" },
    ]);
    if (!senderToken.value || senderToken.value.owner !== metadata.tokenProgramId) {
      throw new Error(`The connected wallet has no associated ${input.asset} token account.`);
    }
    name = "lock_token";
    accounts.push(
      { address: vaultAddress, role: 1 },
      { address: input.sender, role: 3 },
      { address: senderTokenAddress, role: 1 },
      { address: mint, role: 0 },
      { address: metadata.tokenProgramId, role: 0 },
      { address: ASSOCIATED_TOKEN_PROGRAM_ID, role: 0 },
      { address: SYSTEM_PROGRAM_ID, role: 0 },
    );
  }
  return {
    programAddress: programId,
    accounts,
    data: encodeLockData(name, input.giftId, input.amountAtomic, expiresAt),
    escrowAddress: escrow.address,
    mintAddress: getAssetMint(input.asset),
  };
}
function validateLockedEscrow(input) {
  const { accountData } = input;
  if (input.owner !== input.expectedOwner || accountData.length < 154) return false;
  const sender = addressDecoder.decode(accountData.subarray(8, 40));
  const mint = addressDecoder.decode(accountData.subarray(72, 104));
  const amount = accountData.readBigUInt64LE(104);
  const giftId = accountData.subarray(120, 152);
  const status = accountData.readUInt8(152);
  const expectedMint = input.expectedMint ?? address(SYSTEM_PROGRAM_ID);
  return (
    sender === input.expectedSender &&
    mint === expectedMint &&
    amount === input.expectedAmount &&
    giftId.equals(input.expectedGiftId) &&
    status === 0
  );
}
async function buildRefundInstruction(input) {
  const programId = getProgramId();
  const escrow = await deriveAddress(programId, [
    new TextEncoder().encode("escrow"),
    new Uint8Array(addressEncoder.encode(input.sender)),
    input.giftId,
  ]);
  if (input.asset === "SOL") {
    return {
      programAddress: programId,
      accounts: [
        { address: escrow.address, role: 1 },
        { address: input.sender, role: 3 },
      ],
      data: instructionDiscriminator("refund_sol").toString("base64"),
      escrowAddress: escrow.address,
    };
  }
  const mint = getAssetMint(input.asset);
  if (!mint) throw new ConfigurationError([`Mint configuration for ${input.asset}`]);
  const metadata = await getMintMetadata(mint);
  const vaultAddress = await deriveAssociatedTokenAddress(
    escrow.address,
    mint,
    metadata.tokenProgramId,
  );
  const senderTokenAddress = await deriveAssociatedTokenAddress(
    input.sender,
    mint,
    metadata.tokenProgramId,
  );
  return {
    programAddress: programId,
    accounts: [
      { address: escrow.address, role: 1 },
      { address: input.sender, role: 3 },
      { address: mint, role: 0 },
      { address: vaultAddress, role: 1 },
      { address: senderTokenAddress, role: 1 },
      { address: metadata.tokenProgramId, role: 0 },
    ],
    data: instructionDiscriminator("refund_token").toString("base64"),
    escrowAddress: escrow.address,
  };
}
function getEscrowAuthoritySecret() {
  const configured = process.env.SOLANA_ESCROW_AUTHORITY_SECRET?.trim();
  if (!configured) throw new ConfigurationError(["SOLANA_ESCROW_AUTHORITY_SECRET"]);
  try {
    const bytes = configured.startsWith("[")
      ? Uint8Array.from(JSON.parse(configured))
      : Buffer.from(configured, "base64");
    if (bytes.length !== 64) throw new Error("Invalid secret key length.");
    return bytes;
  } catch {
    throw new ConfigurationError([
      "SOLANA_ESCROW_AUTHORITY_SECRET must be a base64-encoded 64-byte keypair",
    ]);
  }
}
function getTreasuryAddress() {
  const value = process.env.SOLANA_TREASURY_PUBKEY?.trim();
  if (!value) throw new ConfigurationError(["SOLANA_TREASURY_PUBKEY"]);
  try {
    return address(value);
  } catch {
    throw new ConfigurationError(["SOLANA_TREASURY_PUBKEY must be a valid address"]);
  }
}
async function getEscrowAuthority() {
  const configuredAddress = process.env.SOLANA_ESCROW_AUTHORITY_PUBKEY?.trim();
  if (!configuredAddress) throw new ConfigurationError(["SOLANA_ESCROW_AUTHORITY_PUBKEY"]);
  const signer = await createKeyPairSignerFromBytes(getEscrowAuthoritySecret());
  if (signer.address !== address(configuredAddress)) {
    throw new ConfigurationError([
      "SOLANA_ESCROW_AUTHORITY_SECRET must match SOLANA_ESCROW_AUTHORITY_PUBKEY",
    ]);
  }
  return signer;
}
async function assertEscrowSettlementConfigured() {
  getSolanaRpcUrl();
  const programId = getProgramId();
  const treasury = getTreasuryAddress();
  const authority = await getEscrowAuthority();
  const config = await deriveAddress(programId, [new TextEncoder().encode("config")]);
  const result = await solanaRpcCall("getAccountInfo", [
    config.address,
    { commitment: "confirmed", encoding: "base64" },
  ]);
  if (!result.value || result.value.owner !== programId) {
    throw new ConfigurationError([
      "Escrow program config is not initialized on the configured cluster",
    ]);
  }
  const configData = Buffer.from(result.value.data[0], "base64");
  if (
    configData.length < 73 ||
    addressDecoder.decode(configData.subarray(8, 40)) !== authority.address ||
    addressDecoder.decode(configData.subarray(40, 72)) !== treasury
  ) {
    throw new ConfigurationError([
      "On-chain escrow authority or treasury configuration does not match the server environment",
    ]);
  }
}
function releaseInstructionDiscriminator(name) {
  return createHash("sha256").update(`global:${name}`).digest().subarray(0, 8);
}
async function prepareEscrowRelease(input) {
  const authority = await getEscrowAuthority();
  const treasury = getTreasuryAddress();
  const programId = getProgramId();
  const [config, escrow] = await Promise.all([
    deriveAddress(programId, [new TextEncoder().encode("config")]),
    deriveAddress(programId, [
      new TextEncoder().encode("escrow"),
      new Uint8Array(addressEncoder.encode(input.sender)),
      input.giftId,
    ]),
  ]);
  if (escrow.address !== input.escrowAddress) {
    throw new Error("The transfer escrow address does not match the on-chain derivation.");
  }
  const [configResult, escrowResult] = await Promise.all([
    solanaRpcCall("getAccountInfo", [
      config.address,
      { commitment: "confirmed", encoding: "base64" },
    ]),
    solanaRpcCall("getAccountInfo", [
      input.escrowAddress,
      { commitment: "confirmed", encoding: "base64" },
    ]),
  ]);
  if (
    !configResult.value ||
    configResult.value.owner !== programId ||
    escrowResult.value?.owner !== programId
  ) {
    throw new Error(
      "The escrow or program configuration is not available on the configured Solana cluster.",
    );
  }
  const configData = Buffer.from(configResult.value.data[0], "base64");
  if (
    configData.length < 73 ||
    addressDecoder.decode(configData.subarray(8, 40)) !== authority.address ||
    addressDecoder.decode(configData.subarray(40, 72)) !== treasury
  ) {
    throw new ConfigurationError([
      "On-chain escrow authority or treasury configuration does not match the server environment",
    ]);
  }
  const validEscrow = validateLockedEscrow({
    accountData: Buffer.from(escrowResult.value.data[0], "base64"),
    owner: escrowResult.value.owner,
    expectedOwner: programId,
    expectedSender: input.sender,
    expectedGiftId: input.giftId,
    expectedAmount: input.amountAtomic,
    expectedMint: input.mintAddress,
  });
  if (!validEscrow) throw new Error("The on-chain escrow is not locked for this transfer.");
  const accounts = [
    { address: config.address, role: 0 },
    { address: escrow.address, role: 1 },
    { address: authority.address, role: 3 },
  ];
  let instructionData = releaseInstructionDiscriminator("release_sol");
  if (input.mintAddress) {
    const metadata = await getMintMetadata(input.mintAddress);
    const vaultAddress = await deriveAssociatedTokenAddress(
      escrow.address,
      input.mintAddress,
      metadata.tokenProgramId,
    );
    const treasuryTokenAddress = await deriveAssociatedTokenAddress(
      treasury,
      input.mintAddress,
      metadata.tokenProgramId,
    );
    accounts.push(
      { address: treasury, role: 0 },
      { address: input.mintAddress, role: 0 },
      { address: vaultAddress, role: 1 },
      { address: treasuryTokenAddress, role: 1 },
      { address: metadata.tokenProgramId, role: 0 },
      { address: address(ASSOCIATED_TOKEN_PROGRAM_ID), role: 0 },
      { address: address(SYSTEM_PROGRAM_ID), role: 0 },
    );
    instructionData = releaseInstructionDiscriminator("release_token");
  } else {
    accounts.push({ address: treasury, role: 1 });
  }
  const instruction = {
    programAddress: programId,
    accounts: accounts.map((account) => ({ ...account, role: account.role })),
    data: instructionData,
  };
  const blockhashResult = await solanaRpcCall("getLatestBlockhash", [{ commitment: "confirmed" }]);
  const message = createTransactionMessage({ version: 0 });
  const withFeePayer = setTransactionMessageFeePayerSigner(authority, message);
  const withLifetime = setTransactionMessageLifetimeUsingBlockhash(
    {
      blockhash: blockhash(blockhashResult.value.blockhash),
      lastValidBlockHeight: BigInt(blockhashResult.value.lastValidBlockHeight),
    },
    withFeePayer,
  );
  const completeMessage = appendTransactionMessageInstruction(instruction, withLifetime);
  const signedTransaction = await signTransactionMessageWithSigners(completeMessage);
  const transactionBytes = getTransactionEncoder().encode(signedTransaction);
  return {
    signature: getSignatureFromTransaction(signedTransaction),
    transactionBase64: Buffer.from(transactionBytes).toString("base64"),
    lastValidBlockHeight: String(blockhashResult.value.lastValidBlockHeight),
  };
}
async function submitEscrowRelease(transactionBase64, expectedSignature) {
  const submittedSignature = await solanaRpcCall("sendTransaction", [
    transactionBase64,
    { encoding: "base64", preflightCommitment: "confirmed", maxRetries: 3 },
  ]);
  if (submittedSignature !== expectedSignature) {
    throw new Error("Solana returned a different escrow settlement signature.");
  }
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const result = await solanaRpcCall("getSignatureStatuses", [
      [expectedSignature],
      { searchTransactionHistory: true },
    ]);
    const status = result.value?.[0];
    if (status?.err) throw new Error("The Solana escrow release transaction failed.");
    if (status && ["confirmed", "finalized"].includes(status.confirmationStatus || "")) return;
    await new Promise((resolve) => setTimeout(resolve, 1e3));
  }
  throw new Error("The Solana escrow release was submitted but is still awaiting confirmation.");
}

// server/security.ts
import {
  createHash as createHash2,
  randomBytes,
  randomInt,
  scrypt as callbackScrypt,
  timingSafeEqual,
} from "node:crypto";
var hashLength = 64;
var scryptOptions = {
  N: 32768,
  r: 8,
  p: 1,
  maxmem: 128 * 1024 * 1024,
};
function derivePin(pin, salt, pepper) {
  return new Promise((resolve, reject) => {
    callbackScrypt(`${pin}:${pepper}`, salt, hashLength, scryptOptions, (error, derived) => {
      if (error) reject(error);
      else resolve(derived);
    });
  });
}
function createClaimToken() {
  return randomBytes(32).toString("base64url");
}
function hashClaimToken(token) {
  return createHash2("sha256").update(token).digest("hex");
}
async function hashPin(pin, pepper) {
  const salt = randomBytes(16);
  const derived = await derivePin(pin, salt, pepper);
  return {
    salt: salt.toString("base64url"),
    hash: derived.toString("base64url"),
  };
}
async function verifyPin(pin, saltValue, hashValue, pepper) {
  const salt = Buffer.from(saltValue, "base64url");
  const expected = Buffer.from(hashValue, "base64url");
  if (salt.length !== 16 || expected.length !== hashLength) return false;
  const actual = await derivePin(pin, salt, pepper);
  return timingSafeEqual(actual, expected);
}

// server/feedback.ts
import { z } from "zod";
var giftFeedbackInput = z
  .object({
    message: z.string().trim().max(140).optional(),
    reaction: z.enum(["\u2764\uFE0F", "\u{1F389}", "\u{1F64F}", "\u{1F60A}"]).optional(),
    rating: z.number().int().min(1).max(5).optional(),
  })
  .strict()
  .refine((feedback) => Boolean(feedback.message || feedback.reaction || feedback.rating), {
    message: "Include a thank-you message, reaction, or rating.",
  });

// src/lib/claim/constants.ts
var FEE_RATE = 0.025;
var roundHalfUp = (value) => Math.floor(value * 100 + 0.5) / 100;
function calcFee(gross) {
  const roundedGross = roundHalfUp(gross);
  const fee = roundHalfUp(roundedGross * FEE_RATE);
  return { gross: roundedGross, fee, net: roundHalfUp(roundedGross - fee) };
}

// server/paystack.ts
import { createHmac, timingSafeEqual as timingSafeEqual2 } from "node:crypto";
var PaystackError = class extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
    this.name = "PaystackError";
  }
  status;
};
var PaystackConfigurationError = class extends Error {
  constructor(missing) {
    super("Paystack payouts are not configured yet.");
    this.missing = missing;
    this.name = "PaystackConfigurationError";
  }
  missing;
  code = "configuration_required";
};
function normalizeGhanaPhoneNumber(value) {
  const trimmed = value.trim();
  const digits = trimmed.replace(/\D/g, "");
  if (/^0\d{9}$/.test(digits)) return digits;
  if (/^233\d{9}$/.test(digits)) return `0${digits.slice(3)}`;
  throw new Error("Enter a valid 10-digit Ghana mobile money number.");
}
function getPaystackBankCode(network) {
  const normalized = network
    .trim()
    .toLowerCase()
    .replace(/[\s_-]/g, "");
  if (normalized === "mtn") return "MTN";
  if (["telecel", "vodafone", "vod"].includes(normalized)) return "VOD";
  if (["at", "airteltigo", "atl"].includes(normalized)) return "ATL";
  throw new Error("Choose a supported Ghana mobile money network.");
}
function isValidPaystackReference(reference) {
  return /^[a-z0-9_-]{16,50}$/.test(reference);
}
function verifyPaystackSignature(rawBody, signature, secret) {
  if (!/^[\da-f]{128}$/i.test(signature)) return false;
  const expected = createHmac("sha512", secret).update(rawBody).digest();
  const received = Buffer.from(signature, "hex");
  return received.length === expected.length && timingSafeEqual2(received, expected);
}
function getPaystackConfig() {
  const secretKey = process.env.PAYSTACK_SECRET_KEY?.trim();
  if (!secretKey) throw new PaystackConfigurationError(["PAYSTACK_SECRET_KEY"]);
  const baseUrl = process.env.PAYSTACK_BASE_URL?.trim() || DEFAULT_PAYSTACK_API_BASE_URL;
  let url;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new PaystackConfigurationError(["PAYSTACK_BASE_URL must be a valid URL"]);
  }
  if (url.protocol !== "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
    throw new PaystackConfigurationError(["PAYSTACK_BASE_URL must use HTTPS"]);
  }
  return { secretKey, baseUrl: url.toString().replace(/\/+$/, "") };
}
function assertPaystackConfigured() {
  getPaystackConfig();
}
async function paystackRequest(path, init) {
  const { secretKey, baseUrl } = getPaystackConfig();
  let response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/json",
        ...init?.headers,
      },
      signal: AbortSignal.timeout(15e3),
    });
  } catch {
    throw new PaystackError(
      "Paystack is temporarily unavailable. Check the transfer status before retrying.",
      0,
    );
  }
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.status || result.data === void 0) {
    const providerMessage =
      typeof result?.message === "string" && result.message.trim()
        ? result.message.trim()
        : "Paystack could not complete the payout request.";
    throw new PaystackError(providerMessage, response.status);
  }
  return result.data;
}
async function createTransferRecipient(input) {
  const name = input.name.trim();
  if (!name || name.length > 120) throw new Error("Enter the recipient name.");
  const accountNumber = normalizeGhanaPhoneNumber(input.accountNumber);
  const bankCode = getPaystackBankCode(input.network);
  const data = await paystackRequest("/transferrecipient", {
    method: "POST",
    body: JSON.stringify({
      type: "mobile_money",
      name,
      account_number: accountNumber,
      bank_code: bankCode,
      currency: "GHS",
    }),
  });
  if (!data.recipient_code || !/^RCP_/.test(data.recipient_code)) {
    throw new PaystackError("Paystack returned an invalid transfer recipient.", 502);
  }
  return data;
}
async function initiateTransfer(input) {
  if (!Number.isSafeInteger(input.amountPesewas) || input.amountPesewas <= 0) {
    throw new Error("The payout amount must be a positive whole number of pesewas.");
  }
  if (!/^RCP_/.test(input.recipientCode)) throw new Error("The Paystack recipient is invalid.");
  if (!isValidPaystackReference(input.reference))
    throw new Error("The Paystack reference is invalid.");
  const data = await paystackRequest("/transfer", {
    method: "POST",
    body: JSON.stringify({
      source: "balance",
      amount: input.amountPesewas,
      recipient: input.recipientCode,
      currency: "GHS",
      reference: input.reference,
      reason: input.reason.slice(0, 100),
    }),
  });
  if (
    !data.transfer_code ||
    !/^TRF_/.test(data.transfer_code) ||
    data.reference !== input.reference
  ) {
    throw new PaystackError("Paystack returned an invalid transfer record.", 502);
  }
  return data;
}
async function verifyTransfer(reference) {
  if (!isValidPaystackReference(reference)) throw new Error("The Paystack reference is invalid.");
  const data = await paystackRequest(`/transfer/verify/${encodeURIComponent(reference)}`);
  if (data.reference !== reference)
    throw new PaystackError("Paystack returned a mismatched transfer record.", 502);
  return data;
}
async function getPaystackBalances() {
  return paystackRequest("/balance");
}
function getPaystackWebhookSecret() {
  const secret = process.env.PAYSTACK_SECRET_KEY?.trim();
  if (!secret) throw new PaystackConfigurationError(["PAYSTACK_SECRET_KEY"]);
  return secret;
}

// server/walletFeedback.ts
import { createPublicKey, verify as verifySignature } from "node:crypto";
import { getBase58Encoder } from "@solana/kit";
var base58Encoder = getBase58Encoder();
var ed25519SpkiPrefix = Buffer.from("302a300506032b6570032100", "hex");
function createWalletFeedbackMessage(walletAddress, nonce) {
  return `Authorize Gifto to show private recipient feedback for ${walletAddress}.
One-time challenge: ${nonce}`;
}
function verifyWalletMessageSignature(walletAddress, message, signatureBase64) {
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

// server/index.ts
var prisma = new PrismaClient();
var app = express();
var apiPort = Number.parseInt(process.env.API_PORT || "3001", 10);
var MAX_PIN_ATTEMPTS = 5;
var PIN_LOCK_MINUTES = 15;
var CLAIM_SESSION_MILLISECONDS = 12 * 60 * 60 * 1e3;
var WALLET_FEEDBACK_SESSION_MILLISECONDS = 12 * 60 * 60 * 1e3;
var REQUIRED_ENV_VARS = [
  "SOLANA_RPC_URL",
  "SOLANA_NETWORK",
  "SOLANA_ESCROW_PROGRAM_ID",
  "SOLANA_PYTH_MINT",
];
function missingRequiredEnvironmentVariables() {
  return REQUIRED_ENV_VARS.filter((name) => !process.env[name]?.trim());
}
function validateStartupEnvironment() {
  const missing = missingRequiredEnvironmentVariables();
  if (missing.length > 0) {
    console.warn(
      `Gifto API is missing required environment variables: ${missing.join(", ")}. Solana transfer features for these variables will fail until they are set.`,
    );
  }
}
var HttpError = class extends Error {
  constructor(status, code, message, missing = []) {
    super(message);
    this.status = status;
    this.code = code;
    this.missing = missing;
  }
  status;
  code;
  missing;
};
app.disable("x-powered-by");
app.use(
  express.json({
    limit: "32kb",
    verify: (request, _response, body) => {
      if (request.originalUrl.startsWith("/api/paystack/webhook")) {
        request.rawBody = Buffer.from(body);
      }
    },
  }),
);
var rateLimitWindows = /* @__PURE__ */ new Map();
function rateLimit(limit, windowMs) {
  return (req, res, next) => {
    const now = Date.now();
    const key = `${req.ip || "unknown"}:${req.path.includes("verify-pin") ? "pin" : "api"}`;
    const current = rateLimitWindows.get(key);
    if (!current || now - current.startedAt >= windowMs) {
      rateLimitWindows.set(key, { startedAt: now, count: 1 });
      next();
      return;
    }
    if (current.count >= limit) {
      res.status(429).json({
        error: { code: "rate_limited", message: "Too many requests. Try again shortly." },
      });
      return;
    }
    current.count += 1;
    next();
  };
}
app.use("/api", rateLimit(300, 6e4));
app.use("/api/claims", rateLimit(20, 6e4));
function assertDatabaseConfigured() {
  if (!process.env.DATABASE_URL?.trim()) {
    throw new ConfigurationError(["DATABASE_URL"]);
  }
}
function asTransferAsset(value) {
  if (value === "SOL" || value === "USDC" || value === "PYTH") return value;
  throw new HttpError(400, "invalid_asset", "Choose SOL, USDC, or PYTH.");
}
function expiryDate(expiry, now = Date.now()) {
  const durationMs =
    expiry === "24 hours"
      ? 24 * 60 * 60 * 1e3
      : expiry === "3 days"
        ? 3 * 24 * 60 * 60 * 1e3
        : expiry === "7 days"
          ? 7 * 24 * 60 * 60 * 1e3
          : 0;
  if (!durationMs) throw new HttpError(400, "invalid_expiry", "Choose a supported gift expiry.");
  return new Date(now + durationMs);
}
function requirePinSecret() {
  const secret = process.env.PIN_HASH_SECRET?.trim();
  if (!secret || secret.length < 32) {
    throw new ConfigurationError(["PIN_HASH_SECRET (must contain at least 32 characters)"]);
  }
  return secret;
}
var quoteInput = z2.object({
  senderWallet: z2.string().min(32).max(44),
  asset: z2.enum(["SOL", "USDC", "PYTH"]),
  amountGhs: z2.number().finite().positive(),
});
var prepareInput = z2
  .object({
    quoteId: z2.string().uuid(),
    senderWallet: z2.string().min(32).max(44),
    senderName: z2.string().trim().min(1).max(80),
    recipientName: z2.string().trim().min(1).max(80),
    message: z2.string().max(500),
    expiry: z2.enum(["24 hours", "3 days", "7 days"]),
    pinProtected: z2.boolean(),
    pinCode: z2
      .string()
      .regex(/^\d{4}$/)
      .optional(),
  })
  .superRefine((input, context) => {
    if (input.pinProtected && !input.pinCode) {
      context.addIssue({
        code: "custom",
        path: ["pinCode"],
        message: "A four-digit PIN is required.",
      });
    }
    if (!input.pinProtected && input.pinCode) {
      context.addIssue({
        code: "custom",
        path: ["pinCode"],
        message: "Do not send a PIN when PIN protection is disabled.",
      });
    }
  });
function parseWalletAddress(value) {
  try {
    return address2(value);
  } catch {
    throw new HttpError(400, "invalid_wallet", "The connected wallet address is invalid.");
  }
}
function formatAtomicAmount(amount, decimals) {
  const scale = 10n ** BigInt(decimals);
  const whole = (amount / scale).toString();
  const fraction = (amount % scale).toString().padStart(decimals, "0").replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole;
}
var COINGECKO_CACHE_TTL_MS = 15e3;
var coinGeckoCache = null;
var coinGeckoInFlight = null;
function resolveDisplayCurrencies() {
  const raw = process.env.COINGECKO_DISPLAY_CURRENCIES?.trim();
  if (raw) {
    const currencies = raw
      .split(",")
      .map((c) => c.trim().toLowerCase())
      .filter((c) => c.length > 0);
    if (currencies.length > 0) return [...new Set(currencies)];
  }
  return DEFAULT_DISPLAY_CURRENCIES.split(",");
}
async function fetchCoinGeckoRawPrices() {
  const apiKey = process.env.COINGECKO_API_KEY?.trim();
  const apiKeyHeader =
    process.env.COINGECKO_API_KEY_HEADER?.trim().toLowerCase() || DEFAULT_COINGECKO_API_KEY_HEADER;
  const baseUrl = process.env.COINGECKO_API_BASE_URL?.trim() || DEFAULT_COINGECKO_API_BASE_URL;
  const missing = [!apiKey ? "COINGECKO_API_KEY" : ""].filter(Boolean);
  if (missing.length) throw new ConfigurationError(missing);
  if (apiKeyHeader !== "x-cg-demo-api-key" && apiKeyHeader !== "x-cg-pro-api-key") {
    throw new ConfigurationError([
      "COINGECKO_API_KEY_HEADER must be x-cg-demo-api-key or x-cg-pro-api-key",
    ]);
  }
  let endpoint;
  try {
    endpoint = new URL(`${baseUrl.replace(/\/+$/, "")}/simple/price`);
  } catch {
    throw new ConfigurationError(["COINGECKO_API_BASE_URL must be a valid URL"]);
  }
  if (
    endpoint.protocol !== "https:" &&
    endpoint.hostname !== "localhost" &&
    endpoint.hostname !== "127.0.0.1"
  ) {
    throw new ConfigurationError(["COINGECKO_API_BASE_URL must use HTTPS"]);
  }
  endpoint.searchParams.set("ids", Object.values(COINGECKO_COIN_IDS).join(","));
  endpoint.searchParams.set("vs_currencies", resolveDisplayCurrencies().join(","));
  endpoint.searchParams.set("include_24hr_change", "true");
  endpoint.searchParams.set("include_24hr_vol", "true");
  let response;
  try {
    response = await fetch(endpoint, {
      headers: { [apiKeyHeader]: apiKey },
      signal: AbortSignal.timeout(8e3),
    });
  } catch {
    throw new HttpError(
      502,
      "price_unavailable",
      "Could not retrieve a live token price. Try again.",
    );
  }
  if (!response.ok)
    throw new HttpError(
      502,
      "price_unavailable",
      "The live token price service returned an error.",
    );
  const body = await response.json().catch(() => null);
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new HttpError(502, "price_unavailable", "The live token price response was invalid.");
  }
  return { rawPrices: body, updatedAt: /* @__PURE__ */ new Date().toISOString() };
}
async function getCoinGeckoPrices() {
  const now = Date.now();
  if (coinGeckoCache && coinGeckoCache.expiresAt > now) {
    return coinGeckoCache;
  }
  if (coinGeckoInFlight) return coinGeckoInFlight;
  coinGeckoInFlight = (async () => {
    const { rawPrices, updatedAt } = await fetchCoinGeckoRawPrices();
    const currencies = resolveDisplayCurrencies();
    const parsed = {};
    for (const asset of ["SOL", "USDC", "PYTH"]) {
      const coinId = COINGECKO_COIN_IDS[asset];
      const price = rawPrices[coinId];
      if (typeof price !== "object" || price === null || typeof price.ghs !== "number") {
        throw new HttpError(
          502,
          "price_unavailable",
          "The live token price is unavailable in Ghana cedis.",
        );
      }
      const value = new Prisma.Decimal(String(price.ghs));
      if (!value.isFinite() || value.lte(0))
        throw new HttpError(502, "price_unavailable", "The live token price was invalid.");
      parsed[asset] = value;
    }
    const entry = {
      expiresAt: Date.now() + COINGECKO_CACHE_TTL_MS,
      prices: parsed,
      rawPrices,
      updatedAt,
    };
    coinGeckoCache = entry;
    return entry;
  })().finally(() => {
    coinGeckoInFlight = null;
  });
  return coinGeckoInFlight;
}
async function getCoinGeckoPricesGhs() {
  const { prices } = await getCoinGeckoPrices();
  return prices;
}
async function getCoinGeckoPriceGhs(asset) {
  const { prices } = await getCoinGeckoPrices();
  return prices[asset];
}
var COINGECKO_CHART_CACHE_TTL_MS = 5 * 6e4;
var marketChartCache = null;
var marketChartInFlight = null;
async function fetchCoinGecko7dSparklineGhs(coinId) {
  const apiKey = process.env.COINGECKO_API_KEY?.trim();
  const apiKeyHeader =
    process.env.COINGECKO_API_KEY_HEADER?.trim().toLowerCase() || DEFAULT_COINGECKO_API_KEY_HEADER;
  const baseUrl = process.env.COINGECKO_API_BASE_URL?.trim() || DEFAULT_COINGECKO_API_BASE_URL;
  if (!apiKey) throw new ConfigurationError(["COINGECKO_API_KEY"]);
  const endpoint = new URL(
    `${baseUrl.replace(/\/+$/, "")}/coins/${encodeURIComponent(coinId)}/market_chart`,
  );
  endpoint.searchParams.set("vs_currency", "usd");
  endpoint.searchParams.set("days", "7");
  const response = await fetch(endpoint, {
    headers: { [apiKeyHeader]: apiKey },
    signal: AbortSignal.timeout(8e3),
  });
  if (!response.ok) return [];
  const body = await response.json().catch(() => null);
  const rawPoints = Array.isArray(body?.prices) ? body.prices : [];
  if (rawPoints.length === 0) return [];
  const step = Math.max(1, Math.floor(rawPoints.length / 24));
  const sampled = [];
  for (let i = 0; i < rawPoints.length; i += step) {
    const val = rawPoints[i]?.[1];
    if (typeof val === "number" && Number.isFinite(val)) sampled.push(val);
  }
  const last = rawPoints[rawPoints.length - 1]?.[1];
  if (typeof last === "number" && Number.isFinite(last) && sampled[sampled.length - 1] !== last) {
    sampled.push(last);
  }
  return sampled;
}
async function getCoinGeckoMarketInsights() {
  const now = Date.now();
  if (marketChartCache && marketChartCache.expiresAt > now) {
    return marketChartCache.insights;
  }
  if (marketChartInFlight) return marketChartInFlight;
  marketChartInFlight = (async () => {
    const [marketData, solSparkline, usdcSparkline] = await Promise.all([
      getCoinGeckoPrices(),
      fetchCoinGecko7dSparklineGhs(COINGECKO_COIN_IDS.SOL).catch(() => []),
      fetchCoinGecko7dSparklineGhs(COINGECKO_COIN_IDS.USDC).catch(() => []),
    ]);
    const buildAsset = (asset, rawSparklineUsd) => {
      const raw = marketData.rawPrices[COINGECKO_COIN_IDS[asset]] || {};
      const priceGhs = Number(marketData.prices[asset].toString());
      const priceUsd = typeof raw.usd === "number" ? raw.usd : 0;
      const ghsPerUsd = priceUsd > 0 ? priceGhs / priceUsd : 0;
      const sparklineGhs =
        ghsPerUsd > 0 ? rawSparklineUsd.map((point) => Number((point * ghsPerUsd).toFixed(4))) : [];
      const change24hPct = typeof raw.ghs_24h_change === "number" ? raw.ghs_24h_change : null;
      const volume24hGhs = typeof raw.ghs_24h_vol === "number" ? raw.ghs_24h_vol : null;
      const routeHealth =
        change24hPct !== null && Math.abs(change24hPct) >= 5 ? "Volatile" : "Liquid";
      return { priceGhs, priceUsd, change24hPct, volume24hGhs, sparklineGhs, routeHealth };
    };
    const insights = {
      source: "CoinGecko",
      updatedAt: marketData.updatedAt,
      assets: {
        SOL: buildAsset("SOL", solSparkline),
        USDC: buildAsset("USDC", usdcSparkline),
      },
    };
    marketChartCache = { expiresAt: Date.now() + COINGECKO_CHART_CACHE_TTL_MS, insights };
    return insights;
  })().finally(() => {
    marketChartInFlight = null;
  });
  return marketChartInFlight;
}
app.get("/api/market-insights", async (_req, res, next) => {
  try {
    res.json(await getCoinGeckoMarketInsights());
  } catch (error) {
    next(error);
  }
});
app.get("/api/health", (_req, res) => {
  res.json({
    databaseConfigured: Boolean(process.env.DATABASE_URL?.trim()),
    solanaConfigured: Boolean(
      process.env.SOLANA_RPC_URL?.trim() &&
      process.env.SOLANA_NETWORK?.trim() &&
      process.env.SOLANA_ESCROW_PROGRAM_ID?.trim(),
    ),
    pythMintConfigured: Boolean(process.env.SOLANA_PYTH_MINT?.trim()),
    missingRequiredEnv: missingRequiredEnvironmentVariables(),
    network: process.env.SOLANA_NETWORK?.trim() || null,
  });
});
app.get("/api/rates", async (_req, res, next) => {
  try {
    const marketData = await getCoinGeckoPrices();
    const currencies = resolveDisplayCurrencies();
    const entries = await Promise.all(
      ["SOL", "USDC", "PYTH"].map(async (asset) => {
        const priceGhs = marketData.prices[asset].toString();
        return [
          asset,
          { ghs: priceGhs, usd: marketData.rawPrices[COINGECKO_COIN_IDS[asset]]?.usd || "0" },
        ];
      }),
    );
    const rates = Object.fromEntries(entries);
    res.json({
      source: "CoinGecko",
      currency: "GHS",
      updatedAt: marketData.updatedAt,
      displayCurrencies: currencies,
      rates,
    });
  } catch (error) {
    next(error);
  }
});
app.get("/api/liquidity/status", async (_req, res, next) => {
  try {
    assertDatabaseConfigured();
    getSolanaRpcUrl();
    const treasuryWallet = getTreasuryAddress();
    const [pricesResult, paystackResult, solResult, obligationsAgg, settledAgg] = await Promise.all(
      [
        getCoinGeckoPricesGhs().then(
          (prices) => ({ ok: true, prices }),
          (error) => ({ ok: false, error }),
        ),
        getPaystackBalances().then(
          (balances) => ({ ok: true, balances }),
          (error) => ({ ok: false, error }),
        ),
        solanaRpcCall("getBalance", [treasuryWallet, { commitment: "confirmed" }]).catch(() => ({
          value: 0,
        })),
        prisma.transfer.aggregate({
          where: { status: { in: ["LOCKED", "CLAIMING", "ESCROW_SETTLED", "PAYOUT_INITIATED"] } },
          _sum: { amountGhs: true },
          _count: { _all: true },
        }),
        prisma.transfer.aggregate({
          where: {
            status: {
              in: ["ESCROW_SETTLED", "PAYOUT_INITIATED", "PAYOUT_FAILED", "COMPLETED", "PAID_OUT"],
            },
          },
          _sum: { amountGhs: true },
          _count: { _all: true },
        }),
      ],
    );
    let treasuryUsdcAtomic = 0n;
    let treasuryUsdcDecimals = 6;
    try {
      const usdcMint = getAssetMint("USDC");
      if (usdcMint) {
        const meta = await getMintMetadata(usdcMint);
        treasuryUsdcDecimals = meta.decimals;
        const tokenAccounts = await solanaRpcCall("getTokenAccountsByOwner", [
          treasuryWallet,
          { programId: meta.tokenProgramId },
          { commitment: "confirmed", encoding: "jsonParsed" },
        ]);
        treasuryUsdcAtomic = tokenAccounts.value.reduce((total, entry) => {
          const info = entry.account.data.parsed?.info;
          if (
            info?.mint === usdcMint &&
            typeof info.tokenAmount?.amount === "string" &&
            /^\d+$/.test(info.tokenAmount.amount)
          ) {
            return total + BigInt(info.tokenAmount.amount);
          }
          return total;
        }, 0n);
      }
    } catch {}
    const treasurySolStr = formatAtomicAmount(BigInt(Math.max(0, solResult.value || 0)), 9);
    const treasuryUsdcStr = formatAtomicAmount(treasuryUsdcAtomic, treasuryUsdcDecimals);
    const treasuryValueGhs = pricesResult.ok
      ? new Prisma.Decimal(treasurySolStr)
          .mul(pricesResult.prices.SOL)
          .add(new Prisma.Decimal(treasuryUsdcStr).mul(pricesResult.prices.USDC))
          .toFixed(2)
      : null;
    const ghsBalanceEntry = paystackResult.ok
      ? paystackResult.balances.find((entry) => entry.currency === "GHS")
      : null;
    const paystackBalanceGhs = ghsBalanceEntry ? (ghsBalanceEntry.balance / 100).toFixed(2) : null;
    const paystackError = paystackResult.ok
      ? null
      : paystackResult.error instanceof Error
        ? paystackResult.error.message
        : "Paystack balance unavailable.";
    const activeObligationsGhs = Number(obligationsAgg._sum.amountGhs || 0);
    const settledInflowGhs = Number(settledAgg._sum.amountGhs || 0);
    const paystackFloatNum = paystackBalanceGhs !== null ? Number(paystackBalanceGhs) : null;
    const rebalanceNeededGhs =
      paystackFloatNum !== null
        ? Math.max(0, activeObligationsGhs - paystackFloatNum).toFixed(2)
        : null;
    const coverageStatus =
      paystackFloatNum === null
        ? "unconfigured"
        : paystackFloatNum >= activeObligationsGhs
          ? "healthy"
          : "rebalance_needed";
    res.json({
      treasuryWallet,
      treasuryBalances: {
        sol: treasurySolStr,
        usdc: treasuryUsdcStr,
      },
      treasuryValueGhs,
      paystackBalanceGhs,
      paystackError,
      activeEscrowObligationsGhs: activeObligationsGhs.toFixed(2),
      activeEscrowCount: obligationsAgg._count._all,
      settledInflowGhs: settledInflowGhs.toFixed(2),
      settledCount: settledAgg._count._all,
      rebalanceNeededGhs,
      coverageStatus,
      updatedAt: /* @__PURE__ */ new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
});
app.get("/api/wallets/:wallet/balances", async (req, res, next) => {
  try {
    const wallet = parseWalletAddress(req.params.wallet);
    getSolanaRpcUrl();
    const assets = ["SOL", "USDC", "PYTH"];
    const pricesPromise = getCoinGeckoPricesGhs().then(
      (prices) => ({ ok: true, prices }),
      (error) => ({ ok: false, error }),
    );
    const pricesResult = await pricesPromise;
    const balances = [];
    const errors = [];
    for (const asset of assets) {
      try {
        let mint;
        let metadata;
        if (asset === "SOL") {
          const solBalance = await solanaRpcCall("getBalance", [
            wallet,
            { commitment: "confirmed" },
          ]);
          if (!Number.isSafeInteger(solBalance.value) || solBalance.value < 0) {
            throw new HttpError(
              502,
              "invalid_balance",
              "Solana returned an invalid wallet balance.",
            );
          }
          const balanceStr = formatAtomicAmount(BigInt(solBalance.value), 9);
          balances.push({
            asset,
            name: "Solana",
            balance: balanceStr,
            priceGhs:
              pricesResult.ok && pricesResult.prices.SOL
                ? pricesResult.prices.SOL.toString()
                : null,
            valueGhs:
              pricesResult.ok && pricesResult.prices.SOL
                ? new Prisma.Decimal(balanceStr).mul(pricesResult.prices.SOL).toString()
                : null,
          });
          continue;
        }
        try {
          mint = getAssetMint(asset);
        } catch (error) {
          if (error instanceof ConfigurationError && asset === "PYTH") {
            continue;
          }
          throw error;
        }
        if (!mint) throw new ConfigurationError([`Mint configuration for ${asset}`]);
        try {
          metadata = await getMintMetadata(mint);
        } catch (error) {
          if (asset === "PYTH") {
            continue;
          }
          balances.push({
            asset,
            name: "USD Coin",
            balance: "0",
            priceGhs:
              pricesResult.ok && pricesResult.prices[asset]
                ? pricesResult.prices[asset].toString()
                : null,
            valueGhs: null,
          });
          errors.push(
            `Mint metadata unavailable for ${asset}: ${error instanceof Error ? error.message : "unknown"}`,
          );
          continue;
        }
        try {
          const result = await solanaRpcCall("getTokenAccountsByOwner", [
            wallet,
            { programId: metadata.tokenProgramId },
            { commitment: "confirmed", encoding: "jsonParsed" },
          ]);
          const amount = result.value.reduce((total, entry) => {
            const info = entry.account.data.parsed?.info;
            if (
              !info ||
              typeof info.mint !== "string" ||
              typeof info.tokenAmount?.amount !== "string"
            ) {
              throw new HttpError(
                502,
                "invalid_token_balance",
                "Solana returned invalid token account data.",
              );
            }
            if (info.mint !== mint) return total;
            if (!/^\d+$/.test(info.tokenAmount.amount)) {
              throw new HttpError(
                502,
                "invalid_token_balance",
                "Solana returned an invalid token balance.",
              );
            }
            return total + BigInt(info.tokenAmount.amount);
          }, 0n);
          const balanceStr = formatAtomicAmount(amount, metadata.decimals);
          const price =
            pricesResult.ok && pricesResult.prices[asset] ? pricesResult.prices[asset] : null;
          balances.push({
            asset,
            name: asset === "USDC" ? "USD Coin" : "Pyth",
            balance: balanceStr,
            priceGhs: price ? price.toString() : null,
            valueGhs: price ? new Prisma.Decimal(balanceStr).mul(price).toString() : null,
          });
        } catch (error) {
          balances.push({
            asset,
            name: asset === "USDC" ? "USD Coin" : "Pyth",
            balance: "0",
            priceGhs:
              pricesResult.ok && pricesResult.prices[asset]
                ? pricesResult.prices[asset].toString()
                : null,
            valueGhs: null,
          });
          errors.push(
            error instanceof HttpError
              ? error.message
              : error instanceof Error
                ? error.message
                : "unknown RPC error",
          );
        }
      } catch (error) {
        errors.push(
          error instanceof HttpError
            ? error.message
            : error instanceof Error
              ? error.message
              : "unknown error",
        );
      }
    }
    const totalValueGhs = balances.every((token) => token.valueGhs !== null)
      ? balances
          .reduce((total, token) => total.add(token.valueGhs), new Prisma.Decimal(0))
          .toString()
      : balances.filter((token) => token.valueGhs !== null).length > 0
        ? balances
            .filter((token) => token.valueGhs !== null)
            .reduce((total, token) => total.add(token.valueGhs), new Prisma.Decimal(0))
            .toString()
        : null;
    const pricedAssets = balances.filter((token) => token.valueGhs !== null).length;
    const unpricedAssets = balances
      .filter((token) => token.valueGhs === null)
      .map((token) => token.asset);
    res.json({
      address: wallet,
      tokens: balances,
      totalValueGhs,
      pricedAssets,
      unpricedAssets,
      pricingError: errors.length > 0 ? errors.join("; ") : null,
    });
  } catch (error) {
    next(error);
  }
});
app.get("/api/wallets/:wallet/transfers", async (req, res, next) => {
  try {
    assertDatabaseConfigured();
    const senderWallet = parseWalletAddress(req.params.wallet);
    const transfers = await prisma.transfer.findMany({
      where: { senderWallet },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: {
        id: true,
        asset: true,
        amountGhs: true,
        amountToken: true,
        status: true,
        expiresAt: true,
        createdAt: true,
        transactionSignature: true,
        escrowAddress: true,
        pinVerification: { select: { id: true } },
        statusEvents: {
          orderBy: { createdAt: "desc" },
          take: 8,
          select: { toStatus: true, createdAt: true },
        },
      },
    });
    res.json({
      transfers: transfers.map((transfer) => ({
        id: transfer.id,
        asset: transfer.asset,
        amountGhs: transfer.amountGhs.toString(),
        amountToken: transfer.amountToken.toString(),
        status: transfer.status,
        expiresAt: transfer.expiresAt.toISOString(),
        createdAt: transfer.createdAt.toISOString(),
        transactionSignature: transfer.transactionSignature,
        escrowAddress: transfer.escrowAddress,
        pinProtected: Boolean(transfer.pinVerification),
        statusEvents: transfer.statusEvents.map((event) => ({
          toStatus: event.toStatus,
          createdAt: event.createdAt.toISOString(),
        })),
      })),
    });
  } catch (error) {
    next(error);
  }
});
app.post("/api/wallets/:wallet/feedback/challenge", async (req, res, next) => {
  try {
    assertDatabaseConfigured();
    const walletAddress = parseWalletAddress(req.params.wallet);
    const nonce = randomBytes2(32).toString("base64url");
    await prisma.walletAuthChallenge.create({
      data: {
        walletAddress,
        nonceHash: hashClaimToken(nonce),
        expiresAt: new Date(Date.now() + 5 * 6e4),
      },
    });
    res.set("Cache-Control", "no-store").json({
      nonce,
      message: createWalletFeedbackMessage(walletAddress, nonce),
    });
  } catch (error) {
    next(error);
  }
});
app.post("/api/wallets/:wallet/feedback/access", async (req, res, next) => {
  try {
    assertDatabaseConfigured();
    const walletAddress = parseWalletAddress(req.params.wallet);
    const input = z2
      .object({
        nonce: z2.string().regex(/^[A-Za-z0-9_-]{43}$/),
        signature: z2.string().regex(/^[A-Za-z0-9+/]{86}==$/),
      })
      .safeParse(req.body);
    if (!input.success)
      throw new HttpError(400, "invalid_signature", "A valid wallet signature is required.");
    const nonceHash = hashClaimToken(input.data.nonce);
    const challenge = await prisma.walletAuthChallenge.findFirst({
      where: {
        walletAddress,
        nonceHash,
        consumedAt: null,
        expiresAt: { gt: /* @__PURE__ */ new Date() },
      },
    });
    const message = createWalletFeedbackMessage(walletAddress, input.data.nonce);
    if (!challenge || !verifyWalletMessageSignature(walletAddress, message, input.data.signature)) {
      throw new HttpError(
        401,
        "invalid_signature",
        "Wallet signature verification failed. Request a new challenge and try again.",
      );
    }
    const consumed = await prisma.walletAuthChallenge.updateMany({
      where: { id: challenge.id, consumedAt: null, expiresAt: { gt: /* @__PURE__ */ new Date() } },
      data: { consumedAt: /* @__PURE__ */ new Date() },
    });
    if (consumed.count !== 1)
      throw new HttpError(401, "invalid_signature", "This wallet challenge has already been used.");
    const token = randomBytes2(32).toString("base64url");
    const expiresAt = new Date(Date.now() + WALLET_FEEDBACK_SESSION_MILLISECONDS);
    await prisma.walletAccessSession.create({
      data: { walletAddress, tokenHash: hashClaimToken(token), expiresAt },
    });
    const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
    const cookiePath = `/api/wallets/${encodeURIComponent(walletAddress)}/feedback`;
    res.append(
      "Set-Cookie",
      `${walletFeedbackCookieName(walletAddress)}=${token}; HttpOnly; SameSite=Strict; Path=${cookiePath}; Max-Age=${WALLET_FEEDBACK_SESSION_MILLISECONDS / 1e3}${secure}`,
    );
    res
      .set("Cache-Control", "no-store")
      .json({ authorized: true, expiresAt: expiresAt.toISOString() });
  } catch (error) {
    next(error);
  }
});
app.get("/api/wallets/:wallet/feedback", async (req, res, next) => {
  try {
    assertDatabaseConfigured();
    const walletAddress = parseWalletAddress(req.params.wallet);
    const cookieName = walletFeedbackCookieName(walletAddress);
    const cookie = req.headers.cookie
      ?.split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${cookieName}=`));
    const token = cookie ? cookie.slice(cookieName.length + 1) : "";
    const session = token
      ? await prisma.walletAccessSession.findFirst({
          where: {
            walletAddress,
            tokenHash: hashClaimToken(token),
            expiresAt: { gt: /* @__PURE__ */ new Date() },
          },
        })
      : null;
    if (!session)
      throw new HttpError(
        401,
        "wallet_signature_required",
        "Sign a message to view private gift feedback.",
      );
    const transfers = await prisma.transfer.findMany({
      where: { senderWallet: walletAddress, feedback: { isNot: null } },
      orderBy: { updatedAt: "desc" },
      take: 50,
      select: {
        id: true,
        feedback: { select: { message: true, reaction: true, rating: true, updatedAt: true } },
      },
    });
    res.set("Cache-Control", "no-store").json({
      feedback: transfers.flatMap((transfer) =>
        transfer.feedback
          ? [
              {
                transferId: transfer.id,
                message: transfer.feedback.message,
                reaction: transfer.feedback.reaction,
                rating: transfer.feedback.rating,
                updatedAt: transfer.feedback.updatedAt.toISOString(),
              },
            ]
          : [],
      ),
    });
  } catch (error) {
    next(error);
  }
});
app.post("/api/quotes", async (req, res, next) => {
  try {
    const input = quoteInput.safeParse(req.body);
    if (!input.success)
      throw new HttpError(400, "invalid_quote", "Enter a valid wallet, token, and GHS amount.");
    assertDatabaseConfigured();
    const asset = asTransferAsset(input.data.asset);
    const senderWallet = parseWalletAddress(input.data.senderWallet);
    getSolanaRpcUrl();
    const mint = getAssetMint(asset);
    const decimals = mint ? (await getMintMetadata(mint)).decimals : 9;
    const priceGhs = await getCoinGeckoPriceGhs(asset);
    const amountGhs = new Prisma.Decimal(String(input.data.amountGhs));
    const amountToken = amountGhs
      .div(priceGhs)
      .toDecimalPlaces(decimals, Prisma.Decimal.ROUND_DOWN);
    const amountAtomic = BigInt(amountToken.mul(new Prisma.Decimal(10).pow(decimals)).toFixed(0));
    if (amountAtomic <= 0n)
      throw new HttpError(400, "amount_too_small", "The amount is too small for this token.");
    const expiresAt = new Date(Date.now() + 12e4);
    const quote = await prisma.quote.create({
      data: {
        senderWallet,
        asset,
        amountGhs,
        tokenPriceGhs: priceGhs,
        amountToken,
        amountAtomic,
        expiresAt,
      },
    });
    res.json({
      id: quote.id,
      asset,
      amountGhs: quote.amountGhs.toString(),
      tokenPriceGhs: quote.tokenPriceGhs.toString(),
      amountToken: quote.amountToken.toString(),
      amountAtomic: quote.amountAtomic.toString(),
      tokenDecimals: decimals,
      expiresAt: quote.expiresAt.toISOString(),
    });
  } catch (error) {
    next(error);
  }
});
app.post("/api/transfers/prepare", async (req, res, next) => {
  try {
    const input = prepareInput.safeParse(req.body);
    if (!input.success)
      throw new HttpError(
        400,
        "invalid_transfer",
        "Check the gift details and PIN, then try again.",
      );
    assertDatabaseConfigured();
    const senderWallet = parseWalletAddress(input.data.senderWallet);
    const now = /* @__PURE__ */ new Date();
    const quote = await prisma.quote.findFirst({
      where: {
        id: input.data.quoteId,
        senderWallet,
        consumedAt: null,
        expiresAt: { gt: now },
      },
    });
    if (!quote)
      throw new HttpError(
        409,
        "quote_expired",
        "Your quote has expired. Get a fresh quote before signing.",
      );
    const expiry = expiryDate(input.data.expiry);
    const claimToken = createClaimToken();
    const claimTokenHash = hashClaimToken(claimToken);
    const pinSecret = input.data.pinProtected ? requirePinSecret() : "";
    const pinRecord = input.data.pinProtected ? await hashPin(input.data.pinCode, pinSecret) : null;
    const chainGiftId = randomBytes2(32).toString("hex");
    const giftIdBytes = Buffer.from(chainGiftId, "hex");
    const instructionBundle = await buildLockInstruction({
      sender: address2(senderWallet),
      asset: quote.asset,
      amountAtomic: quote.amountAtomic,
      expiresAt: expiry,
      giftId: giftIdBytes,
    });
    const transferId = randomUUID();
    await prisma.$transaction(async (transaction) => {
      const consumed = await transaction.quote.updateMany({
        where: {
          id: quote.id,
          senderWallet,
          consumedAt: null,
          expiresAt: { gt: now },
        },
        data: { consumedAt: now },
      });
      if (consumed.count !== 1)
        throw new HttpError(
          409,
          "quote_expired",
          "Your quote has expired. Get a fresh quote before signing.",
        );
      await transaction.transfer.create({
        data: {
          id: transferId,
          senderWallet,
          senderName: input.data.senderName,
          recipientName: input.data.recipientName,
          message: input.data.message || null,
          asset: quote.asset,
          amountGhs: quote.amountGhs,
          amountToken: quote.amountToken,
          amountAtomic: quote.amountAtomic,
          mintAddress: instructionBundle.mintAddress,
          escrowAddress: instructionBundle.escrowAddress,
          chainGiftId,
          expiresAt: expiry,
          claimToken: {
            create: {
              tokenHash: claimTokenHash,
              expiresAt: expiry,
            },
          },
          ...(pinRecord
            ? {
                pinVerification: {
                  create: {
                    pinHash: pinRecord.hash,
                    salt: pinRecord.salt,
                  },
                },
              }
            : {}),
          statusEvents: {
            create: {
              toStatus: "PREPARING",
              reason: "Sender requested a wallet-signed escrow lock.",
            },
          },
        },
      });
    });
    res.status(201).json({
      transferId,
      claimToken,
      ...(input.data.pinProtected ? { pinCode: input.data.pinCode } : {}),
      escrowAddress: instructionBundle.escrowAddress,
      expiresAt: expiry.toISOString(),
      instruction: {
        programAddress: instructionBundle.programAddress,
        accounts: instructionBundle.accounts,
        data: instructionBundle.data,
      },
    });
  } catch (error) {
    next(error);
  }
});
var confirmInput = z2.object({
  transactionSignature: z2
    .string()
    .min(80)
    .max(90)
    .regex(/^[1-9A-HJ-NP-Za-km-z]+$/),
});
app.post("/api/transfers/:transferId/confirm", async (req, res, next) => {
  try {
    assertDatabaseConfigured();
    const input = confirmInput.safeParse(req.body);
    if (!input.success)
      throw new HttpError(400, "invalid_signature", "The Solana transaction signature is invalid.");
    const transfer = await prisma.transfer.findUnique({ where: { id: req.params.transferId } });
    if (!transfer) throw new HttpError(404, "transfer_not_found", "Gift transfer not found.");
    if (
      transfer.status === "LOCKED" &&
      transfer.transactionSignature === input.data.transactionSignature
    ) {
      res.json({
        transferId: transfer.id,
        status: "LOCKED",
        transactionSignature: transfer.transactionSignature,
        escrowAddress: transfer.escrowAddress,
        alreadyConfirmed: true,
      });
      return;
    }
    if (transfer.status === "LOCKED") {
      throw new HttpError(
        409,
        "transfer_conflicting_signature",
        "This transfer is already confirmed with a different transaction signature.",
      );
    }
    if (transfer.status !== "PREPARING" || !transfer.escrowAddress) {
      throw new HttpError(
        409,
        "transfer_not_preparing",
        `Transfer is in '${transfer.status}' state and cannot be confirmed.`,
      );
    }
    let signatureStatus = null;
    for (let attempt = 0; attempt < 12; attempt++) {
      const signatureResult = await solanaRpcCall("getSignatureStatuses", [
        [input.data.transactionSignature],
        { searchTransactionHistory: true },
      ]);
      signatureStatus = signatureResult.value?.[0] ?? null;
      if (
        signatureStatus?.err ||
        ["confirmed", "finalized"].includes(signatureStatus?.confirmationStatus || "")
      ) {
        break;
      }
      if (attempt < 11) await new Promise((resolve) => setTimeout(resolve, 700));
    }
    if (
      !signatureStatus ||
      signatureStatus.err ||
      !["confirmed", "finalized"].includes(signatureStatus.confirmationStatus || "")
    ) {
      throw new HttpError(
        409,
        "transaction_unconfirmed",
        "The escrow transaction is not yet confirmed on Devnet. Please wait and try again.",
      );
    }
    const rpcUrl = getSolanaRpcUrl();
    const txResponse = await fetch(rpcUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 2,
        method: "getTransaction",
        params: [
          input.data.transactionSignature,
          {
            commitment: "confirmed",
            encoding: "json",
            maxSupportedTransactionVersion: 1,
          },
        ],
      }),
    });
    if (!txResponse.ok)
      throw new HttpError(
        502,
        "transaction_lookup_failed",
        "Could not verify the transaction on Solana.",
      );
    const transactionResult = await txResponse.json();
    if (transactionResult.error) {
      throw new HttpError(
        502,
        "transaction_lookup_failed",
        transactionResult.error.message || "Could not verify the transaction on Solana.",
      );
    }
    const transaction = transactionResult.result;
    if (!transaction || transaction.meta?.err) {
      throw new HttpError(
        409,
        "transaction_failed",
        "The escrow transaction failed on Solana (reverted on-chain). The funds remain in your wallet.",
      );
    }
    const keys = transaction.transaction?.message?.accountKeys || [];
    const keyAddresses = keys.map((key) => (typeof key === "string" ? key : key.pubkey || ""));
    const programId = getProgramId();
    if (
      !keyAddresses.includes(programId) ||
      !keyAddresses.includes(transfer.senderWallet) ||
      !keyAddresses.includes(transfer.escrowAddress)
    ) {
      throw new HttpError(
        409,
        "transaction_mismatch",
        "The transaction does not match this escrow.",
      );
    }
    const accountResult = await solanaRpcCall("getAccountInfo", [
      transfer.escrowAddress,
      { commitment: "confirmed", encoding: "base64" },
    ]);
    if (!accountResult.value)
      throw new HttpError(
        409,
        "escrow_missing",
        "The escrow account was not created by this transaction.",
      );
    const valid = validateLockedEscrow({
      accountData: Buffer.from(accountResult.value.data[0], "base64"),
      owner: accountResult.value.owner,
      expectedOwner: programId,
      expectedSender: address2(transfer.senderWallet),
      expectedGiftId: Buffer.from(transfer.chainGiftId, "hex"),
      expectedAmount: transfer.amountAtomic,
      expectedMint: transfer.mintAddress ? address2(transfer.mintAddress) : null,
    });
    if (!valid)
      throw new HttpError(409, "escrow_mismatch", "The on-chain escrow does not match this gift.");
    const updated = await prisma.transfer.updateMany({
      where: { id: transfer.id, status: "PREPARING" },
      data: {
        status: "LOCKED",
        transactionSignature: input.data.transactionSignature,
      },
    });
    if (updated.count !== 1) {
      const current = await prisma.transfer.findUnique({ where: { id: transfer.id } });
      if (
        current?.status === "LOCKED" &&
        current.transactionSignature === input.data.transactionSignature
      ) {
        res.json({
          transferId: current.id,
          status: "LOCKED",
          transactionSignature: current.transactionSignature,
          escrowAddress: current.escrowAddress,
          alreadyConfirmed: true,
        });
        return;
      }
      if (
        current?.status === "LOCKED" &&
        current.transactionSignature !== input.data.transactionSignature
      ) {
        throw new HttpError(
          409,
          "transfer_conflicting_signature",
          "This transfer is already confirmed with a different transaction signature.",
        );
      }
      throw new HttpError(
        409,
        "transfer_state_changed",
        "Transfer state changed during confirmation. Please refresh and try again.",
      );
    }
    await prisma.transferStatusEvent.create({
      data: {
        transferId: transfer.id,
        fromStatus: "PREPARING",
        toStatus: "LOCKED",
        reason: "The on-chain escrow was verified on Devnet.",
      },
    });
    res.json({
      transferId: transfer.id,
      status: "LOCKED",
      transactionSignature: input.data.transactionSignature,
      escrowAddress: transfer.escrowAddress,
      alreadyConfirmed: false,
    });
  } catch (error) {
    next(error);
  }
});
var reclaimPrepareInput = z2.object({
  senderWallet: z2.string().min(32).max(44),
});
app.post("/api/transfers/:transferId/reclaim/prepare", async (req, res, next) => {
  try {
    assertDatabaseConfigured();
    const input = reclaimPrepareInput.safeParse(req.body);
    if (!input.success) {
      throw new HttpError(400, "invalid_wallet", "The connected wallet address is invalid.");
    }
    const senderWallet = parseWalletAddress(input.data.senderWallet);
    const transfer = await prisma.transfer.findUnique({ where: { id: req.params.transferId } });
    if (!transfer) throw new HttpError(404, "transfer_not_found", "Gift transfer not found.");
    if (transfer.senderWallet !== senderWallet) {
      throw new HttpError(
        403,
        "unauthorized",
        "Only the original sender wallet can reclaim this gift.",
      );
    }
    if (transfer.status === "REFUNDED") {
      throw new HttpError(409, "already_refunded", "This gift has already been reclaimed.");
    }
    if (transfer.status !== "LOCKED") {
      throw new HttpError(409, "cannot_reclaim", "Only unclaimed locked gifts can be reclaimed.");
    }
    if (transfer.expiresAt.getTime() > Date.now()) {
      throw new HttpError(
        409,
        "not_expired",
        "This gift cannot be reclaimed until its expiry time has passed.",
      );
    }
    const giftIdBytes = Buffer.from(transfer.chainGiftId, "hex");
    const instruction = await buildRefundInstruction({
      sender: address2(senderWallet),
      asset: transfer.asset,
      giftId: giftIdBytes,
    });
    res.json({
      transferId: transfer.id,
      escrowAddress: instruction.escrowAddress,
      instruction: {
        programAddress: instruction.programAddress,
        accounts: instruction.accounts,
        data: instruction.data,
      },
    });
  } catch (error) {
    next(error);
  }
});
app.post("/api/transfers/:transferId/reclaim/confirm", async (req, res, next) => {
  try {
    assertDatabaseConfigured();
    const input = confirmInput.safeParse(req.body);
    if (!input.success) {
      throw new HttpError(400, "invalid_signature", "The Solana transaction signature is invalid.");
    }
    const transfer = await prisma.transfer.findUnique({ where: { id: req.params.transferId } });
    if (!transfer) throw new HttpError(404, "transfer_not_found", "Gift transfer not found.");
    if (transfer.status === "REFUNDED") {
      res.json({
        transferId: transfer.id,
        status: "REFUNDED",
        transactionSignature: input.data.transactionSignature,
      });
      return;
    }
    if (transfer.status !== "LOCKED" || !transfer.escrowAddress) {
      throw new HttpError(
        409,
        "cannot_reclaim",
        "This transfer is not eligible for reclaim confirmation.",
      );
    }
    let signatureStatus = null;
    for (let attempt = 0; attempt < 6; attempt++) {
      const signatureResult = await solanaRpcCall("getSignatureStatuses", [
        [input.data.transactionSignature],
        { searchTransactionHistory: true },
      ]);
      signatureStatus = signatureResult.value?.[0] ?? null;
      if (
        signatureStatus?.err ||
        ["confirmed", "finalized"].includes(signatureStatus?.confirmationStatus || "")
      ) {
        break;
      }
      if (attempt < 5) await new Promise((resolve) => setTimeout(resolve, 700));
    }
    if (
      !signatureStatus ||
      signatureStatus.err ||
      !["confirmed", "finalized"].includes(signatureStatus.confirmationStatus || "")
    ) {
      throw new HttpError(
        409,
        "transaction_unconfirmed",
        "The reclaim transaction is not confirmed on Devnet yet.",
      );
    }
    const rpcUrl = getSolanaRpcUrl();
    const txResponse = await fetch(rpcUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 2,
        method: "getTransaction",
        params: [
          input.data.transactionSignature,
          { commitment: "confirmed", encoding: "json", maxSupportedTransactionVersion: 1 },
        ],
      }),
    });
    if (!txResponse.ok) {
      throw new HttpError(
        502,
        "transaction_lookup_failed",
        "Could not verify the reclaim transaction on Solana.",
      );
    }
    const txPayload = await txResponse.json();
    if (txPayload.error) {
      throw new HttpError(
        502,
        "transaction_lookup_failed",
        txPayload.error.message || "Could not verify the reclaim transaction on Solana.",
      );
    }
    const transaction = txPayload.result;
    if (!transaction || transaction.meta?.err) {
      throw new HttpError(409, "transaction_failed", "The reclaim transaction failed on Solana.");
    }
    const keys = transaction.transaction?.message?.accountKeys || [];
    const keyAddresses = keys.map((key) => (typeof key === "string" ? key : key.pubkey || ""));
    const programId = getProgramId();
    if (
      !keyAddresses.includes(programId) ||
      !keyAddresses.includes(transfer.senderWallet) ||
      !keyAddresses.includes(transfer.escrowAddress)
    ) {
      throw new HttpError(
        409,
        "transaction_mismatch",
        "The transaction does not match this gift escrow.",
      );
    }
    const escrowAccount = await solanaRpcCall("getAccountInfo", [
      transfer.escrowAddress,
      { commitment: "confirmed", encoding: "base64" },
    ]);
    if (escrowAccount.value !== null) {
      throw new HttpError(409, "escrow_still_open", "The escrow account is still open on Devnet.");
    }
    const updated = await prisma.transfer.updateMany({
      where: { id: transfer.id, status: "LOCKED" },
      data: { status: "REFUNDED" },
    });
    if (updated.count === 1) {
      await prisma.transferStatusEvent.create({
        data: {
          transferId: transfer.id,
          fromStatus: "LOCKED",
          toStatus: "REFUNDED",
          reason: `Sender reclaimed expired escrow on Devnet (${input.data.transactionSignature}).`,
        },
      });
    }
    res.json({
      transferId: transfer.id,
      status: "REFUNDED",
      transactionSignature: input.data.transactionSignature,
    });
  } catch (error) {
    next(error);
  }
});
function claimError(res, status, code, message) {
  res.status(status).json({ error: { code, message } });
}
function claimSessionCookieName(slug) {
  return `gifto_claim_${hashClaimToken(slug).slice(0, 12)}`;
}
function walletFeedbackCookieName(walletAddress) {
  return `gifto_feedback_${hashClaimToken(walletAddress).slice(0, 12)}`;
}
function readClaimSession(req, slug) {
  const name = claimSessionCookieName(slug);
  const entry = req.headers.cookie
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));
  return entry ? entry.slice(name.length + 1) : null;
}
function setClaimSessionCookie(res, slug, token) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  res.append(
    "Set-Cookie",
    `${claimSessionCookieName(slug)}=${token}; HttpOnly; SameSite=Strict; Path=/api/claims/${encodeURIComponent(slug)}; Max-Age=${CLAIM_SESSION_MILLISECONDS / 1e3}${secure}`,
  );
}
async function requirePinClaimSession(req, slug, transferId, hasPin) {
  if (!hasPin) return;
  const token = readClaimSession(req, slug);
  if (!token) throw new HttpError(401, "pin_required", "Verify the gift PIN before continuing.");
  const session = await prisma.claimSession.findFirst({
    where: {
      transferId,
      tokenHash: hashClaimToken(token),
      expiresAt: { gt: /* @__PURE__ */ new Date() },
    },
  });
  if (!session)
    throw new HttpError(401, "pin_required", "Verify the gift PIN again before continuing.");
}
async function findClaim(slug) {
  return prisma.claimToken.findUnique({
    where: { tokenHash: hashClaimToken(slug) },
    include: { transfer: { include: { pinVerification: true } } },
  });
}
function getPayoutState(payout) {
  if (payout.status === "COMPLETED") {
    return {
      state: "paid",
      transactionReference: payout.providerReference || void 0,
      paidAt: payout.updatedAt.toISOString(),
    };
  }
  if (payout.status === "FAILED") return { state: "failed" };
  return { state: "sending", transactionReference: payout.providerReference || void 0 };
}
app.get("/api/claims/:slug", async (req, res, next) => {
  try {
    assertDatabaseConfigured();
    const claim = await findClaim(req.params.slug);
    if (!claim) return claimError(res, 404, "invalid", "Gift not found.");
    const transfer = claim.transfer;
    const visibleStatuses = [
      "LOCKED",
      "CLAIMING",
      "ESCROW_SETTLED",
      "PAYOUT_INITIATED",
      "PAYOUT_FAILED",
      "COMPLETED",
      "CLAIMED",
      "PAYOUT_PENDING",
      "PAID_OUT",
    ];
    if (!visibleStatuses.includes(transfer.status)) {
      return claimError(res, 404, "invalid", "Gift not found.");
    }
    const expired = transfer.status === "LOCKED" && transfer.expiresAt.getTime() <= Date.now();
    const claimed = [
      "PAYOUT_INITIATED",
      "COMPLETED",
      "CLAIMED",
      "PAYOUT_PENDING",
      "PAID_OUT",
    ].includes(transfer.status);
    const address3 = transfer.senderWallet;
    res.json({
      id: transfer.id,
      senderName: transfer.senderName || `${address3.slice(0, 4)}\u2026${address3.slice(-4)}`,
      recipientName: transfer.recipientName,
      message: transfer.message || "",
      grossAmountGHS: Number(transfer.amountGhs),
      status: expired ? "expired" : claimed ? "claimed" : "available",
      hasPin: Boolean(transfer.pinVerification),
      expiresAt: transfer.expiresAt.toISOString(),
      createdAt: transfer.createdAt.toISOString(),
      claimedAt: claimed ? transfer.updatedAt.toISOString() : void 0,
      reference: transfer.id,
    });
  } catch (error) {
    next(error);
  }
});
app.get("/api/claims/:slug/quote", async (req, res, next) => {
  try {
    assertDatabaseConfigured();
    const claim = await findClaim(req.params.slug);
    if (!claim) return claimError(res, 404, "invalid", "Gift not found.");
    const { transfer } = claim;
    if (!["LOCKED", "CLAIMING", "ESCROW_SETTLED", "PAYOUT_FAILED"].includes(transfer.status)) {
      return claimError(
        res,
        409,
        "claimed",
        "This gift is already being paid or has been collected.",
      );
    }
    if (transfer.status === "LOCKED" && transfer.expiresAt.getTime() <= Date.now()) {
      return claimError(res, 410, "expired", "This gift has expired.");
    }
    const breakdown = calcFee(Number(transfer.amountGhs));
    res.json({
      ...breakdown,
      deliveryCost: 0,
      feesDeductedFromGift: true,
      expiresAt: Date.now() + 12e4,
    });
  } catch (error) {
    next(error);
  }
});
app.post("/api/claims/:slug/verify-pin", async (req, res, next) => {
  try {
    assertDatabaseConfigured();
    const input = z2.object({ pin: z2.string().regex(/^\d{4}$/) }).safeParse(req.body);
    if (!input.success) return claimError(res, 400, "pin", "Enter the four-digit gift PIN.");
    const claim = await findClaim(req.params.slug);
    if (
      !claim ||
      !["LOCKED", "CLAIMING", "ESCROW_SETTLED", "PAYOUT_FAILED"].includes(claim.transfer.status) ||
      (claim.transfer.status === "LOCKED" && claim.transfer.expiresAt.getTime() <= Date.now())
    ) {
      return claimError(res, 404, "invalid", "Gift not found or no longer available.");
    }
    const pinRecord = claim.transfer.pinVerification;
    if (!pinRecord) return claimError(res, 400, "pin", "This gift does not require a PIN.");
    if (pinRecord.lockedUntil && pinRecord.lockedUntil.getTime() > Date.now()) {
      return claimError(res, 429, "pin", "Too many incorrect attempts. Try again later.");
    }
    const attempt = await prisma.pinVerification.updateMany({
      where: {
        id: pinRecord.id,
        failedAttempts: { lt: MAX_PIN_ATTEMPTS },
        OR: [{ lockedUntil: null }, { lockedUntil: { lte: /* @__PURE__ */ new Date() } }],
      },
      data: { failedAttempts: { increment: 1 } },
    });
    if (attempt.count !== 1)
      return claimError(res, 429, "pin", "Too many incorrect attempts. Try again later.");
    const updatedPin = await prisma.pinVerification.findUniqueOrThrow({
      where: { id: pinRecord.id },
    });
    const valid = await verifyPin(
      input.data.pin,
      updatedPin.salt,
      updatedPin.pinHash,
      requirePinSecret(),
    );
    if (!valid) {
      if (updatedPin.failedAttempts >= MAX_PIN_ATTEMPTS) {
        await prisma.pinVerification.update({
          where: { id: pinRecord.id },
          data: { lockedUntil: new Date(Date.now() + PIN_LOCK_MINUTES * 6e4) },
        });
      }
      return claimError(res, 401, "pin", "That PIN is incorrect.");
    }
    await prisma.pinVerification.update({
      where: { id: pinRecord.id },
      data: { failedAttempts: 0, lockedUntil: null },
    });
    const sessionToken = randomBytes2(32).toString("base64url");
    await prisma.claimSession.create({
      data: {
        transferId: claim.transfer.id,
        tokenHash: hashClaimToken(sessionToken),
        expiresAt: new Date(Date.now() + CLAIM_SESSION_MILLISECONDS),
      },
    });
    setClaimSessionCookie(res, req.params.slug, sessionToken);
    res.json({ verified: true });
  } catch (error) {
    next(error);
  }
});
function statusTime(transfer) {
  const timestamp =
    transfer.transferred_at ||
    transfer.transferredAt ||
    transfer.updatedAt ||
    transfer.updated_at ||
    transfer.createdAt ||
    transfer.created_at;
  const parsed = timestamp ? new Date(timestamp) : /* @__PURE__ */ new Date();
  return Number.isNaN(parsed.getTime()) ? /* @__PURE__ */ new Date() : parsed;
}
async function getSignatureStatus(signature) {
  const result = await solanaRpcCall("getSignatureStatuses", [
    [signature],
    { searchTransactionHistory: true },
  ]);
  return result.value?.[0] || null;
}
async function markEscrowSettled(transferId, signature) {
  await prisma.$transaction(async (transaction) => {
    const current = await transaction.transfer.findUnique({ where: { id: transferId } });
    if (
      !current ||
      current.status === "ESCROW_SETTLED" ||
      current.status === "PAYOUT_INITIATED" ||
      current.status === "COMPLETED"
    )
      return;
    if (current.status !== "CLAIMING" || current.settlementSignature !== signature) {
      throw new HttpError(
        409,
        "claim_state_changed",
        "The gift claim changed while escrow settlement was processing.",
      );
    }
    await transaction.transfer.update({
      where: { id: transferId },
      data: {
        status: "ESCROW_SETTLED",
        settledAt: /* @__PURE__ */ new Date(),
        settlementTransaction: null,
        settlementLastValidBlockHeight: null,
      },
    });
    await transaction.transferStatusEvent.create({
      data: {
        transferId,
        fromStatus: "CLAIMING",
        toStatus: "ESCROW_SETTLED",
        reason: "Solana escrow release to the configured treasury was confirmed.",
      },
    });
  });
}
async function settleEscrow(transferId) {
  let transfer = await prisma.transfer.findUnique({ where: { id: transferId } });
  if (!transfer) throw new HttpError(404, "gift_not_found", "Gift not found.");
  if (
    ["ESCROW_SETTLED", "PAYOUT_INITIATED", "COMPLETED", "PAYOUT_FAILED"].includes(transfer.status)
  )
    return;
  if (transfer.status !== "CLAIMING" || !transfer.escrowAddress) {
    throw new HttpError(409, "claim_state_changed", "This gift is not ready for settlement.");
  }
  let needsNewTransaction = !transfer.settlementSignature || !transfer.settlementTransaction;
  if (transfer.settlementSignature && transfer.settlementTransaction) {
    const previousStatus = await getSignatureStatus(transfer.settlementSignature);
    if (
      previousStatus &&
      !previousStatus.err &&
      ["confirmed", "finalized"].includes(previousStatus.confirmationStatus || "")
    ) {
      await markEscrowSettled(transferId, transfer.settlementSignature);
      return;
    }
    if (previousStatus?.err) {
      needsNewTransaction = true;
    } else if (!previousStatus && transfer.settlementLastValidBlockHeight !== null) {
      const currentBlockHeight = await solanaRpcCall("getBlockHeight", [
        { commitment: "confirmed" },
      ]);
      needsNewTransaction = BigInt(currentBlockHeight) > transfer.settlementLastValidBlockHeight;
    } else if (!previousStatus) {
      needsNewTransaction = true;
    }
  }
  if (needsNewTransaction) {
    const prepared = await prepareEscrowRelease({
      sender: address2(transfer.senderWallet),
      escrowAddress: address2(transfer.escrowAddress),
      giftId: Buffer.from(transfer.chainGiftId, "hex"),
      amountAtomic: transfer.amountAtomic,
      mintAddress: transfer.mintAddress ? address2(transfer.mintAddress) : null,
    });
    const saved = await prisma.transfer.updateMany({
      where: {
        id: transferId,
        status: "CLAIMING",
        settlementSignature: transfer.settlementSignature,
      },
      data: {
        settlementSignature: prepared.signature,
        settlementTransaction: prepared.transactionBase64,
        settlementLastValidBlockHeight: BigInt(prepared.lastValidBlockHeight),
      },
    });
    transfer = await prisma.transfer.findUniqueOrThrow({ where: { id: transferId } });
    if (saved.count !== 1 && (!transfer.settlementSignature || !transfer.settlementTransaction)) {
      throw new HttpError(
        409,
        "settlement_conflict",
        "Another claim attempt is already settling this gift.",
      );
    }
  }
  if (!transfer.settlementSignature || !transfer.settlementTransaction) {
    throw new HttpError(
      409,
      "settlement_unavailable",
      "The escrow settlement transaction is not available yet.",
    );
  }
  await submitEscrowRelease(transfer.settlementTransaction, transfer.settlementSignature);
  const confirmedStatus = await getSignatureStatus(transfer.settlementSignature);
  if (
    !confirmedStatus ||
    confirmedStatus.err ||
    !["confirmed", "finalized"].includes(confirmedStatus.confirmationStatus || "")
  ) {
    throw new HttpError(
      502,
      "settlement_pending",
      "The escrow release has not been confirmed yet. Check again shortly.",
    );
  }
  await markEscrowSettled(transferId, transfer.settlementSignature);
}
function mapPaystackStatus(status) {
  const normalized = status.toLowerCase();
  if (normalized === "success" || normalized === "completed") return "COMPLETED";
  if (normalized === "failed" || normalized === "reversed") return "FAILED";
  if (normalized === "pending") return "PENDING";
  return "PROCESSING";
}
async function applyPaystackTransferStatus(input) {
  await prisma.$transaction(async (transaction) => {
    if (input.eventId && input.reference) {
      await transaction.providerWebhookEvent.create({
        data: {
          provider: "paystack",
          eventId: input.eventId,
          reference: input.reference,
          eventTime: input.eventTime,
        },
      });
    }
    const payout = await transaction.payout.findUnique({ where: { id: input.payoutId } });
    if (!payout) return;
    if (payout.providerEventAt && payout.providerEventAt.getTime() >= input.eventTime.getTime())
      return;
    const payoutStatus = mapPaystackStatus(input.status);
    await transaction.payout.update({
      where: { id: payout.id },
      data: {
        status: payoutStatus,
        providerEventAt: input.eventTime,
        submissionLeaseUntil: null,
        failureCode: payoutStatus === "FAILED" ? `paystack_${input.status.toLowerCase()}` : null,
      },
    });
    const transfer = await transaction.transfer.findUnique({ where: { id: payout.transferId } });
    if (!transfer) return;
    const transferStatus =
      payoutStatus === "COMPLETED"
        ? "COMPLETED"
        : payoutStatus === "FAILED"
          ? "PAYOUT_FAILED"
          : "PAYOUT_INITIATED";
    if (transfer.status !== transferStatus) {
      await transaction.transfer.update({
        where: { id: transfer.id },
        data: { status: transferStatus },
      });
      await transaction.transferStatusEvent.create({
        data: {
          transferId: transfer.id,
          fromStatus: transfer.status,
          toStatus: transferStatus,
          reason: `Paystack transfer status changed to ${input.status}.`,
        },
      });
    }
  });
}
async function markPaystackPayoutFailed(payoutId, code) {
  const now = /* @__PURE__ */ new Date();
  await prisma.$transaction(async (transaction) => {
    const payout = await transaction.payout.findUnique({ where: { id: payoutId } });
    if (!payout || payout.status === "COMPLETED") return;
    await transaction.payout.update({
      where: { id: payoutId },
      data: {
        status: "FAILED",
        failureCode: code,
        providerEventAt: now,
        submissionLeaseUntil: null,
      },
    });
    const transfer = await transaction.transfer.findUnique({ where: { id: payout.transferId } });
    if (!transfer || transfer.status === "PAYOUT_FAILED") return;
    await transaction.transfer.update({
      where: { id: transfer.id },
      data: { status: "PAYOUT_FAILED" },
    });
    await transaction.transferStatusEvent.create({
      data: {
        transferId: transfer.id,
        fromStatus: transfer.status,
        toStatus: "PAYOUT_FAILED",
        reason: "Paystack declined the transfer request.",
      },
    });
  });
}
async function createOrReusePayout(transferId, amountPesewas) {
  return prisma.$transaction(async (transaction) => {
    const transfer = await transaction.transfer.findUnique({ where: { id: transferId } });
    if (
      !transfer ||
      !["ESCROW_SETTLED", "PAYOUT_INITIATED", "PAYOUT_FAILED"].includes(transfer.status)
    ) {
      throw new HttpError(409, "escrow_not_settled", "The Solana escrow has not been settled.");
    }
    const latest = await transaction.payout.findFirst({
      where: { transferId, provider: "paystack" },
      orderBy: { createdAt: "desc" },
    });
    if (latest && latest.status !== "FAILED") {
      return latest;
    }
    const attemptCount = await transaction.payout.count({
      where: { transferId, provider: "paystack" },
    });
    const reference = `gifto-${transferId.replace(/-/g, "")}-${attemptCount + 1}`;
    if (transfer.status !== "PAYOUT_INITIATED") {
      await transaction.transfer.update({
        where: { id: transfer.id },
        data: { status: "PAYOUT_INITIATED" },
      });
      await transaction.transferStatusEvent.create({
        data: {
          transferId,
          fromStatus: transfer.status,
          toStatus: "PAYOUT_INITIATED",
          reason: "Solana escrow is settled; Paystack payout is being prepared.",
        },
      });
    }
    return transaction.payout.create({
      data: {
        transferId,
        provider: "paystack",
        status: "PENDING",
        amountGhs: new Prisma.Decimal(amountPesewas).div(100),
        currency: "GHS",
        idempotencyKey: reference,
      },
    });
  });
}
async function initiatePaystackPayout(payoutId, input, transferId) {
  const now = /* @__PURE__ */ new Date();
  const lease = await prisma.payout.updateMany({
    where: {
      id: payoutId,
      status: { in: ["PENDING", "PROCESSING"] },
      OR: [{ submissionLeaseUntil: null }, { submissionLeaseUntil: { lte: now } }],
    },
    data: { submissionLeaseUntil: new Date(now.getTime() + 3e4) },
  });
  if (lease.count !== 1) {
    return prisma.payout.findUniqueOrThrow({ where: { id: payoutId } });
  }
  let payout = await prisma.payout.findUniqueOrThrow({ where: { id: payoutId } });
  try {
    if (payout.providerReference) {
      const verified = await verifyTransfer(payout.idempotencyKey);
      await applyPaystackTransferStatus({
        payoutId,
        status: verified.status,
        eventTime: statusTime(verified),
      });
      return prisma.payout.findUniqueOrThrow({ where: { id: payoutId } });
    }
    try {
      const recovered = await verifyTransfer(payout.idempotencyKey);
      await prisma.payout.update({
        where: { id: payoutId },
        data: { providerReference: recovered.transfer_code },
      });
      await applyPaystackTransferStatus({
        payoutId,
        status: recovered.status,
        eventTime: statusTime(recovered),
      });
      return prisma.payout.findUniqueOrThrow({ where: { id: payoutId } });
    } catch (error) {
      if (!(error instanceof PaystackError) || error.status !== 404) throw error;
    }
    if (!payout.recipientCode) {
      const recipient = await createTransferRecipient({
        name: input.name,
        accountNumber: input.phone,
        network: input.network,
      });
      await prisma.payout.update({
        where: { id: payoutId },
        data: { recipientCode: recipient.recipient_code },
      });
      payout = await prisma.payout.findUniqueOrThrow({ where: { id: payoutId } });
    }
    const amountPesewas = Math.round(Number(payout.amountGhs) * 100);
    const initiated = await initiateTransfer({
      amountPesewas,
      recipientCode: payout.recipientCode,
      reference: payout.idempotencyKey,
      reason: `Gifto transfer ${transferId}`,
    });
    await prisma.payout.update({
      where: { id: payoutId },
      data: { providerReference: initiated.transfer_code },
    });
    await applyPaystackTransferStatus({
      payoutId,
      status: initiated.status,
      eventTime: statusTime(initiated),
    });
  } catch (error) {
    if (error instanceof PaystackError && error.status >= 400 && error.status < 500) {
      await markPaystackPayoutFailed(payoutId, `paystack_http_${error.status}`);
      throw new HttpError(
        502,
        "payout_rejected",
        "Paystack declined the payout. Check the recipient details and try again.",
      );
    }
    await prisma.payout.updateMany({
      where: { id: payoutId },
      data: { submissionLeaseUntil: null },
    });
    if (error instanceof PaystackError) {
      return prisma.payout.findUniqueOrThrow({ where: { id: payoutId } });
    }
    throw error;
  } finally {
    await prisma.payout.updateMany({
      where: { id: payoutId, submissionLeaseUntil: { not: null } },
      data: { submissionLeaseUntil: null },
    });
  }
  return prisma.payout.findUniqueOrThrow({ where: { id: payoutId } });
}
var claimPayoutInput = z2.object({
  network: z2.enum(["mtn", "telecel", "at"]),
  phone: z2.string().min(9).max(16),
  name: z2.string().trim().min(1).max(120).optional(),
});
app.post("/api/claims/:slug/payout", async (req, res, next) => {
  try {
    assertDatabaseConfigured();
    assertPaystackConfigured();
    await assertEscrowSettlementConfigured();
    const input = claimPayoutInput.safeParse(req.body);
    if (!input.success)
      throw new HttpError(
        400,
        "invalid_payout",
        "Check the Ghana mobile money number and network.",
      );
    try {
      normalizeGhanaPhoneNumber(input.data.phone);
      getPaystackBankCode(input.data.network);
    } catch (error) {
      throw new HttpError(
        400,
        "invalid_payout",
        error instanceof Error ? error.message : "Invalid mobile money details.",
      );
    }
    let claim = await findClaim(req.params.slug);
    if (!claim) throw new HttpError(404, "invalid", "Gift not found.");
    await requirePinClaimSession(
      req,
      req.params.slug,
      claim.transfer.id,
      Boolean(claim.transfer.pinVerification),
    );
    let transfer = claim.transfer;
    if (transfer.status === "LOCKED") {
      if (transfer.expiresAt.getTime() <= Date.now())
        throw new HttpError(410, "expired", "This gift has expired.");
      const now = /* @__PURE__ */ new Date();
      const locked = await prisma.$transaction(async (transaction) => {
        const updated = await transaction.transfer.updateMany({
          where: { id: transfer.id, status: "LOCKED", expiresAt: { gt: now } },
          data: { status: "CLAIMING" },
        });
        if (updated.count !== 1) return false;
        await transaction.claimToken.update({
          where: { id: claim.id },
          data: { redeemedAt: now },
        });
        await transaction.transferStatusEvent.create({
          data: {
            transferId: transfer.id,
            fromStatus: "LOCKED",
            toStatus: "CLAIMING",
            reason: "Recipient claim was validated and atomically locked.",
          },
        });
        return true;
      });
      if (!locked) {
        claim = await findClaim(req.params.slug);
        if (!claim) throw new HttpError(404, "invalid", "Gift not found.");
        transfer = claim.transfer;
      } else {
        transfer = await prisma.transfer.findUniqueOrThrow({
          where: { id: transfer.id },
          include: { pinVerification: true },
        });
      }
    }
    if (["PAYOUT_INITIATED", "COMPLETED"].includes(transfer.status)) {
      const existing = await prisma.payout.findFirst({
        where: { transferId: transfer.id, provider: "paystack" },
        orderBy: { createdAt: "desc" },
      });
      if (existing) {
        res.json(getPayoutState(existing));
        return;
      }
    }
    if (transfer.status === "CLAIMING") await settleEscrow(transfer.id);
    transfer = await prisma.transfer.findUniqueOrThrow({
      where: { id: transfer.id },
      include: { pinVerification: true },
    });
    if (!["ESCROW_SETTLED", "PAYOUT_FAILED", "PAYOUT_INITIATED"].includes(transfer.status)) {
      throw new HttpError(
        409,
        "claim_state_changed",
        "This gift cannot be paid out in its current state.",
      );
    }
    const amountGhs = calcFee(Number(transfer.amountGhs)).net;
    const amountPesewas = Math.round(amountGhs * 100);
    if (!Number.isSafeInteger(amountPesewas) || amountPesewas <= 0) {
      throw new HttpError(400, "invalid_amount", "This gift has no payable GHS amount.");
    }
    const payout = await createOrReusePayout(transfer.id, amountPesewas);
    const result = await initiatePaystackPayout(
      payout.id,
      {
        network: input.data.network,
        phone: normalizeGhanaPhoneNumber(input.data.phone),
        name: input.data.name || transfer.recipientName,
      },
      transfer.id,
    );
    res.json(getPayoutState(result));
  } catch (error) {
    next(error);
  }
});
app.get("/api/claims/:slug/payout", async (req, res, next) => {
  try {
    assertDatabaseConfigured();
    const claim = await findClaim(req.params.slug);
    if (!claim) throw new HttpError(404, "invalid", "Gift not found.");
    const payout = await prisma.payout.findFirst({
      where: { transferId: claim.transfer.id, provider: "paystack" },
      orderBy: { createdAt: "desc" },
    });
    if (!payout) {
      const state =
        claim.transfer.status === "CLAIMING"
          ? { state: "securing" }
          : claim.transfer.status === "ESCROW_SETTLED"
            ? { state: "preparing" }
            : claim.transfer.status === "PAYOUT_FAILED"
              ? { state: "failed" }
              : { state: "idle" };
      res.json(state);
      return;
    }
    if (payout.status === "PENDING" || payout.status === "PROCESSING") {
      try {
        const verified = await verifyTransfer(payout.idempotencyKey);
        await applyPaystackTransferStatus({
          payoutId: payout.id,
          status: verified.status,
          eventTime: statusTime(verified),
        });
      } catch (error) {
        if (!(error instanceof PaystackError) || error.status !== 404) throw error;
      }
    }
    res.json(getPayoutState(await prisma.payout.findUniqueOrThrow({ where: { id: payout.id } })));
  } catch (error) {
    next(error);
  }
});
app.post("/api/claims/:slug/feedback", async (req, res, next) => {
  try {
    assertDatabaseConfigured();
    const input = giftFeedbackInput.safeParse(req.body);
    if (!input.success) {
      throw new HttpError(
        400,
        "invalid_feedback",
        "Enter a thank-you message, reaction, or rating.",
      );
    }
    const claim = await findClaim(req.params.slug);
    if (!claim) throw new HttpError(404, "invalid", "Gift not found.");
    if (claim.transfer.status !== "COMPLETED") {
      throw new HttpError(
        409,
        "feedback_not_available",
        "Feedback is available after Paystack confirms the payout.",
      );
    }
    const completedPayout = await prisma.payout.findFirst({
      where: { transferId: claim.transfer.id, provider: "paystack", status: "COMPLETED" },
      select: { id: true },
    });
    if (!completedPayout) {
      throw new HttpError(
        409,
        "feedback_not_available",
        "Feedback is available after Paystack confirms the payout.",
      );
    }
    await prisma.giftFeedback.upsert({
      where: { transferId: claim.transfer.id },
      create: {
        transferId: claim.transfer.id,
        message: input.data.message || null,
        reaction: input.data.reaction || null,
        rating: input.data.rating ?? null,
      },
      update: {
        ...(input.data.message !== void 0 ? { message: input.data.message || null } : {}),
        ...(input.data.reaction !== void 0 ? { reaction: input.data.reaction } : {}),
        ...(input.data.rating !== void 0 ? { rating: input.data.rating } : {}),
      },
    });
    res.json({ saved: true });
  } catch (error) {
    next(error);
  }
});
var paystackWebhookSchema = z2.object({
  event: z2.enum(["transfer.success", "transfer.failed", "transfer.reversed"]),
  data: z2
    .object({
      reference: z2.string().min(16).max(50),
    })
    .passthrough(),
});
app.post("/api/paystack/webhook", async (req, res, next) => {
  try {
    assertDatabaseConfigured();
    const rawBody = req.rawBody;
    const signature = req.header("x-paystack-signature") || "";
    if (!rawBody || !verifyPaystackSignature(rawBody, signature, getPaystackWebhookSecret())) {
      return res
        .status(401)
        .json({ error: { code: "invalid_signature", message: "Webhook signature is invalid." } });
    }
    const event = paystackWebhookSchema.safeParse(req.body);
    if (!event.success) return res.status(200).json({ received: true, ignored: true });
    const payout = await prisma.payout.findUnique({
      where: { idempotencyKey: event.data.data.reference },
    });
    if (!payout || payout.provider !== "paystack")
      return res.status(200).json({ received: true, ignored: true });
    const verified = await verifyTransfer(event.data.data.reference);
    const eventId = createHash3("sha256").update(rawBody).digest("hex");
    try {
      await applyPaystackTransferStatus({
        payoutId: payout.id,
        status: verified.status,
        eventTime: statusTime(verified),
        eventId,
        reference: event.data.data.reference,
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return res.status(200).json({ received: true, duplicate: true });
      }
      throw error;
    }
    res.status(200).json({ received: true });
  } catch (error) {
    next(error);
  }
});
var rpcMethods = /* @__PURE__ */ new Set([
  "getAccountInfo",
  "getBalance",
  "getBlockHeight",
  "getEpochInfo",
  "getFeeForMessage",
  "getLatestBlockhash",
  "getMinimumBalanceForRentExemption",
  "getSignatureStatuses",
  "getTokenAccountsByOwner",
  "getVersion",
  "sendTransaction",
  "simulateTransaction",
]);
function validateRpcBody(body) {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return false;
  const value = body;
  return (
    value.jsonrpc === "2.0" &&
    (typeof value.id === "number" || typeof value.id === "string") &&
    typeof value.method === "string" &&
    rpcMethods.has(value.method) &&
    (value.params === void 0 || Array.isArray(value.params))
  );
}
app.post("/api/solana-rpc", (req, res, next) => {
  if (!validateRpcBody(req.body)) {
    res.status(400).json({
      error: {
        code: "rpc_method_not_allowed",
        message: "This Solana RPC request is not available.",
      },
    });
    return;
  }
  next();
});
app.post("/api/solana-rpc", async (req, res, next) => {
  try {
    const upstream = await fetch(getSolanaRpcUrl(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req.body),
      signal: AbortSignal.timeout(2e4),
    });
    res
      .status(upstream.status)
      .type("application/json")
      .send(await upstream.text());
  } catch (error) {
    next(error);
  }
});
var errorHandler = (error, _req, res, _next) => {
  if (error instanceof HttpError) {
    res.status(error.status).json({
      error: {
        code: error.code,
        message: error.message,
        ...(error.missing.length ? { missing: error.missing } : {}),
      },
    });
    return;
  }
  if (error instanceof PaystackConfigurationError) {
    res.status(503).json({
      error: {
        code: error.code,
        message: error.message,
        missing: error.missing,
      },
    });
    return;
  }
  if (error instanceof ConfigurationError) {
    res.status(503).json({
      error: {
        code: "configuration_required",
        message: "The live transfer service is not configured yet.",
        missing: error.missing,
      },
    });
    return;
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") {
      res.status(409).json({
        error: { code: "conflict", message: "This request conflicts with an existing transfer." },
      });
      return;
    }
    if (error.code === "P2025") {
      res
        .status(404)
        .json({ error: { code: "not_found", message: "The requested gift was not found." } });
      return;
    }
  }
  console.error("Gifto API request failed:", error instanceof Error ? error.name : "unknown error");
  res
    .status(500)
    .json({ error: { code: "internal_error", message: "The request could not be completed." } });
};
app.use(errorHandler);
validateStartupEnvironment();
if (!process.env.VERCEL) {
  app.listen(apiPort, "0.0.0.0", () => {
    console.info(`Gifto API listening on port ${apiPort}`);
  });
  process.on("SIGINT", async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
  process.on("SIGTERM", async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}
var server_default = app;

// api/index.ts
var index_default = server_default;
export { index_default as default };
