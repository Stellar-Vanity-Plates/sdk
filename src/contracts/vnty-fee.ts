import {
  InvalidVntyPaymentBudgetError,
  InvalidVntyValueToleranceError,
} from "@/errors.ts";
import { validateVntyBudgetRequest } from "@/contracts/payment-budget.ts";

/** Preferences for paying a protocol fee entirely in VNTY. */
export interface VntyFeeRequest {
  /** Positive protocol fee in fee-asset atomic units. */ feeAmount: bigint;
  /** Maximum permitted decline in VNTY value, in integer basis points below 10000. */
  vntyValueToleranceBps: number;
  /** Exclusive execution deadline in Unix seconds. */ deadline: bigint;
}
/** Rounded-up VNTY cap for Treasury.collect_fee_vnty; never authorizes cash. */
export interface VntyFeeQuote {
  /** Minimum gross VNTY at quotation time, before redistribution. */ quotedShares:
    bigint;
  /** Pass these arguments with payer to collect_fee_vnty. */
  payment: {
    /** Complete nominal fee. */ amount: bigint;
    /** Gross VNTY transfer cap; unused funding is refunded separately from cashback. */ max_shares:
      bigint;
    /** Exclusive Unix deadline. */ deadline: bigint;
  };
}
/** Validates preferences before fetching a pure-VNTY fee quote. */
export function validateVntyFeeRequest(request: VntyFeeRequest): void {
  validateVntyBudgetRequest({ ...request, maxShares: 0n });
  if (request.vntyValueToleranceBps === 10_000) {
    throw new InvalidVntyValueToleranceError();
  }
}
/** Applies value-decline tolerance to a gross VNTY quote with ceiling rounding. */
export function calculateVntyFeeLimit(
  request: VntyFeeRequest & { quotedShares: bigint },
): VntyFeeQuote {
  validateVntyFeeRequest(request);
  if (typeof request.quotedShares !== "bigint" || request.quotedShares <= 0n) {
    throw new InvalidVntyPaymentBudgetError();
  }
  const denominator = BigInt(10_000 - request.vntyValueToleranceBps);
  const maxShares = (request.quotedShares * 10_000n + denominator - 1n) /
    denominator;
  if (maxShares >= (1n << 127n)) throw new InvalidVntyPaymentBudgetError();
  return {
    quotedShares: request.quotedShares,
    payment: {
      amount: request.feeAmount,
      max_shares: maxShares,
      deadline: request.deadline,
    },
  };
}
