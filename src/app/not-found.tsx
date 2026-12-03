import Link from "next/link";

export default function NotFound() {
  return (
    <main className="access-card">
      <span className="eyebrow">404 · Page not found</span>
      <h1>This workspace page does not exist.</h1>
      <p>Check the address or return to your role-based overview.</p>
      <Link className="primary-button" href="/">Return to DigiSathi</Link>
    </main>
  );
}
