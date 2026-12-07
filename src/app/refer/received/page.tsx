import Link from "next/link";

export default function ReferralReceivedPage() {
  return (
    <main className="public-referral-page">
      <article className="public-referral-card">
        <p className="eyebrow">DIGISATHI · DEMO REFERRAL</p>
        <h1>Referral received</h1>
        <p>
          Your details were saved securely for this demo. No application or
          information was sent to a financial product provider.
        </p>
        <Link className="small-button" href="/">Return to DigiSathi</Link>
      </article>
    </main>
  );
}
