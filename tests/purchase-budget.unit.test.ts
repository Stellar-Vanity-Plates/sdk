import { assertEquals, assertRejects, assertThrows } from "@std/assert";
import { type Contract, NetworkConfig } from "@colibri/core";
import {
  calculateVntyFeeLimit,
  calculateVntyPurchaseBudget,
  TreasuryClient,
  VntyPurchaseBudget,
  type VntyPurchaseQuoteInput,
} from "@/contracts/index.ts";
import {
  InvalidVntyPaymentBudgetError,
  InvalidVntyPurchaseBudgetError,
  InvalidVntyValueToleranceError,
} from "@sdk";
import config from "@examples/testnet.json" with { type: "json" };

Deno.test("generated VNTY limits are minimal sufficient caps across integer boundaries", () => {
  const max = (1n << 127n) - 1n;
  for (const tolerance of [0, 1, 99, 100, 999, 5000, 9999]) {
    for (
      const amount of [
        1n,
        2n,
        3n,
        9999n,
        10000n,
        10001n,
        1n << 80n,
        max / 10000n,
      ]
    ) {
      const result = calculateVntyFeeLimit({
        feeAmount: 1n,
        quotedShares: amount,
        vntyValueToleranceBps: tolerance,
        deadline: 1n,
      });
      const denominator = BigInt(10000 - tolerance);
      const cap = result.payment.max_shares;
      assertEquals(cap * denominator >= amount * 10000n, true);
      assertEquals((cap - 1n) * denominator < amount * 10000n, true);
      assertEquals(cap < (1n << 127n), true);
    }
  }
  for (const tolerance of [1, 100, 9999]) {
    assertThrows(
      () =>
        calculateVntyFeeLimit({
          feeAmount: 1n,
          quotedShares: max,
          vntyValueToleranceBps: tolerance,
          deadline: 1n,
        }),
      InvalidVntyPaymentBudgetError,
    );
  }
});

Deno.test("generated purchase buffers stay bounded and monotonic without losing bigint precision", () => {
  const max = (1n << 127n) - 1n;
  const amounts = [1n, 2n, 17n, 9999n, 10000n, 10001n, 1n << 70n, max];
  let checked = 0;
  for (const price of amounts) {
    for (const feeValue of amounts) {
      for (const redemptionValue of amounts) {
        let previousCash = -1n;
        let previousFloor = max;
        for (const tolerance of [0, 1, 100, 5000, 9999, 10000]) {
          const input = {
            price,
            feeAmount: price / 10n,
            maxShares: max,
            quotedFeeValue: feeValue,
            quotedRedemptionValue: redemptionValue,
            vntyValueToleranceBps: tolerance,
            deadline: (1n << 64n) - 1n,
          };
          const q = calculateVntyPurchaseBudget(input);
          assertEquals(q.payment.max_shares, max);
          assertEquals(
            q.payment.max_fee_asset >= 0n && q.payment.max_fee_asset <= price,
            true,
          );
          assertEquals(
            q.payment.max_fee_asset + q.minimumVntyValue >= price,
            true,
          );
          assertEquals(q.payment.max_fee_asset >= previousCash, true);
          assertEquals(q.payment.min_redemption_value <= previousFloor, true);
          assertEquals(
            q.minimumVntyValue <= feeValue &&
              q.minimumVntyValue <= redemptionValue,
            true,
          );
          assertEquals(q.payment.deadline, input.deadline);
          assertEquals(VntyPurchaseBudget.from(q.payment).value, q.payment);
          previousCash = q.payment.max_fee_asset;
          previousFloor = q.payment.min_redemption_value;
          checked++;
        }
      }
    }
  }
  assertEquals(checked, 3072);
});

