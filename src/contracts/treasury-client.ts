import {
  calculateVntyFeeLimit,
  validateVntyFeeRequest,
  type VntyFeeQuote,
  type VntyFeeRequest,
} from "@/contracts/vnty-fee.ts";
import {
  calculateVntyPurchaseBudget,
  validateVntyPurchaseRequest,
  type VntyPurchaseQuote,
  type VntyPurchaseRequest,
} from "@/contracts/purchase-budget.ts";
import {
  calculateVntyPaymentBudget,
  validateVntyBudgetRequest,
  type VntyBudgetQuote,
  type VntyBudgetRequest,
} from "@/contracts/payment-budget.ts";
import { type ClientOptions, ProtocolClient } from "@/contracts/client.ts";
import { Treasury } from "@/contracts/treasury/index.ts";
import { TreasurySpec } from "@/contracts/treasury/constants.ts";
import type { TreasuryMethods } from "@/contracts/types.ts";
/** SDK facade backed by the Colibri-generated treasury client. */
export class TreasuryClient extends ProtocolClient<TreasuryMethods> {
  /** Generated client with typed method helpers, errors, events and Core pipelines. */
  declare readonly contract: Treasury;
  /**
   * Quotes a fixed VNTY amount at guarded Treasury NAV and reserves cash for
   * the permitted VNTY value decline. Does not sign or submit a transaction.
   * Both caps must be available in the payer's wallet, even if refunded.
   */
  async quoteVntyPaymentBudget(
    request: VntyBudgetRequest,
  ): Promise<VntyBudgetQuote> {
    validateVntyBudgetRequest(request);
    const quotedVntyValue = await this.read("get_share_value_quote", {
      shares: request.maxShares,
    });
    return calculateVntyPaymentBudget({ ...request, quotedVntyValue });
  }

  /** Quotes a pure-VNTY fee with a rounded-up funding cap and no cash fallback. */
  async quoteVntyFee(request: VntyFeeRequest): Promise<VntyFeeQuote> {
    validateVntyFeeRequest(request);
    const quotedShares = await this.read("get_fee_shares_quote", {
      fee_credit: request.feeAmount,
    });
    return calculateVntyFeeLimit({ ...request, quotedShares });
  }

  /**
   * Quotes a whole Marketplace purchase, including seller proceeds and protocol
   * fees. Valuations are estimates; signed caps and the redemption floor govern execution.
   * The listing's price and fee must be supplied; this method never signs or submits.
   */
  async quoteVntyPurchaseBudget(
    request: VntyPurchaseRequest,
  ): Promise<VntyPurchaseQuote> {
    validateVntyPurchaseRequest(request);
    const [quotedFeeValue, quotedRedemptionValue] = await Promise.all([
      this.read("get_share_value_quote", { shares: request.maxShares }),
      this.read("get_redemption_value_quote", { shares: request.maxShares }),
    ]);
    return calculateVntyPurchaseBudget({
      ...request,
      quotedFeeValue,
      quotedRedemptionValue,
    });
  }

  /** Creates a client without issuing any network request. */
  constructor(options: ClientOptions) {
    super(
      options,
      TreasurySpec.entries.map((entry) => entry.toXdr("base64")),
      (args) => new Treasury(args),
    );
  }
}
