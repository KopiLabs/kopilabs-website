"use client";
// Shown when a dashboard page can't load its data. Better than an empty calendar that looks like "nothing booked".
export default function DashboardError() {
  return (
    <main className="auth">
      <section className="auth-card" role="alert">
        <h1>This page didn&apos;t load</h1>
        <p className="sub">Your bookings are safe. Check your connection, then try again.</p>
        <button className="btn primary block" type="button" onClick={() => window.location.reload()}>Try again</button>
      </section>
    </main>
  );
}
