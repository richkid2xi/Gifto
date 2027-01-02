import type { TransferDraft, WalletRail } from "./types";

const DRAFT_KEY = "staavlo:transfer-draft";
const DB_NAME = "staavlo-drafts";
const STORE = "drafts";
const MAX_DRAFT_AGE_MS = 24 * 60 * 60 * 1000;

function makeNonce(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function createTransferDraft(input: {
  corridor?: string;
  amount?: string;
  recipientDetails?: string;
  rail: WalletRail;
}): TransferDraft {
  return {
    corridor: input.corridor ?? "GH",
    amount: input.amount ?? "",
    recipientDetails: input.recipientDetails ?? "",
    rail: input.rail,
    nonce: makeNonce(),
    createdAt: Date.now(),
  };
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(STORE)) {
          request.result.createObjectStore(STORE);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbSet(draft: TransferDraft): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(draft, DRAFT_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
  db.close();
}

async function idbGet(): Promise<TransferDraft | null> {
  const db = await openDb();
  if (!db) return null;
  const draft = await new Promise<TransferDraft | null>((resolve) => {
    try {
      const tx = db.transaction(STORE, "readonly");
      const request = tx.objectStore(STORE).get(DRAFT_KEY);
      request.onsuccess = () => resolve((request.result as TransferDraft | undefined) ?? null);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  db.close();
  return draft;
}

/** Save the draft before any wallet handoff so a PWA or tab switch can resume. */
export async function saveTransferDraft(draft: TransferDraft): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // Storage may be blocked; IndexedDB is tried next.
  }
  await idbSet(draft);
}

export function isValidDraft(value: unknown): value is TransferDraft {
  if (typeof value !== "object" || value === null) return false;
  const d = value as Partial<TransferDraft>;
  if (d.rail !== "solana" && d.rail !== "evm") return false;
  if (typeof d.nonce !== "string" || d.nonce.length < 8) return false;
  if (typeof d.createdAt !== "number" || !Number.isFinite(d.createdAt)) return false;
  if (Date.now() - d.createdAt > MAX_DRAFT_AGE_MS) return false;
  return (
    typeof d.corridor === "string" &&
    typeof d.amount === "string" &&
    typeof d.recipientDetails === "string"
  );
}

export async function restoreTransferDraft(): Promise<TransferDraft | null> {
  if (typeof window === "undefined") return null;
  let candidate: unknown = null;
  try {
    const stored = window.sessionStorage.getItem(DRAFT_KEY);
    if (stored) candidate = JSON.parse(stored);
  } catch {
    candidate = null;
  }
  if (!isValidDraft(candidate)) candidate = await idbGet();
  return isValidDraft(candidate) ? candidate : null;
}

export function clearTransferDraft(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(DRAFT_KEY);
  } catch {
    // ignore
  }
}
