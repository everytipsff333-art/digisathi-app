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

export const adminSections = {
  employees: {
    description: "Sample staff accounts and their workspace access.",
    rows: [
      {
        title: "Demo Employee A",
        detail: "Partner support · 8 assigned partners",
        status: "Active",
      },
      {
        title: "Demo Employee B",
        detail: "Lead review · 4 open follow-ups",
        status: "Active",
      },
    ],
  },
  partners: {
    description: "Illustrative partner profiles and onboarding progress.",
    rows: [
      {
        title: "Demo Partner A",
        detail: "Registration submitted · profile review",
        status: "In review",
      },
      {
        title: "Demo Partner B",
        detail: "Sample profile · onboarding complete",
        status: "Approved",
      },
    ],
  },
  products: {
    description: "Demo catalog entries; none are connected to providers.",
    rows: [
      {
        title: "Credit cards",
        detail: "Sample product category",
        status: "Not connected",
      },
      {
        title: "Personal loans",
        detail: "Sample product category",
        status: "Not connected",
      },
      {
        title: "Insurance",
        detail: "Sample product category",
        status: "Not connected",
      },
    ],
  },
  campaigns: {
    description: "Campaign examples for previewing the admin workspace.",
    rows: [
      {
        title: "Spring referral drive",
        detail: "Illustrative campaign · reward rules not configured",
        status: "Draft",
      },
      {
        title: "New partner onboarding",
        detail: "Illustrative campaign · no live offers",
        status: "Draft",
      },
    ],
  },
  reports: {
    description: "Sample platform summaries with no connected live data.",
    rows: [
      {
        title: "Partner activity summary",
        detail: "18 illustrative profiles · current demo period",
        status: "Sample",
      },
      {
        title: "Referral pipeline",
        detail: "42 illustrative leads · no provider submissions",
        status: "Sample",
      },
    ],
  },
} satisfies Record<string, { description: string; rows: DemoRow[] }>;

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

export const employeeSections = {
  partners: {
    description: "Sample profiles assigned to this employee workspace.",
    rows: [
      {
        title: "Demo Partner B",
        detail: "Sample registration · profile incomplete",
        status: "In review",
      },
      {
        title: "Demo Partner C",
        detail: "Sample profile · assistance requested",
        status: "Approved",
      },
    ],
  },
  leads: {
    description: "Illustrative referrals requiring a sample review.",
    rows: [
      {
        title: "Demo lead 014",
        detail: "Sample personal loan referral",
        status: "In review",
      },
      {
        title: "Demo lead 019",
        detail: "Sample credit card referral",
        status: "Submitted",
      },
    ],
  },
  performance: {
    description: "Demo-only activity indicators for this employee account.",
    rows: [
      {
        title: "Partner follow-ups",
        detail: "12 assigned partners · illustrative count",
        status: "Sample",
      },
      {
        title: "Lead reviews",
        detail: "7 leads to review · sample workflow only",
        status: "Sample",
      },
    ],
  },
} satisfies Record<string, { description: string; rows: DemoRow[] }>;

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

export const partnerSections = {
  referrals: {
    description: "Fictional referral records and their sample statuses.",
    rows: partnerDemo.rows,
  },
  campaigns: {
    description: "Campaign examples; eligibility and rewards are not active.",
    rows: [
      {
        title: "Demo referral campaign",
        detail: "Sample credit card campaign · no live offers",
        status: "Available",
      },
      {
        title: "Partner welcome campaign",
        detail: "Illustrative onboarding campaign",
        status: "Preview",
      },
    ],
  },
  commissions: {
    description: "Commission values are not configured in this demo.",
    rows: [
      {
        title: "Commission balance",
        detail: "Rates are not configured",
        status: "Demo only",
      },
    ],
  },
  payouts: {
    description: "No payment provider or payout workflow is connected.",
    rows: [
      {
        title: "Payout requests",
        detail: "No requests can be submitted or paid in demo mode",
        status: "Unavailable",
      },
    ],
  },
} satisfies Record<string, { description: string; rows: DemoRow[] }>;
