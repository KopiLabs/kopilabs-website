// The PayNow QR as a crisp SVG (it prints sharply at any size). `rows` is the matrix, one string of 0 and 1 per row.
export function PayQr({ rows, label }: { rows: string[]; label: string }) {
  const n = rows.length, q = 4; // 4 modules of white around it, as QR scanners expect
  let d = "";
  rows.forEach((row, y) => { for (const m of row.matchAll(/1+/g)) d += `M${m.index! + q} ${y + q}h${m[0].length}v1h-${m[0].length}z`; });
  return (
    <svg className="payqr" viewBox={`0 0 ${n + 2 * q} ${n + 2 * q}`} role="img" aria-label={label} shapeRendering="crispEdges">
      <rect width={n + 2 * q} height={n + 2 * q} fill="#fff" /><path d={d} fill="#000" />
    </svg>
  );
}
