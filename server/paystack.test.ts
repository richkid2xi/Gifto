import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import {
  createTransferRecipient,
  getPaystackBankCode,
  initiateTransfer,
  isValidPaystackReference,
  normalizeGhanaPhoneNumber,
  verifyPaystackSignature,
  verifyTransfer,
} from "./paystack";

function replaceGlobal(name: string, value: unknown): () => void {
  const original = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  return () => {
    if (original) Object.defineProperty(globalThis, name, original);
    else Reflect.deleteProperty(globalThis, name);
  };
}

function replaceEnv(values: Record<string, string | undefined>): () => void {
  const original = Object.fromEntries(Object.keys(values).map((key) => [key, process.env[key]]));
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  return () => {
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  };
}

test("normalizes Ghana numbers and maps supported MoMo networks to Paystack bank codes", () => {
  assert.equal(normalizeGhanaPhoneNumber("024 123 4567"), "0241234567");
  assert.equal(normalizeGhanaPhoneNumber("+233 24 123 4567"), "0241234567");
  assert.equal(getPaystackBankCode("mtn"), "MTN");
  assert.equal(getPaystackBankCode("telecel"), "VOD");
  assert.equal(getPaystackBankCode("Vodafone"), "VOD");
  assert.equal(getPaystackBankCode("AT"), "ATL");
  assert.equal(getPaystackBankCode("AirtelTigo"), "ATL");
  assert.throws(() => normalizeGhanaPhoneNumber("12345"), /valid 10-digit/);
  assert.throws(() => getPaystackBankCode("unknown"), /supported Ghana/);
});

test("validates lowercase Paystack references and raw-body webhook signatures", () => {
  const rawBody = Buffer.from('{"event":"transfer.success"}');
  const signature = createHmac("sha512", "test-secret").update(rawBody).digest("hex");
  assert.equal(isValidPaystackReference("gifto-abc-1-1234567890"), true);
  assert.equal(isValidPaystackReference("GIFTO-ABC-1-1234567890"), false);
  assert.equal(verifyPaystackSignature(rawBody, signature, "test-secret"), true);
  assert.equal(verifyPaystackSignature(rawBody, signature, "wrong-secret"), false);
  assert.equal(verifyPaystackSignature(rawBody, "invalid", "test-secret"), false);
});

test("uses Paystack recipient, transfer, and reference verification endpoints", async () => {
  const restoreEnv = replaceEnv({
    PAYSTACK_SECRET_KEY: "unit-test-secret",
    PAYSTACK_BASE_URL: "https://paystack.test",
  });
  const requests: Array<{ url: string; init?: RequestInit }> = [];
  const restoreFetch = replaceGlobal(
    "fetch",
    async (input: RequestInfo | URL, init?: RequestInit) => {
      requests.push({ url: String(input), init });
      const index = requests.length;
      const data =
        index === 1
          ? { recipient_code: "RCP_test" }
          : {
              id: 17,
              transfer_code: "TRF_test",
              reference: "gifto-12345678901234567890123456789012-1",
              status: "pending",
            };
      return new Response(JSON.stringify({ status: true, data }), { status: 200 });
    },
  );

  try {
    const recipient = await createTransferRecipient({
      name: "Ama Mensah",
      accountNumber: "+233241234567",
      network: "mtn",
    });
    assert.equal(recipient.recipient_code, "RCP_test");
    await initiateTransfer({
      amountPesewas: 12550,
      recipientCode: recipient.recipient_code,
      reference: "gifto-12345678901234567890123456789012-1",
      reason: "Gifto test",
    });
    await verifyTransfer("gifto-12345678901234567890123456789012-1");

    assert.deepEqual(
      requests.map((request) => request.url),
      [
        "https://paystack.test/transferrecipient",
        "https://paystack.test/transfer",
        "https://paystack.test/transfer/verify/gifto-12345678901234567890123456789012-1",
      ],
    );
    assert.equal(
      new Headers(requests[0].init?.headers).get("authorization"),
      "Bearer unit-test-secret",
    );
    assert.deepEqual(JSON.parse(String(requests[0].init?.body)), {
      type: "mobile_money",
      name: "Ama Mensah",
      account_number: "0241234567",
      bank_code: "MTN",
      currency: "GHS",
    });
    assert.deepEqual(JSON.parse(String(requests[1].init?.body)), {
      source: "balance",
      amount: 12550,
      recipient: "RCP_test",
      currency: "GHS",
      reference: "gifto-12345678901234567890123456789012-1",
      reason: "Gifto test",
    });
  } finally {
    restoreFetch();
    restoreEnv();
  }
});
