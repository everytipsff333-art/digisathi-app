import { Prisma, type PrismaClient } from "@prisma/client";

type WalletReader = Pick<
  Prisma.TransactionClient,
  "walletTransaction" | "payoutRequest" | "commission"
>;

export function calculateWalletTotals({
  credited,
  debited,
  reservations,
  pendingCommissions,
}: {
  credited: Prisma.Decimal;
  debited: Prisma.Decimal;
  reservations: readonly { amount: Prisma.Decimal; paidAmount: Prisma.Decimal }[];
  pendingCommissions: Prisma.Decimal;
}) {
  const reserved = reservations.reduce(
    (total, payout) => total.plus(payout.amount.minus(payout.paidAmount)),
    new Prisma.Decimal(0),
  );
  const balance = credited.minus(debited);
  return {
    credited,
    debited,
    reserved,
    balance,
    available: balance.minus(reserved),
    pendingCommissions,
  };
}

export function isWithdrawalAmountAllowed(
  amount: Prisma.Decimal,
  available: Prisma.Decimal,
) {
  return amount.greaterThan(0) && amount.lessThanOrEqualTo(available);
}

type PayoutRequestDetails = {
  amount: Prisma.Decimal;
  method: "UPI" | "BANK";
  upiId: string | null;
  accountHolderName: string | null;
  bankName: string | null;
  accountNumber: string | null;
  ifscCode: string | null;
};

export function isSamePayoutRequest(
  existing: PayoutRequestDetails,
  requested: PayoutRequestDetails,
) {
  if (!existing.amount.equals(requested.amount) || existing.method !== requested.method) {
    return false;
  }
  if (requested.method === "UPI") {
    return existing.upiId === requested.upiId;
  }
  return existing.accountHolderName === requested.accountHolderName &&
    existing.bankName === requested.bankName &&
    existing.accountNumber === requested.accountNumber &&
    existing.ifscCode === requested.ifscCode;
}

export function allocatePaymentAcrossCommissions(
  paymentAmount: Prisma.Decimal,
  commissions: readonly {
    commissionId: string;
    leadId: string;
    amount: Prisma.Decimal;
    allocated: Prisma.Decimal;
  }[],
) {
  let remaining = paymentAmount;
  const allocations: { commissionId: string; leadId: string; amount: Prisma.Decimal }[] = [];
  for (const commission of commissions) {
    if (!remaining.greaterThan(0)) break;
    const outstanding = commission.amount.minus(commission.allocated);
    if (!outstanding.greaterThan(0)) continue;
    const amount = Prisma.Decimal.min(outstanding, remaining);
    allocations.push({ commissionId: commission.commissionId, leadId: commission.leadId, amount });
    remaining = remaining.minus(amount);
  }
  return { allocations, unallocated: remaining };
}

export async function getWalletSummary(
  tx: WalletReader | PrismaClient,
  partnerUserId: string,
) {
  const [credits, debits, payouts, pendingCommissions] = await Promise.all([
    tx.walletTransaction.aggregate({
      where: { partnerUserId, type: "CREDIT" },
      _sum: { amount: true },
    }),
    tx.walletTransaction.aggregate({
      where: { partnerUserId, type: "DEBIT" },
      _sum: { amount: true },
    }),
    tx.payoutRequest.findMany({
      where: {
        partnerUserId,
        status: { in: ["PENDING", "APPROVED", "PARTIALLY_PAID"] },
      },
      select: { amount: true, paidAmount: true },
    }),
    tx.commission.aggregate({
      where: { partnerUserId, status: "PENDING" },
      _sum: { amount: true },
    }),
  ]);
  const credited = credits._sum.amount ?? new Prisma.Decimal(0);
  const debited = debits._sum.amount ?? new Prisma.Decimal(0);
  return calculateWalletTotals({
    credited,
    debited,
    reservations: payouts,
    pendingCommissions: pendingCommissions._sum.amount ?? new Prisma.Decimal(0),
  });
}
