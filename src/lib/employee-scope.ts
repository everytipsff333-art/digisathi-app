export function getEmployeeLeadScope(employeeUserId: string) {
  return {
    assignedEmployeeId: employeeUserId,
    partner: {
      is: {
        partnerAssignments: {
          some: { employeeUserId },
        },
      },
    },
  };
}

export function getEmployeeFollowUpScope(employeeUserId: string) {
  return {
    employeeId: employeeUserId,
    lead: { is: getEmployeeLeadScope(employeeUserId) },
  };
}
