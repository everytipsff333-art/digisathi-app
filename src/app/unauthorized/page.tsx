import Link from "next/link";

export default function UnauthorizedPage() {
  return (
    <main className="access-card">
      <span className="eyebrow">Access restricted</span>
      <h1>This workspace is not available to your account.</h1>
      <p>
        Your signed-in role does not have permission to open this area. If you
        think this is a mistake, contact your platform administrator.
      </p>
      <Link className="primary-button" href="/">
        Go to my workspace
      </Link>
    </main>
  );
}
