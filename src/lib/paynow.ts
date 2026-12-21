// The PayNow QR on an unpaid invoice: the standard Singapore payload (EMVCo merchant QR with the SG.PAYNOW account), so a customer
// scans it in any banking app and the amount and invoice number are filled in. The money goes straight to the business's own
// PayNow; Kopi Labs never holds it. Nothing here talks to a bank.
import QRCode from "qrcode";

const tlv = (id: string, value: string) => `${id}${String(value.length).padStart(2, "0")}${value}`;

// CRC-16/CCITT-FALSE over the whole payload including the "6304" that introduces the checksum
export function crc16(text: string): string {
  let crc = 0xffff;
  for (let i = 0; i < text.length; i++) {
    crc ^= text.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

export type Proxy = { type: "0" | "2"; value: string }; // 0 = mobile number, 2 = UEN

// What the business typed: a Singapore mobile number (8 digits starting with 8 or 9, with or without +65) or a UEN
export function paynowProxy(raw: string): Proxy | null {
  const s = raw.replace(/[\s-]/g, "").toUpperCase();
  const mobile = /^(?:\+?65)?([89]\d{7})$/.exec(s);
  if (mobile) return { type: "0", value: `+65${mobile[1]}` };
  if (/^(\d{8}[A-Z]|\d{9}[A-Z]|[RST]\d{2}[A-Z]{2}\d{4}[A-Z])$/.test(s)) return { type: "2", value: s };
  return null;
}

const ascii = (s: string, max: number) => s.replace(/[^\x20-\x7e]/g, "").trim().slice(0, max) || "Business";

export function paynowPayload(o: { proxy: Proxy; amountCents: number; name: string; reference: string }): string {
  const body =
    tlv("00", "01") + tlv("01", "12") +
    tlv("26", tlv("00", "SG.PAYNOW") + tlv("01", o.proxy.type) + tlv("02", o.proxy.value) + tlv("03", "0")) + // 03 = 0: the amount cannot be changed
    tlv("52", "0000") + tlv("53", "702") + tlv("54", (o.amountCents / 100).toFixed(2)) + tlv("58", "SG") +
    tlv("59", ascii(o.name, 25)) + tlv("60", "Singapore") + tlv("62", tlv("01", ascii(o.reference, 25)));
  return `${body}6304${crc16(`${body}6304`)}`;
}

// The QR as rows of "0" and "1", easy to send to the page and to the PDF
export function qrRows(text: string): string[] {
  const { modules } = QRCode.create(text, { errorCorrectionLevel: "M" });
  const rows: string[] = [];
  for (let y = 0; y < modules.size; y++) rows.push(Array.from({ length: modules.size }, (_, x) => (modules.data[y * modules.size + x] ? "1" : "0")).join(""));
  return rows;
}
