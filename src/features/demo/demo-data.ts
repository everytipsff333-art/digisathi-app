import type { DemoMetric, DemoRow } from "@/components/panels/demo-dashboard";

export const adminDemo = {
  metrics: [
    { label: "Partner profiles", value: "18", note: "Illustrative records" },
    { label: "Demo leads", value: "42", note: "Not sent to providers" },
    { label: "Active campaigns", value: "3", note: "Sample campaigns" },
    { label: "Payout requests", value: "0", note: "No payment processing" },
  ] satisfies DemoMetric[],
  rows: [
    {
      title: "Demo Partner A",
      detail: "Sample registration · today",
      status: "In review",
    },
    {
      title: "Sample credit card lead",
      detail: "Illustrative lead · no provider connection",
      status: "Approved",
    },
    {
      title: "Demo campaign",
      detail: "Sample target · dates and rewards not configured",
      status: "Draft",
    },
  ] satisfies DemoRow[],
};

export const employeeDemo = {
  metrics: [
    { label: "Assigned partners", value: "12", note: "Illustrative records" },
    { label: "Leads to review", value: "7", note: "Sample workflow only" },
    { label: "KYC follow-ups", value: "4", note: "No KYC provider connected" },
    { label: "This month", value: "26", note: "Illustrative lead count" },
  ] satisfies DemoMetric[],
  rows: [
    {
      title: "Demo Partner B",
      detail: "Sample registration · profile incomplete",
      status: "In review",
    },
    {
      title: "Demo lead 014",
      detail: "Sample personal loan referral",
      status: "In review",
    },
    {
      title: "Demo Partner C",
      detail: "Sample profile · assistance requested",
      status: "Approved",
    },
  ] satisfies DemoRow[],
};

export const partnerDemo = {
  metrics: [
    { label: "Submitted referrals", value: "8", note: "Illustrative records" },
    { label: "In progress", value: "3", note: "Sample statuses" },
    { label: "Campaigns", value: "2", note: "Demo eligibility only" },
    { label: "Commission balance", value: "—", note: "Rates not configured" },
  ] satisfies DemoMetric[],
  rows: [
    {
      title: "Demo Customer A",
      detail: "Sample credit card referral",
      status: "In review",
    },
    {
      title: "Demo Customer B",
      detail: "Sample bank account referral",
      status: "Approved",
    },
    {
      title: "Demo Customer C",
      detail: "Sample insurance referral",
      status: "Submitted",
    },
  ] satisfies DemoRow[],
};
