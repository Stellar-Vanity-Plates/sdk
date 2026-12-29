import { assertEquals, assertRejects, assertThrows } from "@std/assert";
import { type Contract, NetworkConfig } from "@colibri/core";
import {
  calculateVntyPaymentBudget,
  TreasuryClient,
  type VntyBudgetQuoteInput,
  VntyPaymentBudget,
} from "@/contracts/index.ts";
import {
  InvalidVntyPaymentBudgetError,
  InvalidVntyValueToleranceError,
} from "@sdk";
import config from "@examples/testnet.json" with { type: "json" };
const request: VntyBudgetQuoteInput = {
  feeAmount: 100_000_000n,
  maxShares: 20_000_000n,
  quotedVntyValue: 80_000_000n,
  vntyValueToleranceBps: 1000,
  deadline: 1_900_000_000n,
};
Deno.test("VNTY tolerance applies to its value, not the uncovered cash", () => {
  const quote = calculateVntyPaymentBudget(request);
  assertEquals(quote.minimumVntyValue, 72_000_000n);
  assertEquals(quote.estimatedFeeAsset, 20_000_000n);
  assertEquals(quote.payment, {
    fee_amount: 100_000_000n,
    max_shares: 20_000_000n,
    max_fee_asset: 28_000_000n,
    deadline: request.deadline,
  });
  assertEquals(VntyPaymentBudget.from(quote.payment).value, quote.payment);
});
Deno.test("budget rounding covers fractional atomic units and excess VNTY", () => {
  const quote = (patch: Partial<VntyBudgetQuoteInput>) =>
    calculateVntyPaymentBudget({ ...request, ...patch });
  assertEquals(
    quote({ feeAmount: 10n, quotedVntyValue: 3n, vntyValueToleranceBps: 1 })
      .payment.max_fee_asset,
    8n,
  );
  assertEquals(
    quote({ quotedVntyValue: 200_000_000n }).payment.max_fee_asset,
    0n,
  );
  assertEquals(quote({ quotedVntyValue: 200_000_000n }).estimatedFeeAsset, 0n);
  assertEquals(
    quote({ vntyValueToleranceBps: 0 }).payment.max_fee_asset,
    20_000_000n,
  );
  assertEquals(
    quote({ vntyValueToleranceBps: 10_000 }).payment.max_fee_asset,
    request.feeAmount,
  );
  assertEquals(
    quote({ maxShares: 0n, quotedVntyValue: 0n }).payment.max_fee_asset,
    request.feeAmount,
  );
  const max = (1n << 127n) - 1n;
  assertEquals(
    quote({
      feeAmount: max,
      maxShares: max,
      quotedVntyValue: max,
      vntyValueToleranceBps: 0,
      deadline: (1n << 64n) - 1n,
    }).payment.max_fee_asset,
    0n,
  );
});
Deno.test("invalid amounts and tolerances fail before encoding", () => {
  const invalidAmounts: Partial<VntyBudgetQuoteInput>[] = [
    { feeAmount: 0n },
    { feeAmount: -1n },
    { feeAmount: 1n << 127n },
    { feeAmount: 1 as unknown as bigint },
    { maxShares: -1n },
    { maxShares: 1n << 127n },
    { quotedVntyValue: -1n },
    { quotedVntyValue: 1n << 127n },
    { deadline: 0n },
    { deadline: 1n << 64n },
    { deadline: 1 as unknown as bigint },
    { maxShares: 0n, quotedVntyValue: 1n },
    { maxShares: 1n, quotedVntyValue: 0n },
  ];
  for (const bad of invalidAmounts) {
    assertThrows(
      () => calculateVntyPaymentBudget({ ...request, ...bad }),
      InvalidVntyPaymentBudgetError,
    );
  }
  for (const value of [-1, 10_001, 0.5, NaN, Infinity]) {
    assertThrows(
      () =>
        calculateVntyPaymentBudget({
          ...request,
          vntyValueToleranceBps: value,
        }),
      InvalidVntyValueToleranceError,
    );
  }
});
Deno.test("Treasury facade quotes the selected amount with one guarded read and never submits", async () => {
  const client = new TreasuryClient({
    networkConfig: NetworkConfig.TestNet(),
    contractId: config.contracts.treasury,
  });
  let reads = 0;
  client.contract.loadSpecFromNetwork = () => Promise.resolve();
  const contract: Contract = client.contract;
  contract.read = ({ method, methodArgs }) => {
    reads++;
    assertEquals(method, "get_share_value_quote");
    assertEquals(methodArgs, { shares: request.maxShares });
    return Promise.resolve(request.quotedVntyValue);
  };
  client.contract.invoke = () => {
    throw new Error("must not submit");
  };
  assertEquals(
    await client.quoteVntyPaymentBudget(request),
    calculateVntyPaymentBudget(request),
  );
  assertEquals(reads, 1);
  await assertRejects(
    () => client.quoteVntyPaymentBudget({ ...request, maxShares: -1n }),
    InvalidVntyPaymentBudgetError,
  );
  assertEquals(reads, 1);
  contract.read = () => Promise.reject(new Error("guarded NAV unavailable"));
  await assertRejects(
    () => client.quoteVntyPaymentBudget(request),
    Error,
    "guarded NAV unavailable",
  );
});
