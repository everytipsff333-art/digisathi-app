import { describe, expect, it } from "vitest";
import {
  getEmployeeFollowUpScope,
  getEmployeeLeadScope,
} from "./employee-scope";

describe("employee record scopes", () => {
  it("limits leads to the employee and currently assigned partners", () => {
    expect(getEmployeeLeadScope("employee-1")).toEqual({
      assignedEmployeeId: "employee-1",
      partner: {
        is: {
          partnerAssignments: {
            some: { employeeUserId: "employee-1" },
          },
        },
      },
    });
  });

  it("limits follow-ups to the same currently assigned lead scope", () => {
    expect(getEmployeeFollowUpScope("employee-1")).toEqual({
      employeeId: "employee-1",
      lead: { is: getEmployeeLeadScope("employee-1") },
    });
  });
});
