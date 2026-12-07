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
  type Instruction,
  type KeyPairSigner,
  type Address,
} from "@solana/kit";
import { SOLANA_DEVNET_USDC_MINT } from "./config";

export type TransferAsset = "SOL" | "USDC" | "PYTH";
export type InstructionAccount = { address: string; role: number };

export const TOKEN_PROGRAM_ID = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const TOKEN_2022_PROGRAM_ID = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
export const ASSOCIATED_TOKEN_PROGRAM_ID = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";
export const SYSTEM_PROGRAM_ID = "11111111111111111111111111111111";

const addressEncoder = getAddressEncoder();
const addressDecoder = getAddressDecoder();

export class ConfigurationError extends Error {
  constructor(readonly missing: string[]) {
    super(`Missing required configuration: ${missing.join(", ")}`);
  }
}

export function getSolanaRpcUrl(): string {
  const missing = ["SOLANA_RPC_URL", "SOLANA_NETWORK", "SOLANA_ESCROW_PROGRAM_ID"].filter(
    (name) => !process.env[name]?.trim(),
  );
  if (missing.length) throw new ConfigurationError(missing);
  if (process.env.SOLANA_NETWORK?.trim().toLowerCase() !== "devnet") {
    throw new ConfigurationError(["SOLANA_NETWORK must be devnet"]);
  }
  return process.env.SOLANA_RPC_URL!.trim();
}

export function getProgramId(): Address {
  const value = process.env.SOLANA_ESCROW_PROGRAM_ID?.trim();
  if (!value) throw new ConfigurationError(["SOLANA_ESCROW_PROGRAM_ID"]);
  try {
    return address(value);
  } catch {
    throw new ConfigurationError(["SOLANA_ESCROW_PROGRAM_ID must be a valid address"]);
  }
}