const request: VntyPurchaseQuoteInput = {
  price: 1_000_000_000n,
  feeAmount: 10_000_000n,
  maxShares: 1_000_000_000n,
  quotedFeeValue: 1_000_000_000n,
  quotedRedemptionValue: 999_999_000n,
  vntyValueToleranceBps: 100,
  deadline: 1_900_000_000n,
};
Deno.test("whole-purchase budget preserves a cash buffer and separate redemption floor", () => {
  const q = calculateVntyPurchaseBudget(request);
  assertEquals(q.price, 1_000_000_000n);
  assertEquals(q.estimatedCash, 1_000n);
  assertEquals(q.payment, {
    fee_amount: 10_000_000n,
    max_shares: 1_000_000_000n,
    max_fee_asset: 10_000_990n,
    min_redemption_value: 989_999_010n,
    deadline: request.deadline,
  });
  assertEquals(q.minimumVntyValue, 989_999_010n);
  assertEquals(VntyPurchaseBudget.from(q.payment).value, q.payment);
});
Deno.test("purchase quotes support zero fees, cash-only, full VNTY and conservative integer rounding", () => {
  const quote = (patch: Partial<VntyPurchaseQuoteInput>) =>
    calculateVntyPurchaseBudget({ ...request, ...patch });
  assertEquals(quote({ feeAmount: 0n }).payment.fee_amount, 0n);
  assertEquals(
    quote({ feeAmount: request.price }).payment.fee_amount,
    request.price,
  );
  assertEquals(
    quote({ maxShares: 0n, quotedFeeValue: 0n, quotedRedemptionValue: 0n })
      .payment.max_fee_asset,
    request.price,
  );
  const full = quote({
    quotedFeeValue: 2_000_000_000n,
    quotedRedemptionValue: 3_000_000_000n,
  });
  assertEquals(full.payment.max_fee_asset, 0n);
  assertEquals(full.estimatedCash, 0n);
  assertEquals(full.payment.min_redemption_value, 2_970_000_000n);
  assertEquals(
    quote({
      price: 10n,
      feeAmount: 1n,
      quotedFeeValue: 3n,
      quotedRedemptionValue: 4n,
      vntyValueToleranceBps: 1,
    }).payment.max_fee_asset,
    8n,
  );
  assertEquals(
    quote({ vntyValueToleranceBps: 10_000 }).payment.min_redemption_value,
    0n,
  );
  assertEquals(
    quote({ quotedRedemptionValue: 0n }).payment.max_fee_asset,
    request.price,
  );
});
Deno.test("invalid purchase quotes cannot become signed intents", () => {
  for (
    const patch of [
      { feeAmount: -1n },
      { feeAmount: request.price + 1n },
      { feeAmount: 1 as unknown as bigint },
      { quotedFeeValue: -1n },
      { quotedFeeValue: 1n << 127n },
      { quotedFeeValue: 1 as unknown as bigint },
      { quotedRedemptionValue: -1n },
      { quotedRedemptionValue: 1n << 127n },
      { maxShares: 0n },
    ]
  ) {
    assertThrows(
      () => calculateVntyPurchaseBudget({ ...request, ...patch }),
      InvalidVntyPurchaseBudgetError,
    );
  }
  for (const patch of [{ price: 0n }, { maxShares: -1n }, { deadline: 0n }]) {
    assertThrows(
      () => calculateVntyPurchaseBudget({ ...request, ...patch }),
      InvalidVntyPaymentBudgetError,
    );
  }
  assertThrows(
    () =>
      calculateVntyPurchaseBudget({ ...request, vntyValueToleranceBps: -1 }),
    InvalidVntyValueToleranceError,
  );
});
Deno.test("pure-VNTY limits round up the cap for a value decline and never authorize cash", () => {
  const base = {
    feeAmount: 10n,
    quotedShares: 100n,
    vntyValueToleranceBps: 100,
    deadline: 90n,
  };
  assertEquals(calculateVntyFeeLimit(base), {
    quotedShares: 100n,
    payment: { amount: 10n, max_shares: 102n, deadline: 90n },
  });
  assertEquals(
    calculateVntyFeeLimit({ ...base, vntyValueToleranceBps: 0 }).payment
      .max_shares,
    100n,
  );
  assertEquals(
    calculateVntyFeeLimit({ ...base, quotedShares: 99n }).payment.max_shares,
    100n,
  );
  for (const quotedShares of [0n, -1n, 1 as unknown as bigint, 1n << 127n]) {
    assertThrows(
      () => calculateVntyFeeLimit({ ...base, quotedShares }),
      InvalidVntyPaymentBudgetError,
    );
  }
  assertThrows(
    () => calculateVntyFeeLimit({ ...base, vntyValueToleranceBps: 10_000 }),
    InvalidVntyValueToleranceError,
  );
  assertThrows(
    () => calculateVntyFeeLimit({ ...base, feeAmount: 0n }),
    InvalidVntyPaymentBudgetError,
  );
});
Deno.test("Treasury convenience quotes read typed methods without signing or submitting", async () => {
  const client = new TreasuryClient({
    networkConfig: NetworkConfig.TestNet(),
    contractId: config.contracts.treasury,
  });
  const reads: string[] = [];
  client.contract.loadSpecFromNetwork = () => Promise.resolve();
  const contract: Contract = client.contract;
  contract.read = ({ method, methodArgs }) => {
    reads.push(method);
    if (method === "get_fee_shares_quote") {
      assertEquals(methodArgs, { fee_credit: request.feeAmount });
      return Promise.resolve(100n);
    }
    assertEquals(methodArgs, { shares: request.maxShares });
    return Promise.resolve(
      method === "get_share_value_quote"
        ? request.quotedFeeValue
        : request.quotedRedemptionValue,
    );
  };
  client.contract.invoke = () => {
    throw new Error("must not submit");
  };
  assertEquals(
    await client.quoteVntyFee(request),
    calculateVntyFeeLimit({ ...request, quotedShares: 100n }),
  );
  assertEquals(
    await client.quoteVntyPurchaseBudget(request),
    calculateVntyPurchaseBudget(request),
  );
  assertEquals(reads, [
    "get_fee_shares_quote",
    "get_share_value_quote",
    "get_redemption_value_quote",
  ]);
  await assertRejects(
    () => client.quoteVntyPurchaseBudget({ ...request, feeAmount: -1n }),
    InvalidVntyPurchaseBudgetError,
  );
  await assertRejects(
    () => client.quoteVntyFee({ ...request, vntyValueToleranceBps: 10_000 }),
    InvalidVntyValueToleranceError,
  );
  assertEquals(reads.length, 3);
  contract.read = () => Promise.reject(new Error("valuation unavailable"));
  await assertRejects(
    () => client.quoteVntyPurchaseBudget(request),
    Error,
    "valuation unavailable",
  );
  await assertRejects(
    () => client.quoteVntyFee(request),
    Error,
    "valuation unavailable",
  );
});
