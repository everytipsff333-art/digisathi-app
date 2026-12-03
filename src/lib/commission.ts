import { Prisma } from "@prisma/client";

export function calculateDemoCommission(configuredAmount: Prisma.Decimal | number) {
  const amount = new Prisma.Decimal(configuredAmount);
  if (!amount.isFinite() || amount.isNegative()) {
    throw new RangeError("Commission amount must be a finite non-negative value.");
  }
  return amount.toDecimalPlaces(2);
}

export function shouldCreateDemoCommission(
  status: string,
  configuredAmount: Prisma.Decimal | number,
) {
  return status === "COMPLETED" && calculateDemoCommission(configuredAmount).greaterThan(0);
}
