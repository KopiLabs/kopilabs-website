// Draws an invoice or receipt as an A4 PDF. Standard fonts only, so a name in another script (for example Chinese) cannot be
// drawn: each such letter is replaced with "?" rather than failing. The on-screen page and Print show every script.
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { METHODS, longDay, type DocData } from "./invoice-data";
import { money } from "./money";

const W = 595.28, H = 841.89, M = 48, RIGHT = W - M, BOTTOM = 70;
const INK = rgb(0.16, 0.1, 0.07), SOFT = rgb(0.42, 0.38, 0.35), LINE = rgb(0.87, 0.84, 0.8), TINT = rgb(0.965, 0.945, 0.925);
const TONE: Record<string, ReturnType<typeof rgb>> = { unpaid: rgb(0.62, 0.45, 0.04), paid: rgb(0.12, 0.42, 0.4), void: rgb(0.45, 0.45, 0.45) };

export async function invoicePdf(d: DocData): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const reg = await pdf.embedFont(StandardFonts.Helvetica), bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const ok = new Map<string, string>();
  const safe = (text: string) => [...text.replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/\u00A0/g, " ").replace(/\t/g, " ")]
    .map((ch) => {
      if (ch === "\n") return ch;
      let r = ok.get(ch);
      if (r === undefined) { try { reg.encodeText(ch); r = ch; } catch { r = "?"; } ok.set(ch, r); }
      return r;
    }).join("");
  const wrap = (text: string, font: PDFFont, size: number, width: number) => {
    const lines: string[] = [];
    for (const para of safe(text).split("\n")) {
      let line = "";
      for (const word of para.split(" ")) {
        let w = word;
        while (font.widthOfTextAtSize(w, size) > width) { // a single very long word
          let n = w.length; while (n > 1 && font.widthOfTextAtSize(w.slice(0, n), size) > width) n--;
          if (line) { lines.push(line); line = ""; }
          lines.push(w.slice(0, n)); w = w.slice(n);
        }
        const tryLine = line ? `${line} ${w}` : w;
        if (line && font.widthOfTextAtSize(tryLine, size) > width) { lines.push(line); line = w; } else line = tryLine;
      }
      lines.push(line);
    }
    return lines;
  };

  const isReceipt = d.kind === "receipt";
  let page: PDFPage = pdf.addPage([W, H]);
  let top = M; // distance from the top edge, so the code reads top to bottom
  const Y = (t: number) => H - t;
  const text = (s: string, x: number, t: number, size: number, o: { font?: PDFFont; color?: ReturnType<typeof rgb>; right?: boolean } = {}) => {
    const font = o.font ?? reg, str = safe(s);
    page.drawText(str, { x: o.right ? x - font.widthOfTextAtSize(str, size) : x, y: Y(t) - size, size, font, color: o.color ?? INK });
  };
  const rule = (t: number, color = LINE, thickness = 0.7) => page.drawLine({ start: { x: M, y: Y(t) }, end: { x: RIGHT, y: Y(t) }, thickness, color });
  const block = (lines: string[], x: number, t: number, size: number, o: { font?: PDFFont; color?: ReturnType<typeof rgb>; gap?: number } = {}) => {
    lines.forEach((l, n) => text(l, x, t + n * (size + (o.gap ?? 4)), size, o));
    return t + lines.length * (size + (o.gap ?? 4));
  };

  // header: the business on the left, the document on the right
  const bizLines = [d.business.address, d.business.phone, d.business.email, d.business.uen ? `UEN ${d.business.uen}` : ""].filter(Boolean)
    .flatMap((l) => wrap(l, reg, 9, 260));
  text(d.business.name, M, top, 18, { font: bold });
  const nameBottom = top + 18 + 8;
  const bottomOfBiz = block(bizLines, M, nameBottom, 9, { color: SOFT });
  text(isReceipt ? "RECEIPT" : "INVOICE", RIGHT, top, 22, { font: bold, right: true });
  text(d.number, RIGHT, top + 30, 11, { font: bold, right: true });
  const tone = isReceipt ? (d.balance > 0 ? "unpaid" : "paid") : d.status;
  text(isReceipt ? (d.balance > 0 ? "PART PAYMENT" : "PAID") : d.status === "unpaid" && d.paid > 0 ? "PARTLY PAID" : d.status.toUpperCase(), RIGHT, top + 48, 9, { font: bold, color: TONE[tone] ?? SOFT, right: true });
  if (isReceipt) text(`For invoice ${d.invoiceNumber}`, RIGHT, top + 62, 9, { color: SOFT, right: true });
  top = Math.max(bottomOfBiz, top + 78) + 14;
  rule(top); top += 18;

  // who it is for, and the dates
  const colB = M + 250, colC = M + 390;
  text("BILLED TO", M, top, 8, { font: bold, color: SOFT });
  const to = [d.customer.address && wrap(d.customer.address, reg, 10, 220), d.customer.phone, d.customer.email].flat().filter(Boolean) as string[];
  const toBottom = block([d.customer.name], M, top + 14, 11, { font: bold });
  const toEnd = block(to, M, toBottom + 1, 10, { color: SOFT });
  const meta: [string, string][] = [["Issued", longDay(d.issuedOn)]];
  if (isReceipt) { if (d.paidOn) meta.push(["Paid on", longDay(d.paidOn)]); }
  else meta.push(["Due", d.dueOn ? longDay(d.dueOn) : "On receipt"]);
  const meta2: [string, string][] = [];
  if (d.reference) meta2.push(["Reference", d.reference]);
  if (isReceipt && d.method) meta2.push(["Paid by", METHODS[d.method] ?? d.method]);
  else if (!isReceipt && d.status === "paid" && d.paidOn) meta2.push(["Paid on", longDay(d.paidOn)]);
  const metaBlock = (rows: [string, string][], x: number) => {
    let t = top;
    for (const [k, v] of rows) { text(k.toUpperCase(), x, t, 8, { font: bold, color: SOFT }); t = block(wrap(v, reg, 10, 135), x, t + 13, 10, {}) + 6; }
    return t;
  };
  const mEnd = Math.max(metaBlock(meta, colB), metaBlock(meta2, colC));
  top = Math.max(toEnd, mEnd) + 14;

  // the items
  const xQty = RIGHT - 190, xPrice = RIGHT - 95, xAmt = RIGHT;
  const head = () => {
    page.drawRectangle({ x: M, y: Y(top + 22), width: RIGHT - M, height: 22, color: TINT });
    text("DESCRIPTION", M + 8, top + 7, 8, { font: bold, color: SOFT });
    text("QTY", xQty, top + 7, 8, { font: bold, color: SOFT, right: true });
    text("PRICE", xPrice, top + 7, 8, { font: bold, color: SOFT, right: true });
    text("AMOUNT", xAmt - 8, top + 7, 8, { font: bold, color: SOFT, right: true });
    top += 22;
  };
  head();
  for (const it of d.items) {
    const lines = wrap(it.description, reg, 10, xQty - M - 70);
    const h = Math.max(lines.length * 14, 14) + 14;
    if (top + h > H - BOTTOM) { page = pdf.addPage([W, H]); top = M; head(); }
    block(lines, M + 8, top + 8, 10, { gap: 4 });
    text(String(it.quantity), xQty, top + 8, 10, { right: true });
    text(money(it.unit_price_cents), xPrice, top + 8, 10, { right: true });
    text(money(it.quantity * it.unit_price_cents), xAmt - 8, top + 8, 10, { right: true });
    top += h; rule(top);
  }
  top += 14;

  // totals
  const need = 120 + (isReceipt ? d.payments.length * 18 : 0);
  if (top + need > H - BOTTOM) { page = pdf.addPage([W, H]); top = M; }
  const row = (label: string, value: string, o: { strong?: boolean; color?: ReturnType<typeof rgb> } = {}) => {
    text(label, xPrice - 40, top, o.strong ? 11 : 10, { font: o.strong ? bold : reg, color: o.color ?? (o.strong ? INK : SOFT), right: true });
    text(value, xAmt - 8, top, o.strong ? 11 : 10, { font: o.strong ? bold : reg, color: o.color, right: true });
    top += o.strong ? 22 : 18;
  };
  if (d.discount > 0) { row("Subtotal", money(d.subtotal)); row("Discount", `-${money(d.discount)}`); }
  rule(top - 4, INK, 1);
  top += 6;
  if (isReceipt) {
    row("Invoice total", money(d.total));
    for (const p of d.payments) row(`Received ${longDay(p.paidOn)} by ${METHODS[p.method] ?? p.method}${p.reference ? ` (${p.reference})` : ""}`, money(p.amount), { color: TONE.paid });
    row("Total received", money(d.paid), { strong: true });
    if (d.balance > 0) row("Balance due", money(d.balance), { strong: true, color: TONE.unpaid });
    if (d.refunded > 0) row("Refunded to the customer", `-${money(d.refunded)}`);
  } else {
    row("Total", money(d.total), { strong: true });
    if (d.status === "paid") row("Paid in full", money(0), { color: TONE.paid });
    else if (d.status === "unpaid") {
      if (d.paid > 0) row("Paid so far", `-${money(d.paid)}`, { color: TONE.paid });
      row(d.paid > 0 ? "Balance due" : "Amount due", money(d.balance), { strong: true, color: TONE.unpaid });
    } else row("Void", "", { color: TONE.void });
    if (d.refunded > 0) row("Refunded to the customer", money(d.refunded));
  }
  top += 10;

  // a monthly payment plan, if there is one
  if (!isReceipt && d.plan.length > 0) {
    if (top + 30 + d.plan.length * 18 > H - BOTTOM) { page = pdf.addPage([W, H]); top = M; }
    text("PAYMENT PLAN", M, top, 8, { font: bold, color: SOFT });
    top += 16;
    for (const st of d.plan) {
      const state = st.state === "paid" ? "Paid" : st.state === "overdue" ? "Overdue" : st.state === "part" ? `${money(st.amount - st.covered)} left` : "";
      text(`${st.seq} of ${st.of}   due ${longDay(st.dueOn)}${state ? `   ${state}` : ""}`, M, top, 10, { color: st.state === "paid" ? TONE.paid : st.state === "overdue" ? TONE.unpaid : INK });
      text(money(st.amount), xAmt - 8, top, 10, { right: true });
      top += 18;
    }
    top += 10;
  }

  // notes, how to pay, terms
  const section = (title: string, body: string) => {
    if (!body.trim()) return;
    const lines = wrap(body, reg, 9, RIGHT - M);
    if (top + 24 + lines.length * 13 > H - BOTTOM) { page = pdf.addPage([W, H]); top = M; }
    text(title.toUpperCase(), M, top, 8, { font: bold, color: SOFT });
    top = block(lines, M, top + 14, 9, { gap: 4 }) + 10;
  };
  section("Note", d.notes);
  if (!isReceipt && d.status === "unpaid") {
    if (d.payQr) {
      // PayNow QR on the left, the words on the right
      const size = 96, n = d.payQr.length, cell = size / (n + 8);
      if (top + size + 20 > H - BOTTOM) { page = pdf.addPage([W, H]); top = M; }
      page.drawRectangle({ x: M, y: Y(top + size), width: size, height: size, color: rgb(1, 1, 1), borderColor: LINE, borderWidth: 0.7 });
      d.payQr.forEach((row, yy) => { for (const m of row.matchAll(/1+/g)) page.drawRectangle({ x: M + (m.index! + 4) * cell, y: Y(top + (yy + 5) * cell), width: m[0].length * cell, height: cell, color: rgb(0, 0, 0) }); });
      text("HOW TO PAY", M + size + 16, top + 4, 8, { font: bold, color: SOFT });
      let t = block(wrap(`Scan with any banking app to pay ${money(d.balance)} by PayNow. The amount and invoice number are filled in for you.`, bold, 10, RIGHT - M - size - 16), M + size + 16, top + 18, 10, { font: bold, gap: 4 }) + 6;
      if (d.payHow.trim()) t = block(wrap(d.payHow, reg, 9, RIGHT - M - size - 16), M + size + 16, t, 9, { color: SOFT, gap: 4 });
      top = Math.max(top + size, t) + 14;
    } else section("How to pay", d.payHow);
  }
  section("Terms", d.terms);
  if (d.closing.trim()) { top += 4; section("", d.closing); }

  // every page: the business and the page number, low on the page
  const pages = pdf.getPages();
  pages.forEach((p, n) => {
    p.drawLine({ start: { x: M, y: 52 }, end: { x: RIGHT, y: 52 }, thickness: 0.5, color: LINE });
    p.drawText(safe(`${d.business.name}  |  ${d.number}`), { x: M, y: 38, size: 8, font: reg, color: SOFT });
    const label = `Page ${n + 1} of ${pages.length}`;
    p.drawText(label, { x: RIGHT - reg.widthOfTextAtSize(label, 8), y: 38, size: 8, font: reg, color: SOFT });
  });
  pdf.setTitle(`${isReceipt ? "Receipt" : "Invoice"} ${d.number}`);
  pdf.setAuthor(safe(d.business.name));
  pdf.setCreator("Kopi Labs");
  return pdf.save();
}
