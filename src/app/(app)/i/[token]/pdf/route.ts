// The PDF behind a customer's private invoice link (the invoice, or with ?type=receipt its receipt). Same rules as the page.
import { publicDocs } from "@/lib/public-doc";
import { invoicePdf } from "@/lib/invoice-pdf";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const docs = await publicDocs(token);
  const doc = docs && (new URL(req.url).searchParams.get("type") === "receipt" ? docs.receipt : docs.invoice);
  if (!doc) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  const bytes = await invoicePdf(doc);
  return new Response(Buffer.from(bytes), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${doc.number}.pdf"`, "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer" },
  });
}
