import { Prisma } from "@prisma/client";
import { getCurrentUser } from "@/lib/auth/permissions";
import { prisma } from "@/lib/prisma";
import { canExportReport, createCsv, isReportType, parseDateRange } from "@/lib/reporting";
import {
  getEmployeeFollowUpScope,
  getEmployeeLeadScope,
} from "@/lib/employee-scope";

const rowLimit = 5000;
const leadStatuses = [
  "RAW",
  "NEW",
  "ASSIGNED",
  "CONTACTED",
  "IN_PROGRESS",
  "PENDING",
  "APPROVED",
  "REJECTED",
  "ACTION_REQUIRED",
  "COMPLETED",
  "PAID",
] as const;

function statusCount(
  counts: Map<string, number>,
  status: string,
) {
  return String(counts.get(status) ?? 0);
}

function responseCsv(type: string, from: string | null, to: string | null, body: string) {
  const period = [from, to].filter(Boolean).join("-") || "all-time";
  return new Response(body, {
    headers: {
      "Cache-Control": "private, no-store, max-age=0",
      "Content-Disposition": `attachment; filename="digisathi-${type}-${period}.csv"`,
      "Content-Type": "text/csv; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return new Response("Authentication required.", { status: 401 });

  const url = new URL(request.url);
  const type = url.searchParams.get("type") ?? "";
  if (!isReportType(type)) {
    return new Response("Choose a supported report type.", { status: 400 });
  }
  if (!canExportReport(user.role, type)) {
    return new Response("This report is not available for your role.", { status: 403 });
  }

  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  const parsedRange = parseDateRange(from, to);
  if (!parsedRange.ok) return new Response(parsedRange.message, { status: 400 });
  const createdAt = parsedRange.from || parsedRange.toExclusive
    ? {
        ...(parsedRange.from ? { gte: parsedRange.from } : {}),
        ...(parsedRange.toExclusive ? { lt: parsedRange.toExclusive } : {}),
      }
    : undefined;
  const dateWhere = createdAt ? { createdAt } : {};

  if (type === "leads") {
    const scope = user.role === "ADMIN"
      ? {}
      : user.role === "EMPLOYEE"
        ? getEmployeeLeadScope(user.id)
        : { partnerUserId: user.id };
    const leads = await prisma.lead.findMany({
      where: { ...dateWhere, ...scope },
      select: {
        id: true,
        leadCode: true,
        productNameSnapshot: true,
        product: { select: { name: true } },
        partner: { select: { name: true } },
        assignedEmployee: { select: { name: true } },
        status: true,
        createdAt: true,
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: rowLimit + 1,
    });
    if (leads.length > rowLimit) {
      return new Response("The export exceeds 5,000 rows. Narrow the date range.", { status: 413 });
    }
    const rows = leads.map((lead) => [
      lead.leadCode ?? lead.id,
      lead.productNameSnapshot ?? lead.product.name,
      user.role === "PARTNER" ? "" : lead.partner.name,
      user.role === "EMPLOYEE" ? "" : lead.assignedEmployee?.name ?? "",
      lead.status,
      lead.createdAt.toISOString(),
    ]);
    return responseCsv(
      type,
      from,
      to,
      createCsv(["Lead ID", "Product", "Partner", "Assigned employee", "Status", "Submitted at"], rows),
    );
  }

  if (type === "commissions") {
    const scope = user.role === "PARTNER"
      ? { partnerUserId: user.id }
      : user.role === "EMPLOYEE"
        ? { lead: { is: getEmployeeLeadScope(user.id) } }
        : {};
    const commissions = await prisma.commission.findMany({
      where: { ...dateWhere, ...scope },
      select: {
        id: true,
        amount: true,
        status: true,
        createdAt: true,
        partner: { select: { name: true } },
        product: { select: { name: true } },
        lead: { select: { leadCode: true, id: true } },
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: rowLimit + 1,
    });
    if (commissions.length > rowLimit) {
      return new Response("The export exceeds 5,000 rows. Narrow the date range.", { status: 413 });
    }
    const rows = commissions.map((commission) => [
      commission.lead.leadCode ?? commission.lead.id,
      commission.product.name,
      user.role === "PARTNER" ? "" : commission.partner.name,
      commission.amount.toFixed(2),
      commission.status,
      commission.createdAt.toISOString(),
    ]);
    return responseCsv(
      type,
      from,
      to,
      createCsv(["Lead ID", "Product", "Partner", "Amount INR", "Status", "Recorded at"], rows),
    );
  }

  if (type === "payouts") {
    const scope = user.role === "PARTNER" ? { partnerUserId: user.id } : {};
    const requestDateFilter = parsedRange.from || parsedRange.toExclusive
      ? {
          requestedAt: {
            ...(parsedRange.from ? { gte: parsedRange.from } : {}),
            ...(parsedRange.toExclusive ? { lt: parsedRange.toExclusive } : {}),
          },
        }
      : {};
    const payouts = await prisma.payoutRequest.findMany({
      where: {
        ...requestDateFilter,
        ...scope,
      },
      select: {
        id: true,
        amount: true,
        paidAmount: true,
        status: true,
        method: true,
        requestedAt: true,
        partner: { select: { name: true } },
        _count: { select: { payments: true } },
      },
      orderBy: [{ requestedAt: "asc" }, { id: "asc" }],
      take: rowLimit + 1,
    });
    if (payouts.length > rowLimit) {
      return new Response("The export exceeds 5,000 rows. Narrow the date range.", { status: 413 });
    }
    const rows = payouts.map((payout) => [
      payout.id,
      user.role === "PARTNER" ? "" : payout.partner.name,
      payout.method,
      payout.amount.toFixed(2),
      payout.paidAmount.toFixed(2),
      payout.status,
      payout._count.payments,
      payout.requestedAt.toISOString(),
    ]);
    return responseCsv(
      type,
      from,
      to,
      createCsv(
        ["Request ID", "Partner", "Method", "Requested INR", "Paid INR", "Status", "Payment records", "Requested at"],
        rows,
      ),
    );
  }

  if (type === "payments") {
    const paymentScope = user.role === "PARTNER"
      ? { payoutRequest: { partnerUserId: user.id } }
      : {};
    const payments = await prisma.payoutPayment.findMany({
      where: { ...dateWhere, ...paymentScope },
      select: {
        id: true,
        payoutRequestId: true,
        amount: true,
        createdAt: true,
        payoutRequest: { select: { partner: { select: { name: true } } } },
        confirmedBy: { select: { name: true } },
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: rowLimit + 1,
    });
    if (payments.length > rowLimit) {
      return new Response("The export exceeds 5,000 rows. Narrow the date range.", { status: 413 });
    }
    const rows = payments.map((payment) => [
      payment.id,
      payment.payoutRequestId,
      user.role === "PARTNER" ? "" : payment.payoutRequest.partner.name,
      payment.amount.toFixed(2),
      user.role === "PARTNER" ? "" : payment.confirmedBy.name,
      payment.createdAt.toISOString(),
    ]);
    return responseCsv(
      type,
      from,
      to,
      createCsv(["Payment ID", "Request ID", "Partner", "Paid INR", "Confirmed by", "Paid at"], rows),
    );
  }

  if (type === "products") {
    const [products, leadGroups, commissionGroups] = await Promise.all([
      prisma.product.findMany({
        select: { id: true, name: true, category: true, active: true },
        orderBy: [{ name: "asc" }, { id: "asc" }],
        take: rowLimit + 1,
      }),
      prisma.lead.groupBy({
        by: ["productId", "status"],
        where: dateWhere,
        _count: { _all: true },
      }),
      prisma.commission.groupBy({
        by: ["productId"],
        where: dateWhere,
        _count: { _all: true },
        _sum: { amount: true },
      }),
    ]);
    if (products.length > rowLimit) {
      return new Response("The product export exceeds 5,000 rows.", { status: 413 });
    }
    const leadCounts = new Map<string, number>();
    for (const group of leadGroups) {
      leadCounts.set(group.productId, (leadCounts.get(group.productId) ?? 0) + group._count._all);
    }
    const commissions = new Map(commissionGroups.map((group) => [
      group.productId,
      { count: group._count._all, amount: group._sum.amount?.toFixed(2) ?? "0.00" },
    ]));
    return responseCsv(
      type,
      from,
      to,
      createCsv(
        ["Product", "Category", "Availability", "Leads", "Commissions", "Commission amount INR"],
        products.map((product) => {
          const commission = commissions.get(product.id);
          return [
            product.name,
            product.category,
            product.active ? "LIVE" : "HOLD",
            leadCounts.get(product.id) ?? 0,
            commission?.count ?? 0,
            commission?.amount ?? "0.00",
          ];
        }),
      ),
    );
  }

  if (type === "campaigns") {
    const campaigns = await prisma.campaign.findMany({
      select: {
        id: true,
        name: true,
        status: true,
        startsAt: true,
        endsAt: true,
        products: { select: { productId: true } },
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: rowLimit + 1,
    });
    if (campaigns.length > rowLimit) {
      return new Response("The campaign export exceeds 5,000 rows.", { status: 413 });
    }
    const productIds = [...new Set(campaigns.flatMap((campaign) =>
      campaign.products.map((item) => item.productId),
    ))];
    const [leadGroups, commissionGroups] = productIds.length
      ? await Promise.all([
          prisma.lead.groupBy({
            by: ["productId"],
            where: { ...dateWhere, productId: { in: productIds } },
            _count: { _all: true },
          }),
          prisma.commission.groupBy({
            by: ["productId"],
            where: { ...dateWhere, productId: { in: productIds } },
            _count: { _all: true },
            _sum: { amount: true },
          }),
        ])
      : [[], []];
    const leads = new Map(leadGroups.map((group) => [group.productId, group._count._all]));
    const commissions = new Map(commissionGroups.map((group) => [
      group.productId,
      { count: group._count._all, amount: group._sum.amount ?? new Prisma.Decimal(0) },
    ]));
    return responseCsv(
      type,
      from,
      to,
      createCsv(
        ["Campaign", "Status", "Start date", "End date", "Products", "Leads", "Commissions", "Commission amount INR"],
        campaigns.map((campaign) => {
          const productStats = campaign.products.map((item) => ({
            leads: leads.get(item.productId) ?? 0,
            commissions: commissions.get(item.productId),
          }));
          return [
            campaign.name,
            campaign.status,
            campaign.startsAt?.toISOString() ?? "",
            campaign.endsAt?.toISOString() ?? "",
            campaign.products.length,
            productStats.reduce((sum, stats) => sum + stats.leads, 0),
            productStats.reduce((sum, stats) => sum + (stats.commissions?.count ?? 0), 0),
            productStats.reduce((sum, stats) =>
              sum.plus(stats.commissions?.amount ?? new Prisma.Decimal(0)),
              new Prisma.Decimal(0),
            ).toFixed(2),
          ];
        }),
      ),
    );
  }

  if (user.role === "ADMIN") {
    const employees = await prisma.user.findMany({
      where: { role: "EMPLOYEE" },
      select: { id: true, name: true, lastLoginAt: true },
      orderBy: { name: "asc" },
      take: rowLimit + 1,
    });
    if (employees.length > rowLimit) {
      return new Response("The performance export exceeds 5,000 employees.", { status: 413 });
    }
    const employeeIds = employees.map((employee) => employee.id);
    const [leadGroups, followUpGroups, creditGroups] = employeeIds.length
      ? await Promise.all([
          prisma.lead.groupBy({
            by: ["assignedEmployeeId", "status"],
            where: { ...dateWhere, assignedEmployeeId: { in: employeeIds } },
            _count: { _all: true },
          }),
          prisma.followUp.groupBy({
            by: ["employeeId"],
            where: { ...dateWhere, employeeId: { in: employeeIds } },
            _count: { _all: true },
          }),
          prisma.walletTransaction.groupBy({
            by: ["actorId"],
            where: { ...dateWhere, actorId: { in: employeeIds }, type: "CREDIT" },
            _sum: { amount: true },
          }),
        ])
      : [[], [], []];
    const groupedLeads = new Map<string, Map<string, number>>();
    for (const group of leadGroups) {
      if (!group.assignedEmployeeId) continue;
      const byStatus = groupedLeads.get(group.assignedEmployeeId) ?? new Map<string, number>();
      byStatus.set(group.status, group._count._all);
      groupedLeads.set(group.assignedEmployeeId, byStatus);
    }
    const followUps = new Map(followUpGroups.map((group) => [group.employeeId, group._count._all]));
    const credits = new Map(creditGroups.map((group) => [group.actorId, group._sum.amount?.toFixed(2) ?? "0.00"]));
    const rows = employees.map((employee) => {
      const counts = groupedLeads.get(employee.id) ?? new Map<string, number>();
      const total = [...counts.values()].reduce((sum, count) => sum + count, 0);
      return [
        employee.name,
        total,
        ...leadStatuses.map((status) => statusCount(counts, status)),
        followUps.get(employee.id) ?? 0,
        credits.get(employee.id) ?? "0.00",
        employee.lastLoginAt?.toISOString() ?? "",
      ];
    });
    return responseCsv(
      type,
      from,
      to,
      createCsv(
        ["Employee", "Total leads", ...leadStatuses, "Follow-ups", "Credited INR", "Last login"],
        rows,
      ),
    );
  }

  const scope = user.role === "EMPLOYEE"
    ? getEmployeeLeadScope(user.id)
    : { partnerUserId: user.id };
  const [leadGroups, followUps, credits, debits, employee] = await Promise.all([
    prisma.lead.groupBy({
      by: ["status"],
      where: { ...dateWhere, ...scope },
      _count: { _all: true },
    }),
    user.role === "EMPLOYEE"
      ? prisma.followUp.count({
          where: { ...dateWhere, ...getEmployeeFollowUpScope(user.id) },
        })
      : Promise.resolve(0),
    user.role === "PARTNER"
      ? prisma.walletTransaction.aggregate({
          where: { ...dateWhere, partnerUserId: user.id, type: "CREDIT" },
          _sum: { amount: true },
        })
      : Promise.resolve(null),
    user.role === "PARTNER"
      ? prisma.walletTransaction.aggregate({
          where: { ...dateWhere, partnerUserId: user.id, type: "DEBIT" },
          _sum: { amount: true },
        })
      : Promise.resolve(null),
    user.role === "EMPLOYEE"
      ? prisma.user.findUnique({
          where: { id: user.id },
          select: { lastLoginAt: true },
        })
      : Promise.resolve(null),
  ]);
  const counts = new Map(leadGroups.map((group) => [group.status, group._count._all]));
  const totalLeads = [...counts.values()].reduce((sum, count) => sum + count, 0);
  const headers = [
    "Account",
    "Total leads",
    ...leadStatuses,
    "Follow-ups",
    "Wallet credited INR",
    "Wallet debited INR",
    ...(user.role === "EMPLOYEE" ? ["Last login"] : []),
  ];
  const row = [
    user.name,
    totalLeads,
    ...leadStatuses.map((status) => statusCount(counts, status)),
    followUps,
    credits?._sum.amount?.toFixed(2) ?? "0.00",
    debits?._sum.amount?.toFixed(2) ?? "0.00",
    ...(user.role === "EMPLOYEE" ? [employee?.lastLoginAt?.toISOString() ?? ""] : []),
  ];
  return responseCsv(
    type,
    from,
    to,
    createCsv(headers, [row]),
  );
}
