import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { FormSubmitButton } from "@/components/panels/form-submit-button";
import { submitSharedReferral } from "@/app/referral-actions";
import { prisma } from "@/lib/prisma";
import { hashReferralToken } from "@/lib/referral-links";

export const metadata: Metadata = {
  title: "Product referral",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function PublicReferralPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const [{ token }, query] = await Promise.all([params, searchParams]);
  const tokenHash = hashReferralToken(token);
  if (!tokenHash) notFound();

  const referralLink = await prisma.referralLink.findFirst({
    where: {
      tokenHash,
      consumedAt: null,
      leadId: null,
      expiresAt: { gt: new Date() },
      partner: { status: "ACTIVE" },
      product: { active: true },
    },
    select: {
      product: {
        select: {
          name: true,
          category: true,
          description: true,
          imageUrl: true,
          termsAndConditions: true,
        },
      },
    },
  });
  if (!referralLink) notFound();

  const product = referralLink.product;

  return (
    <main className="public-referral-page">
      <article className="public-referral-card">
        <p className="eyebrow">DIGISATHI · PRODUCT REFERRAL</p>
        <h1>{product.name}</h1>
        <p className="public-referral-category">{product.category}</p>
        {product.imageUrl ? (
          <Image
            alt={`${product.name} product`}
            className="public-referral-image"
            height={460}
            loading="lazy"
            referrerPolicy="no-referrer"
            unoptimized
            src={product.imageUrl}
            width={680}
          />
        ) : null}
        <p>{product.description || "A product referral shared through DigiSathi."}</p>
        <dl className="public-referral-details">
          {product.termsAndConditions ? <div><dt>Terms and conditions</dt><dd>{product.termsAndConditions}</dd></div> : null}
        </dl>

        <div className="notice-banner" role="note">
          Demo only: do not enter real personal information. This referral is
          not an application and is not sent to a lender, bank, insurer, or
          investment provider.
        </div>
        {query.error ? <p className="notice-banner" data-kind="error" role="alert">{query.error}</p> : null}

        <form action={submitSharedReferral} className="public-referral-form">
          <input name="token" type="hidden" value={token} />
          <label className="field-label">
            Your full name
            <input autoComplete="name" className="form-control" maxLength={120} minLength={2} name="customerName" required />
          </label>
          <label className="field-label">
            Mobile number
            <input autoComplete="tel-national" className="form-control" inputMode="numeric" maxLength={10} minLength={10} name="customerPhone" pattern="[6-9][0-9]{9}" required type="tel" />
          </label>
          <div className="form-grid two-columns">
            <label className="field-label">
              State
              <input autoComplete="address-level1" className="form-control" maxLength={80} minLength={2} name="customerState" required />
            </label>
            <label className="field-label">
              District
              <input autoComplete="address-level2" className="form-control" maxLength={80} minLength={2} name="customerDistrict" required />
            </label>
          </div>
          <label className="field-label">
            PIN code
            <input autoComplete="postal-code" className="form-control" inputMode="numeric" maxLength={6} minLength={6} name="customerPinCode" pattern="[0-9]{6}" required />
          </label>
          <label className="check-option">
            <input name="customerConsent" required type="checkbox" />
            I consent to DigiSathi storing these details for this demo referral.
          </label>
          <FormSubmitButton>Submit referral</FormSubmitButton>
        </form>
        <p className="helper-text">
          This single-use link expires after seven days. Submitted personal
          fields are encrypted at rest.
        </p>
      </article>
    </main>
  );
}
