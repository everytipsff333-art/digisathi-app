import { Prisma } from "@prisma/client";
import { describe, expect, it } from "vitest";
import {
  allocatePaymentAcrossCommissions,
  calculateWalletTotals,
  isSamePayoutRequest,
  isWithdrawalAmountAllowed,
} from "./wallet";
import { calculateDemoCommission } from "./commission";

const decimal = (value: string) => new Prisma.Decimal(value);

describe("financial calculations", () => {
  it("derives available funds after debits and unpaid request reservations", () => {
    const totals = calculateWalletTotals({
      credited: decimal("250.00"),
      debited: decimal("35.50"),
      reservations: [
        { amount: decimal("80.00"), paidAmount: decimal("20.00") },
        { amount: decimal("30.00"), paidAmount: decimal("30.00") },
      ],
      pendingCommissions: decimal("12.50"),
    });

    expect(totals.balance.toFixed(2)).toBe("214.50");
    expect(totals.reserved.toFixed(2)).toBe("60.00");
    expect(totals.available.toFixed(2)).toBe("154.50");
    expect(totals.pendingCommissions.toFixed(2)).toBe("12.50");
  });

  it("allows only positive withdrawal amounts within available funds", () => {
    expect(isWithdrawalAmountAllowed(decimal("20.00"), decimal("20.00"))).toBe(true);
    expect(isWithdrawalAmountAllowed(decimal("20.01"), decimal("20.00"))).toBe(false);
    expect(isWithdrawalAmountAllowed(decimal("0.00"), decimal("20.00"))).toBe(false);
    expect(isWithdrawalAmountAllowed(decimal("1.00"), decimal("-1.00"))).toBe(false);
  });

  it("recognizes idempotent withdrawals only when all payout details match", () => {
    const request = {
      amount: decimal("25.00"),
      method: "BANK" as const,
      upiId: null,
      accountHolderName: "A. Partner",
      bankName: "Example Bank",
      accountNumber: "1234567890",
      ifscCode: "EXAM0001234",
    };
    expect(isSamePayoutRequest(request, { ...request, amount: decimal("25.00") })).toBe(true);
    expect(isSamePayoutRequest(request, { ...request, accountNumber: "0987654321" })).toBe(false);
    expect(isSamePayoutRequest(request, { ...request, amount: decimal("25.01") })).toBe(false);
    const upiRequest = {
      amount: decimal("25.00"),
      method: "UPI" as const,
      upiId: "partner@upi",
      accountHolderName: null,
      bankName: null,
      accountNumber: null,
      ifscCode: null,
    };
    expect(isSamePayoutRequest(upiRequest, { ...upiRequest })).toBe(true);
    expect(isSamePayoutRequest(upiRequest, { ...upiRequest, upiId: "other@upi" })).toBe(false);
  });

  it("allocates partial payments in order without exceeding commission balances", () => {
    const result = allocatePaymentAcrossCommissions(decimal("85.00"), [
      { commissionId: "c1", leadId: "l1", amount: decimal("50.00"), allocated: decimal("20.00") },
      { commissionId: "c2", leadId: "l2", amount: decimal("60.00"), allocated: decimal("0.00") },
    ]);

    expect(result.allocations.map(({ commissionId, amount }) => [commissionId, amount.toFixed(2)])).toEqual([
      ["c1", "30.00"],
      ["c2", "55.00"],
    ]);
    expect(result.unallocated.toFixed(2)).toBe("0.00");
  });

  it("rejects allocation beyond credited commission value and rounds configured commission", () => {
    const result = allocatePaymentAcrossCommissions(decimal("70.00"), [
      { commissionId: "c1", leadId: "l1", amount: decimal("50.00"), allocated: decimal("0.00") },
    ]);
    expect(result.unallocated.toFixed(2)).toBe("20.00");
    expect(calculateDemoCommission(decimal("12.345")).toFixed(2)).toBe("12.35");
    expect(() => calculateDemoCommission(decimal("-1.00"))).toThrow(RangeError);
  });
});
