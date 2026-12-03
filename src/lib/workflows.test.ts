import { describe, expect, it } from "vitest";
import {
  canEmployeeUpdateLeadStatus,
  canMovePayoutStatus,
} from "./workflows";

describe("workflow permission rules", () => {
  it("limits employee lead changes to non-terminal assigned work", () => {
    expect(canEmployeeUpdateLeadStatus("ASSIGNED", "CONTACTED")).toBe(true);
    expect(canEmployeeUpdateLeadStatus("IN_PROGRESS", "CONTACTED")).toBe(true);
    expect(canEmployeeUpdateLeadStatus("COMPLETED", "IN_PROGRESS")).toBe(false);
    expect(canEmployeeUpdateLeadStatus("ASSIGNED", "COMPLETED")).toBe(false);
  });

  it("allows only valid demo payout review transitions", () => {
    expect(canMovePayoutStatus("PENDING", "APPROVED")).toBe(true);
    expect(canMovePayoutStatus("APPROVED", "DEMO_COMPLETED")).toBe(true);
    expect(canMovePayoutStatus("REJECTED", "APPROVED")).toBe(false);
    expect(canMovePayoutStatus("PENDING", "DEMO_COMPLETED")).toBe(false);
  });
});
