export default function Loading() {
  return (
    <main aria-busy="true" aria-live="polite" className="loading-state">
      <span className="loading-spinner" />
      <p>Loading your DigiSathi workspace...</p>
    </main>
  );
}
