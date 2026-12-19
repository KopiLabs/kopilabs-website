// Report charts. One series each, so one colour and no legend; every value is on hover, on focus and in a table.
import type { CSSProperties } from "react";

type Point = { label: string; value: number; tip?: string };

const TableView = ({ unit, data }: { unit: string; data: Point[] }) => (
  <details className="tview">
    <summary>Show as table</summary>
    <table className="tbl"><tbody>{data.map((d) => <tr key={d.tip ?? d.label}><td>{d.tip ?? d.label}</td><td>{d.value} {unit}</td></tr>)}</tbody></table>
  </details>
);

// Weekly line with a soft fill. The picture is SVG stretched to fit; the labels, dots and hover targets are HTML so they stay sharp.
// A number whose digits roll into place when the page opens. CSS only; screen readers get the plain value.
export function Roll({ value }: { value: string }) {
  return (
    <span className="roll" role="img" aria-label={value}>
      {Array.from(value).map((ch, i) => /\d/.test(ch)
        ? <span aria-hidden key={i} className="digit" style={{ "--n": Number(ch) + 10, "--i": i } as CSSProperties}><span>{"01234567890123456789".split("").map((n, j) => <span key={j}>{n}</span>)}</span></span>
        : <span aria-hidden key={i}>{ch}</span>)}
    </span>
  );
}

export function Trend({ title, what, note, unit, data }: { title: string; what: string; note?: string; unit: string; data: Point[] }) {
  const peak = Math.max(1, ...data.map((d) => d.value));
  const step = Math.pow(10, Math.floor(Math.log10(peak)));
  const max = Math.ceil(peak / step) * step + (Math.ceil(peak / step) * step) % 2; // tidy and even, so the half-way label is whole
  const x = (i: number) => ((i + 0.5) / data.length) * 100, y = (n: number) => 100 - (n / max) * 100;
  const line = data.map((d, i) => `${i ? "L" : "M"}${x(i)},${y(d.value)}`).join(" ");
  const every = Math.ceil(data.length / 8);
  const avg = Math.round(data.reduce((s, d) => s + d.value, 0) / Math.max(1, data.length));
  return (
    <section className="panel chart">
      <header><span>{title} <small className="what">({what})</small></span><span className="note">{note ? `${note} · ` : ""}about {avg} a week</span></header>
      <div className="trend">
        <div className="yaxis">{[max, max / 2, 0].map((n) => <span key={n} style={{ top: `${y(n)}%` }}>{Math.round(n)}</span>)}</div>
        <div className="area">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {[0, 50, 100].map((g) => <line key={g} className="grid" x1="0" x2="100" y1={g} y2={g} />)}
            <path className="fill" d={`${line} L${x(data.length - 1)},100 L${x(0)},100 Z`} />
            <path className="line" d={line} />
          </svg>
          {data.map((d, i) => (
            <div className="hit" key={d.tip ?? d.label} style={{ left: `${(i / data.length) * 100}%`, width: `${100 / data.length}%` }} tabIndex={0} aria-label={`${d.tip ?? d.label}: ${d.value} ${unit}`}>
              <span className={`dot${i === data.length - 1 ? " last" : ""}`} style={{ top: `${y(d.value)}%` }}>{i === data.length - 1 && <i>{d.value}</i>}</span>
              <span className="tip"><b>{d.value}</b> {unit}<br />{d.tip ?? d.label}</span>
              <em>{i % every === 0 ? d.label : ""}</em>
            </div>
          ))}
        </div>
      </div>
      <TableView unit={unit} data={data} />
    </section>
  );
}

// Day by hour grid: darker means busier, so empty times to fill stand out.
export function Heat({ title, what, note, unit, rows, cols, at }: { title: string; what: string; note?: string; unit: string; rows: string[]; cols: { key: number; label: string }[]; at: (row: string, col: number) => number }) {
  const max = Math.max(1, ...rows.flatMap((r) => cols.map((c) => at(r, c.key))));
  return (
    <section className="panel chart">
      <header><span>{title} <small className="what">({what})</small></span>{note && <span className="note">{note}</span>}</header>
      <div className="scroll">
        <table className="heat">
          <thead><tr><th />{cols.map((c) => <th key={c.key} scope="col">{c.label}</th>)}</tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r}><th scope="row">{r}</th>{cols.map((c, i) => {
              const n = at(r, c.key), share = n ? Math.round(12 + (n / max) * 88) : 0;
              return <td key={c.key} className={share > 55 ? "dark" : ""} style={{ "--i": i, ...(n && { background: `color-mix(in srgb, var(--c-mark, var(--teal)) ${share}%, #fff)` }) } as CSSProperties} title={`${r} ${c.label}: ${n} ${unit}`}>{n || ""}</td>;
            })}</tr>
          ))}</tbody>
        </table>
      </div>
      <p className="heatkey">Darker means busier. Blank squares are times with nothing booked.</p>
    </section>
  );
}

export function Bars({ title, what, data }: { title: string; what: string; data: Point[] }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <section className="panel chart">
      <header><span>{title} <small className="what">({what})</small></span></header>
      <ul className="hbars">
        {data.map((d) => (
          <li key={d.label}><span>{d.label}</span><span className="track"><i style={{ width: `${(d.value / max) * 100}%` }} /></span><b>{d.value}</b></li>
        ))}
      </ul>
    </section>
  );
}
