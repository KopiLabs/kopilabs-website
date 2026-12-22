// A customer's private invoice link: opens the current invoice (and its receipt once paid) with no login. The long random code is the key.
// Switched off when the invoice is voided or the business makes a new link. Never indexed, never cached.
import { publicDocs } from "@/lib/public-doc";
import { statusLabel } from "@/lib/invoice-data";
import { InvoiceDoc } from "../../dashboard/invoices/[id]/InvoiceDoc";
import { PrintButton } from "../../dashboard/invoices/[id]/PrintButton";

export const dynamic = "force-dynamic";
export const metadata = { title: "Invoice", robots: { index: false, follow: false }, referrer: "no-referrer" as const };

export default async function InvoiceLink({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ view?: string }> }) {
  const [{ token }, { view }] = await Promise.all([params, searchParams]);
  const docs = await publicDocs(token);
  if (!docs) {
    return (
      <main style={{ maxWidth: 480, margin: "15vh auto", padding: "0 20px", textAlign: "center" }}>
        <h1 style={{ fontSize: 20 }}>This link is not working</h1>
        <p className="note">The invoice may have been replaced or cancelled. Please contact the business for a new link.</p>
      </main>
    );
  }
  const { invoice, receipt } = docs;
  const showReceipt = view === "receipt" && receipt, d = showReceipt ? receipt : invoice;
  const [label, tone] = showReceipt ? (d.balance > 0 ? ["Part payment", "amber"] : ["Paid", "teal"]) : statusLabel(d.status, d.paid, d.refunded);
  const base = `/i/${token}`;
  return (
    <main style={{ padding: "24px 16px 48px", display: "grid", gap: 16 }}>
      {receipt && (
        <nav className="invtabs" aria-label="Document">
          <a className={!showReceipt ? "on" : ""} href={base}>Invoice {invoice.invoiceNumber}</a>
          <a className={showReceipt ? "on" : ""} href={`${base}?view=receipt`}>Receipt {receipt.number}</a>
        </nav>
      )}
      <div style={{ maxWidth: 780, width: "100%", margin: "0 auto", display: "flex", gap: 8, justifyContent: "flex-end" }}>
        <a className="btn" href={`${base}/pdf${showReceipt ? "?type=receipt" : ""}`}>Download PDF</a>
        <PrintButton />
      </div>
      <InvoiceDoc d={d} isReceipt={!!showReceipt} label={label} tone={tone} />
    </main>
  );
}
