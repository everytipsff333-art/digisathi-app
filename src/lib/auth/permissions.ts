import { getServerSession } from "next-auth";
import { redirect, unstable_rethrow } from "next/navigation";
import { authOptions } from "@/auth";
import { hasRole, type Role } from "@/lib/auth/roles";
import { prisma } from "@/lib/prisma";
import { logServerError } from "@/lib/server-error";

export async function getCurrentUser() {
  let session;
  try {
    session = await getServerSession(authOptions);
  } catch (error) {
    unstable_rethrow(error);
    logServerError("auth.get-session", error);
    throw error;
  }
  const userId = session?.user?.id;

  if (!userId) {
    return null;
  }

  return prisma.user.findFirst({
    where: { id: userId, status: "ACTIVE" },
    select: { id: true, name: true, email: true, role: true },
  });
}

export async function requireRole(allowedRoles: readonly Role[]) {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/login");
  }

  if (!hasRole(user.role, allowedRoles)) {
    redirect("/unauthorized");
  }

  return user;
}
