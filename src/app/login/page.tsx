import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/permissions";
import { SignInForm } from "@/components/auth/sign-in-form";

export const metadata: Metadata = {
  title: "Sign in",
};

export default async function LoginPage() {
  const user = await getCurrentUser();

  if (user) {
    redirect(`/${user.role.toLowerCase()}`);
  }

  return (
    <main className="login-page">
      <div className="login-layout">
        <section className="login-intro" aria-label="About DigiSathi">
          <div className="brand-lockup">
            <div className="brand-mark" aria-hidden="true">
              DS
            </div>
            <div>
              <div className="brand-name">DigiSathi</div>
              <div className="brand-caption">Partner platform</div>
            </div>
          </div>
          <div className="intro-copy">
            <span className="eyebrow" style={{ color: "#f0d48e" }}>
              A clearer way to grow together
            </span>
            <h1>Good partnerships start with trust.</h1>
            <p>
              A considered workspace for partners and teams to manage financial
              product referrals.
            </p>
          </div>
        </section>

        <section className="login-content">
          <div className="eyebrow">Welcome back</div>
          <h2>Sign in to DigiSathi</h2>
          <p className="subtle-copy">
            Use a local demo account created by the seed command.
          </p>
          <SignInForm />
          <div className="demo-note">
            <strong>Demo environment only.</strong> Sample accounts and
            dashboard figures are not connected to a provider, customer, or
            payment service.
          </div>
        </section>
      </div>
    </main>
  );
}
