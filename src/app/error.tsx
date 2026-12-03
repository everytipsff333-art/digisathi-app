"use client";

export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="access-card">
      <span className="eyebrow">Something went wrong</span>
      <h1>This page could not be loaded.</h1>
      <p>Please retry. If the problem continues, contact the platform administrator.</p>
      <button className="primary-button" onClick={reset} type="button">
        Try again
      </button>
    </main>
  );
}
