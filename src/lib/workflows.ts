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
  return (
    (current === "PENDING" && (next === "APPROVED" || next === "REJECTED")) ||
    (current === "APPROVED" &&
      (next === "REJECTED" || next === "DEMO_COMPLETED"))
  );
}
