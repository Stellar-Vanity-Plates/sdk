import { InvalidVntyPurchaseBudgetError } from "@/errors.ts";
import { validateVntyBudgetRequest } from "@/contracts/payment-budget.ts";
import type { VntyPurchaseBudgetArgs } from "@/contracts/treasury/types.ts";

/** Preferences for paying a complete Marketplace listing, including its fee. */
export interface VntyPurchaseRequest {
  /** Expected complete listing price in settlement-asset atomic units. */
  price: bigint;
  /** Expected protocol fee within that price, from the listing's snapshotted rate. */
  feeAmount: bigint;
  /** Maximum gross VNTY for fee distribution and backing redemption together. */
  maxShares: bigint;
  /** Permitted VNTY value decline, in basis points; 100 means 1%. */
  vntyValueToleranceBps: number;
  /** Exclusive execution deadline in Unix seconds. */
  deadline: bigint;
}
/** Separate fee-credit and backing-redemption quotes for the same VNTY cap. */
export interface VntyPurchaseQuoteInput extends VntyPurchaseRequest {
  /** Guarded fee value returned by get_share_value_quote. */
  quotedFeeValue: bigint;
  /** Pro-rata backing value returned by get_redemption_value_quote. */
  quotedRedemptionValue: bigint;
}
/** Fixed caps and a redemption floor for Marketplace.buy_with_payment. */
export interface VntyPurchaseQuote {
  /** Complete expected listing price; pass as expected_price alongside payment. */
  price: bigint;
  /** Signed whole-purchase payment intent; both funding caps must be available. */
  payment: {
    /** Expected protocol fee within price. */ fee_amount: bigint;
    /** Maximum gross VNTY funding. */ max_shares: bigint;
    /** Maximum cash funding for both fee and seller proceeds. */ max_fee_asset:
      bigint;
    /** Proportional minimum redemption value for max_shares. */ min_redemption_value:
      bigint;
    /** Exclusive Unix execution deadline. */ deadline: bigint;
  };
  /** Conservative cash estimate before tolerance, using the lower quoted value. */
  estimatedCash: bigint;
  /** Lower of fee-credit and redemption value after tolerance. */
  minimumVntyValue: bigint;
}
function validValue(value: bigint): boolean {
  return typeof value === "bigint" && value >= 0n && value < (1n << 127n);
}
/** Checks full-price preferences before a facade makes network requests. */
export function validateVntyPurchaseRequest(
  request: VntyPurchaseRequest,
): void {
  validateVntyBudgetRequest({ ...request, feeAmount: request.price });
  if (!validValue(request.feeAmount) || request.feeAmount > request.price) {
    throw new InvalidVntyPurchaseBudgetError();
  }
}
/**
 * Reserves cash against VNTY value decline for the complete purchase. Uses the
 * lower fee/redemption quote because fee credit and withdrawable backing have
 * different rounding and virtual offsets. Cashback never enlarges this budget.
 * A quote does not promise liquidity. Withdrawal loss beyond either signed cap
 * or below the redemption floor makes the purchase revert atomically.
 */
export function calculateVntyPurchaseBudget(
  input: VntyPurchaseQuoteInput,
): VntyPurchaseQuote {
  validateVntyPurchaseRequest(input);
  for (const value of [input.quotedFeeValue, input.quotedRedemptionValue]) {
    if (!validValue(value) || (input.maxShares === 0n && value !== 0n)) {
      throw new InvalidVntyPurchaseBudgetError();
    }
  }
  const quoted = input.quotedFeeValue < input.quotedRedemptionValue
    ? input.quotedFeeValue
    : input.quotedRedemptionValue;
  const tolerance = BigInt(10_000 - input.vntyValueToleranceBps);
  const minimumVntyValue = quoted * tolerance / 10_000n;
  const uncovered = (value: bigint): bigint =>
    value >= input.price ? 0n : input.price - value;
  return {
    price: input.price,
    payment: {
      fee_amount: input.feeAmount,
      max_shares: input.maxShares,
      max_fee_asset: uncovered(minimumVntyValue),
      min_redemption_value: input.quotedRedemptionValue * tolerance / 10_000n,
      deadline: input.deadline,
    } satisfies VntyPurchaseBudgetArgs,
    estimatedCash: uncovered(quoted),
    minimumVntyValue,
  };
}
