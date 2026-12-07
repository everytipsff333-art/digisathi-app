import { describe, expect, it } from "vitest";
import {
  canEmployeeUpdateLeadStatus,
  canMovePayoutStatus,
  getLeadCreditDecision,
} from "./workflows";

describe("workflow permission rules", () => {
  it("limits employee lead changes to non-terminal assigned work", () => {
    expect(canEmployeeUpdateLeadStatus("ASSIGNED", "CONTACTED")).toBe(true);
    expect(canEmployeeUpdateLeadStatus("IN_PROGRESS", "CONTACTED")).toBe(true);
    expect(canEmployeeUpdateLeadStatus("COMPLETED", "IN_PROGRESS")).toBe(false);
    expect(canEmployeeUpdateLeadStatus("ASSIGNED", "COMPLETED")).toBe(false);
  });

  it("allows only review transitions before a separate confirmed payment", () => {
    expect(canMovePayoutStatus("PENDING", "APPROVED")).toBe(true);
    expect(canMovePayoutStatus("APPROVED", "PAID")).toBe(false);
    expect(canMovePayoutStatus("APPROVED", "DEMO_COMPLETED")).toBe(false);
    expect(canMovePayoutStatus("REJECTED", "APPROVED")).toBe(false);
    expect(canMovePayoutStatus("PENDING", "DEMO_COMPLETED")).toBe(false);
  });

  it("requires a positive credit for approval and supports explicit Action Required skip", () => {
    expect(getLeadCreditDecision("APPROVED", "", false).valid).toBe(false);
    expect(getLeadCreditDecision("APPROVED", "0", false).valid).toBe(false);
    expect(getLeadCreditDecision("APPROVED", "125.50", false)).toMatchObject({
      valid: true,
      option: "REQUIRED",
    });
    expect(getLeadCreditDecision("ACTION_REQUIRED", "", false).valid).toBe(false);
    expect(getLeadCreditDecision("ACTION_REQUIRED", "", true)).toMatchObject({
      valid: true,
      amount: null,
      option: "SKIPPED",
    });
    expect(getLeadCreditDecision("ACTION_REQUIRED", "25", false)).toMatchObject({
      valid: true,
      option: "CREDITED",
    });
    expect(getLeadCreditDecision("ACTION_REQUIRED", "25", true).valid).toBe(false);
    expect(getLeadCreditDecision("REJECTED", "25", false)).toMatchObject({
      valid: true,
      amount: null,
      option: "NONE",
    });
  });
});
