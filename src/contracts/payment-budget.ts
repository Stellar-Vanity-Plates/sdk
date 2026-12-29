import {
  InvalidVntyPaymentBudgetError,
  InvalidVntyValueToleranceError,
} from "@/errors.ts";
import type { VntyPaymentBudgetArgs } from "@/contracts/treasury/types.ts";

/** Spending preferences for a protocol fee, excluding seller/catalog payments. */
export interface VntyBudgetRequest {
  /** Expected complete fee in fee-asset atomic units. */
  feeAmount: bigint;
  /** Fixed VNTY amount to authorize temporarily, in VNTY atomic units. */
  maxShares: bigint;
  /** Allowed decline in the quoted VNTY value: 100 = 1%, 1000 = 10%. */
  vntyValueToleranceBps: number;
  /** Exclusive execution deadline in Unix seconds, chosen by the caller. */
  deadline: bigint;
}
/** Inputs for calculating caps locally from a separately obtained Treasury quote. */
export interface VntyBudgetQuoteInput extends VntyBudgetRequest {
  /** Current guarded fee-asset value of maxShares, in atomic units. */
  quotedVntyValue: bigint;
}
/** Quote and fixed caps to pass directly to any protocol *_with_budget method. */
export interface VntyBudgetQuote {
  /** Complete signed payment intent. Both caps must be funded before execution. */
  payment: {
    /** Expected protocol fee in atomic fee-asset units. */ fee_amount: bigint;
    /** Fixed temporary VNTY transfer. */ max_shares: bigint;
    /** Fixed temporary fee-asset transfer. */ max_fee_asset: bigint;
    /** Exclusive Unix execution deadline. */ deadline: bigint;
  };
  /** Fee-asset value of the selected VNTY at quotation time. */
  quotedVntyValue: bigint;
  /** Conservative VNTY value after tolerance, rounded down in fee-asset units. */
  minimumVntyValue: bigint;
  /** Expected cash portion before tolerance. Actual cash is capped by payment. */
  estimatedFeeAsset: bigint;
}
const I128_MAX = (1n << 127n) - 1n;
const U64_MAX = (1n << 64n) - 1n;
function validAmount(value: bigint): boolean {
  return typeof value === "bigint" && value >= 0n && value <= I128_MAX;
}
/** Validates preferences before the facade makes a network request. */
export function validateVntyBudgetRequest(request: VntyBudgetRequest): void {
  if (
    !validAmount(request.feeAmount) || request.feeAmount === 0n ||
    !validAmount(request.maxShares) || typeof request.deadline !== "bigint" ||
    request.deadline <= 0n || request.deadline > U64_MAX
  ) {
    throw new InvalidVntyPaymentBudgetError();
  }
  if (
    !Number.isInteger(request.vntyValueToleranceBps) ||
    request.vntyValueToleranceBps < 0 || request.vntyValueToleranceBps > 10_000
  ) {
    throw new InvalidVntyValueToleranceError();
  }
}
/**
 * Reserves cash against a decline in VNTY's quoted value, using bigint math.
 * For a fee of 10 and VNTY worth 8, 10% tolerance sets a 2.8 cash cap.
 * This is a spending budget, not an on-chain unit-price floor. Excess VNTY
 * value can cover the fee even beyond the tolerance; only the needed shares
 * are paid and redistributed; only appreciation is burned. Execution fails if the fee cannot be covered within both caps.
 */
export function calculateVntyPaymentBudget(
  input: VntyBudgetQuoteInput,
): VntyBudgetQuote {
  validateVntyBudgetRequest(input);
  if (
    !validAmount(input.quotedVntyValue) ||
    ((input.maxShares === 0n) !== (input.quotedVntyValue === 0n))
  ) {
    throw new InvalidVntyPaymentBudgetError();
  }
  const minimumVntyValue = input.quotedVntyValue *
    BigInt(10_000 - input.vntyValueToleranceBps) / 10_000n;
  const uncovered = (value: bigint): bigint =>
    value >= input.feeAmount ? 0n : input.feeAmount - value;
  return {
    payment: {
      fee_amount: input.feeAmount,
      max_shares: input.maxShares,
      max_fee_asset: uncovered(minimumVntyValue),
      deadline: input.deadline,
    } satisfies VntyPaymentBudgetArgs,
    quotedVntyValue: input.quotedVntyValue,
    minimumVntyValue,
    estimatedFeeAsset: uncovered(input.quotedVntyValue),
  };
}
