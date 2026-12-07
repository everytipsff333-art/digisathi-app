import type { Role } from "@/lib/auth/roles";

export const reportTypes = [
  "leads",
  "commissions",
  "payouts",
  "payments",
  "performance",
  "products",
  "campaigns",
] as const;

export type ReportType = (typeof reportTypes)[number];

export function isReportType(value: string): value is ReportType {
  return reportTypes.some((type) => type === value);
}

export function canExportReport(role: Role, type: ReportType) {
  if ((type === "payouts" || type === "payments") && role === "EMPLOYEE") {
    return false;
  }
  if ((type === "products" || type === "campaigns") && role !== "ADMIN") {
    return false;
  }
  return true;
}

export type ParsedDateRange =
  | { ok: true; from?: Date; toExclusive?: Date }
  | { ok: false; message: string };

function parseDate(value: string | null) {
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value
    ? undefined
    : date;
}

export function parseDateRange(fromValue: string | null, toValue: string | null): ParsedDateRange {
  const from = parseDate(fromValue);
  const to = parseDate(toValue);
  if (from === undefined || to === undefined) {
    return { ok: false, message: "Use valid dates in YYYY-MM-DD format." };
  }
  const toExclusive = to ? new Date(to.getTime() + 24 * 60 * 60 * 1000) : undefined;
  if (from && toExclusive && from >= toExclusive) {
    return { ok: false, message: "The start date must be on or before the end date." };
  }
  return { ok: true, ...(from ? { from } : {}), ...(toExclusive ? { toExclusive } : {}) };
}

export function csvCell(value: unknown) {
  const text = value === null || value === undefined ? "" : String(value);
  const safe = /^[\s\uFEFF]*[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function createCsv(headers: readonly string[], rows: readonly (readonly unknown[])[]) {
  const records = [
    headers.map(csvCell).join(","),
    ...rows.map((row) => row.map(csvCell).join(",")),
  ];
  return `\uFEFF${records.join("\r\n")}\r\n`;
}