export function getAssetMint(asset: TransferAsset): Address | null {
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

export async function solanaRpcCall<T>(method: string, params: unknown[]): Promise<T> {
  const rpcUrl = getSolanaRpcUrl();
  const response = await fetch(rpcUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  if (!response.ok) throw new Error(`Solana RPC request failed (${response.status}).`);
  const payload = (await response.json()) as { result?: T; error?: { message?: string } };
  if (payload.error) throw new Error(payload.error.message || "Solana RPC returned an error.");
  if (payload.result === undefined) throw new Error("Solana RPC returned an empty result.");
  return payload.result;
}

export async function deriveAddress(programAddress: Address, seeds: readonly Uint8Array[]) {
  const [derivedAddress, bump] = await getProgramDerivedAddress({
    programAddress,
    seeds: seeds.map((seed) => new Uint8Array(seed)),
  });
  return { address: derivedAddress, bump };
}

export async function getMintMetadata(mintAddress: Address): Promise<{
  decimals: number;
  tokenProgramId: Address;
}> {
  const result = await solanaRpcCall<{
    value: null | {
      owner: string;
      data: [string, string];
      space?: number;
    };
  }>("getAccountInfo", [mintAddress, { commitment: "confirmed", encoding: "base64" }]);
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
  // SPL Token/Token-2022 mint layout: decimals at byte 44, isInitialized at byte 45.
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

function instructionDiscriminator(name: string): Buffer {
  return createHash("sha256").update(`global:${name}`).digest().subarray(0, 8);
}

function encodeLockData(
  name: "lock_sol" | "lock_token",
  giftId: Buffer,
  amount: bigint,
  expiresAt: bigint,
): string {
  if (amount <= 0n || amount > 18_446_744_073_709_551_615n) {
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

async function deriveAssociatedTokenAddress(
  owner: Address,
  mint: Address,
  tokenProgramId: Address,
) {
  const result = await deriveAddress(address(ASSOCIATED_TOKEN_PROGRAM_ID), [
    new Uint8Array(addressEncoder.encode(owner)),
    new Uint8Array(addressEncoder.encode(tokenProgramId)),
    new Uint8Array(addressEncoder.encode(mint)),
  ]);
  return result.address;
}

export async function buildLockInstruction(input: {
  sender: Address;
  asset: TransferAsset;
  amountAtomic: bigint;
  expiresAt: Date;
  giftId: Buffer;
}) {
  const programId = getProgramId();
  const [configAddress] = await Promise.all([
    deriveAddress(programId, [new TextEncoder().encode("config")]),
  ]);
  const configAccount = await solanaRpcCall<{ value: null | { owner: string } }>("getAccountInfo", [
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
  const expiresAt = BigInt(Math.floor(input.expiresAt.getTime() / 1000));
  const accounts: InstructionAccount[] = [
    { address: configAddress.address, role: 0 },
    { address: escrow.address, role: 1 },
  ];
  let name: "lock_sol" | "lock_token" = "lock_sol";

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
    const senderToken = await solanaRpcCall<{ value: null | { owner: string } }>("getAccountInfo", [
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

export function validateLockedEscrow(input: {
  accountData: Buffer;
  owner: string;
  expectedOwner: Address;
  expectedSender: Address;
  expectedGiftId: Buffer;
  expectedAmount: bigint;
  expectedMint: Address | null;
}): boolean {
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

export async function buildRefundInstruction(input: {
  sender: Address;
  asset: TransferAsset;
  giftId: Buffer;
}): Promise<{
  programAddress: Address;
  accounts: InstructionAccount[];
  data: string;
  escrowAddress: Address;
}> {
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

function getEscrowAuthoritySecret(): Uint8Array {
  const configured = process.env.SOLANA_ESCROW_AUTHORITY_SECRET?.trim();
  if (!configured) throw new ConfigurationError(["SOLANA_ESCROW_AUTHORITY_SECRET"]);
  try {
    const bytes = configured.startsWith("[")
      ? Uint8Array.from(JSON.parse(configured) as number[])
      : Buffer.from(configured, "base64");
    if (bytes.length !== 64) throw new Error("Invalid secret key length.");
    return bytes;
  } catch {
    throw new ConfigurationError([
      "SOLANA_ESCROW_AUTHORITY_SECRET must be a base64-encoded 64-byte keypair",
    ]);
  }
}

export function getTreasuryAddress(): Address {
  const value = process.env.SOLANA_TREASURY_PUBKEY?.trim();
  if (!value) throw new ConfigurationError(["SOLANA_TREASURY_PUBKEY"]);
  try {
    return address(value);
  } catch {
    throw new ConfigurationError(["SOLANA_TREASURY_PUBKEY must be a valid address"]);
  }
}

async function getEscrowAuthority(): Promise<KeyPairSigner> {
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

export async function assertEscrowSettlementConfigured(): Promise<void> {
  getSolanaRpcUrl();
  const programId = getProgramId();
  const treasury = getTreasuryAddress();
  const authority = await getEscrowAuthority();
  const config = await deriveAddress(programId, [new TextEncoder().encode("config")]);
  const result = await solanaRpcCall<{ value: null | { owner: string; data: [string, string] } }>(
    "getAccountInfo",
    [config.address, { commitment: "confirmed", encoding: "base64" }],
  );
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

export async function initializeEscrowConfig(): Promise<{
  configAddress: Address;
  signature: string | null;
}> {
  getSolanaRpcUrl();
  const programId = getProgramId();
  const authority = await getEscrowAuthority();
  const treasury = getTreasuryAddress();
  const config = await deriveAddress(programId, [new TextEncoder().encode("config")]);
  const existing = await solanaRpcCall<{
    value: null | { owner: string; data: [string, string] };
  }>("getAccountInfo", [config.address, { commitment: "confirmed", encoding: "base64" }]);

  if (existing.value) {
    const data = Buffer.from(existing.value.data[0], "base64");
    if (
      existing.value.owner !== programId ||
      data.length < 73 ||
      addressDecoder.decode(data.subarray(8, 40)) !== authority.address ||
      addressDecoder.decode(data.subarray(40, 72)) !== treasury
    ) {
      throw new ConfigurationError([
        "The existing escrow config does not match the configured program, authority, and treasury",
      ]);
    }
    return { configAddress: config.address, signature: null };
  }

  const instruction: Instruction = {
    programAddress: programId,
    accounts: [
      { address: authority.address, role: 3 },
      { address: config.address, role: 1 },
      { address: address(SYSTEM_PROGRAM_ID), role: 0 },
    ],
    data: createHash("sha256").update("global:initialize_config").digest().subarray(0, 8),
  };
  const blockhashResult = await solanaRpcCall<{
    value: { blockhash: string; lastValidBlockHeight: number };
  }>("getLatestBlockhash", [{ commitment: "confirmed" }]);
  const message = createTransactionMessage({ version: 0 });
  const withFeePayer = setTransactionMessageFeePayerSigner(authority, message);
  const withLifetime = setTransactionMessageLifetimeUsingBlockhash(
    {
      blockhash: blockhash(blockhashResult.value.blockhash),
      lastValidBlockHeight: BigInt(blockhashResult.value.lastValidBlockHeight),
    },
    withFeePayer,
  );
  const signedTransaction = await signTransactionMessageWithSigners(
    appendTransactionMessageInstruction(instruction, withLifetime),
  );
  const signature = getSignatureFromTransaction(signedTransaction);
  const transactionBase64 = Buffer.from(getTransactionEncoder().encode(signedTransaction)).toString(
    "base64",
  );
  const submittedSignature = await solanaRpcCall<string>("sendTransaction", [
    transactionBase64,
    { encoding: "base64", preflightCommitment: "confirmed", maxRetries: 3 },
  ]);
  if (submittedSignature !== signature) {
    throw new Error("Solana returned a different escrow config initialization signature.");
  }

  for (let attempt = 0; attempt < 30; attempt += 1) {
    const result = await solanaRpcCall<{
      value: Array<null | { err: unknown; confirmationStatus: string | null }>;
    }>("getSignatureStatuses", [[signature], { searchTransactionHistory: true }]);
    const status = result.value?.[0];
    if (status?.err) throw new Error("The escrow config initialization transaction failed.");
    if (status && ["confirmed", "finalized"].includes(status.confirmationStatus || "")) {
      return { configAddress: config.address, signature };
    }
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
  throw new Error(
    "The escrow config initialization was submitted but is still awaiting confirmation.",
  );
}

function releaseInstructionDiscriminator(name: "release_sol" | "release_token"): Uint8Array {
  return createHash("sha256").update(`global:${name}`).digest().subarray(0, 8);
}

export async function prepareEscrowRelease(input: {
  sender: Address;
  escrowAddress: Address;
  giftId: Buffer;
  amountAtomic: bigint;
  mintAddress: Address | null;
}): Promise<{ signature: string; transactionBase64: string; lastValidBlockHeight: string }> {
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
    solanaRpcCall<{ value: null | { owner: string; data: [string, string] } }>("getAccountInfo", [
      config.address,
      { commitment: "confirmed", encoding: "base64" },
    ]),
    solanaRpcCall<{ value: null | { owner: string; data: [string, string] } }>("getAccountInfo", [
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

  const accounts: Array<{ address: Address; role: number }> = [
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

  const instruction: Instruction = {
    programAddress: programId,
    accounts: accounts.map((account) => ({ ...account, role: account.role as 0 | 1 | 2 | 3 })),
    data: instructionData,
  };
  const blockhashResult = await solanaRpcCall<{
    value: { blockhash: string; lastValidBlockHeight: number };
  }>("getLatestBlockhash", [{ commitment: "confirmed" }]);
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

export async function submitEscrowRelease(
  transactionBase64: string,
  expectedSignature: string,
): Promise<void> {
  const submittedSignature = await solanaRpcCall<string>("sendTransaction", [
    transactionBase64,
    { encoding: "base64", preflightCommitment: "confirmed", maxRetries: 3 },
  ]);
  if (submittedSignature !== expectedSignature) {
    throw new Error("Solana returned a different escrow settlement signature.");
  }

  for (let attempt = 0; attempt < 30; attempt += 1) {
    const result = await solanaRpcCall<{
      value: Array<null | { err: unknown; confirmationStatus: string | null }>;
    }>("getSignatureStatuses", [[expectedSignature], { searchTransactionHistory: true }]);
    const status = result.value?.[0];
    if (status?.err) throw new Error("The Solana escrow release transaction failed.");
    if (status && ["confirmed", "finalized"].includes(status.confirmationStatus || "")) return;
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
  throw new Error("The Solana escrow release was submitted but is still awaiting confirmation.");
}
