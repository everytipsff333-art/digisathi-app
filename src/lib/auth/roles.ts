export const roles = ["ADMIN", "EMPLOYEE", "PARTNER"] as const;

export type Role = (typeof roles)[number];

export function hasRole(
  currentRole: string | null | undefined,
  allowedRoles: readonly Role[],
): currentRole is Role {
  return allowedRoles.some((role) => role === currentRole);
}
