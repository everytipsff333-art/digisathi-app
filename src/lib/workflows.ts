import { Prisma } from "@prisma/client";

const employeeEditableLeadStatuses = new Set([
  "NEW",
  "ASSIGNED",
  "CONTACTED",
  "IN_PROGRESS",
]);

export function canEmployeeUpdateLeadStatus(current: string, next: string) {
  return (
    employeeEditableLeadStatuses.has(current) &&
    (next === "CONTACTED" || next === "IN_PROGRESS")
  );
}

export function canMovePayoutStatus(current: string, next: string) {
  return current === "PENDING" && (next === "APPROVED" || next === "REJECTED");
}

const moneyAmountPattern = /^\d{1,7}(\.\d{1,2})?$/;

export function getLeadCreditDecision(
  status: string,
  amountText: string,
  skipBalance: boolean,
) {
  if (status !== "APPROVED" && status !== "ACTION_REQUIRED") {
    return {
      valid: true as const,
      amount: null,
      option: "NONE" as const,
    };
  }

  if (status === "ACTION_REQUIRED" && skipBalance) {
    return amountText === ""
      ? { valid: true as const, amount: null, option: "SKIPPED" as const }
      : { valid: false as const, amount: null, option: "SKIPPED" as const };
  }
  if (
    (status === "APPROVED" && amountText === "") ||
    (status === "ACTION_REQUIRED" && amountText === "") ||
    !moneyAmountPattern.test(amountText)
  ) {
    return { valid: false as const, amount: null, option: "INVALID" as const };
  }

  const amount = new Prisma.Decimal(amountText);
  if (!amount.greaterThan(0) || amount.greaterThan(1000000)) {
    return { valid: false as const, amount: null, option: "INVALID" as const };
  }
  return {
    valid: true as const,
    amount,
    option: status === "APPROVED" ? "REQUIRED" as const : "CREDITED" as const,
  };
}
