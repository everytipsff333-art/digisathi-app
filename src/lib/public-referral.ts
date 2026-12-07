import { z } from "zod";

export const publicReferralSchema = z.object({
  token: z.string().regex(/^[a-f0-9]{64}$/),
  customerName: z.string().trim().min(2).max(120),
  customerPhone: z.string().trim().regex(/^[6-9]\d{9}$/),
  customerState: z.string().trim().min(2).max(80),
  customerDistrict: z.string().trim().min(2).max(80),
  customerPinCode: z.string().trim().regex(/^\d{6}$/),
  customerConsent: z.literal("on"),
});
