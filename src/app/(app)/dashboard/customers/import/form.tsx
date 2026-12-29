"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { importCustomers, type Choice, type ImportResult, type ImportRow, type Person } from "./actions";

// Reads CSV, or cells pasted straight from Excel / Google Sheets (tab separated). Quoted values may hold commas and line breaks.
function parse(text: string): string[][] {
  const t = text.replace(/^\uFEFF/, "");
  const head = t.split(/\r?\n/, 1)[0];
  const sep = head.includes("\t") ? "\t" : head.split(";").length > head.split(",").length ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (quoted) {
      if (c === '"' && t[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && !cell) quoted = true;
    else if (c === sep) { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (c !== "\r") cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}

function Side({ title, p, other, childWord }: { title: string; p: Person; other: Person; childWord: string | null }) {
  const line = (label: string, a: string, b: string) => (
    <div className={a && a.toLowerCase() === b.toLowerCase() ? "same" : ""}><dt>{label}</dt><dd>{a || "None"}</dd></div>
  );
  return (
    <div className="dside">
      <h4>{title}</h4>
      <dl>
        {line("Name", p.name, other.name)}
        {line("Phone", p.phone, other.phone)}
        {line("Email", p.email, other.email)}
        {childWord && line(childWord, p.children.join(", "), other.children.join(", "))}
      </dl>
    </div>
  );
}

type Key = keyof ImportRow;
export function ImportForm({ clientWord }: { clientWord: string | null }) {
  const FIELDS: [Key, string, RegExp][] = [
    ["name", "Name", /^(?!.*(student|child|kid)).*(name|parent|customer|client)/i],
    ["phone", "Phone", /phone|mobile|contact|hp|whatsapp|number/i],
    ["email", "Email", /e-?mail/i],
    ...(clientWord ? [["child", `${clientWord} name`, /student|child|kid/i] as [Key, string, RegExp]] : []),
    ["tags", "Tags", /tag|group|label|class/i],
  ];
  const [table, setTable] = useState<string[][]>([]);
  const [map, setMap] = useState<Partial<Record<Key, number>>>({});
  const [result, setResult] = useState<ImportResult | null>(null);
  const [busy, start] = useTransition();
  const [choices, setChoices] = useState<Record<number, Choice>>({});
  const [asking, setAsking] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const head = table[0] ?? [];
  useEffect(() => { if (asking) dialog.current?.showModal(); else dialog.current?.close(); }, [asking]);

  const load = (text: string) => {
    const t = parse(text);
    setResult(null);
    setChoices({});
    setTable(t.length > 1 ? t : []);
    const used = new Set<number>();
    const guess: Partial<Record<Key, number>> = {};
    for (const [key, , re] of FIELDS) {
      const i = (t[0] ?? []).findIndex((h, n) => !used.has(n) && re.test(h));
      if (i >= 0) { guess[key] = i; used.add(i); }
    }
    setMap(guess);
  };
  const rows = (): ImportRow[] => table.slice(1).map((r) => {
    const get = (k: Key) => (map[k] === undefined ? "" : (r[map[k]!] ?? ""));
    return { name: get("name"), phone: get("phone"), email: get("email"), child: get("child"), tags: get("tags") };
  });
  const run = (save: boolean, picked = choices) => start(async () => {
    const r = await importCustomers(rows(), save, picked);
    setResult(r);
    if (!save && r.maybes.length) setAsking(true); // look-alikes: ask before anything is saved
  });
  const answered = () => { setAsking(false); start(async () => setResult(await importCustomers(rows(), false, choices))); };
  const added = (r: ImportResult) => `${r.ready} ${r.ready === 1 ? "customer" : "customers"}`;
  const template = `Name,Phone,Email,${clientWord ? `${clientWord} name,` : ""}Tags\n`;

  if (result?.done)
    return (
      <div className="step">
        <h2>Added {added(result)}</h2>
        {result.error && <p className="alert">{result.error}</p>}
        <p className="note">They are all tagged &quot;{result.tag}&quot;, so you can find them again. {result.skipped.length} rows were skipped.</p>
        <a className="btn primary" href={`/dashboard/customers?tag=${encodeURIComponent(result.tag!)}`}>See them</a>
      </div>
    );

  return (
    <>
      <div className="step">
        <h2><i>1</i> Add your spreadsheet</h2>
        <p className="note">In Excel or Google Sheets, save the sheet as CSV. The first row must be the headings. Or copy the cells and paste them below.</p>
        <label className="impdrop">
          <input type="file" accept=".csv,.tsv,.txt,text/csv" onChange={async (e) => load((await e.target.files?.[0]?.text()) ?? "")} />
          <b>Choose a CSV file</b><span className="note">up to 500 rows at a time</span>
        </label>
        <textarea className="input paste" rows={3} placeholder="...or paste cells here, headings included" aria-label="Paste rows" onChange={(e) => load(e.target.value)} />
        <a className="note" href={`data:text/csv;charset=utf-8,${encodeURIComponent(template)}`} download="customers-template.csv">Download an empty template</a>
      </div>

      {table.length > 1 && (
        <div className="step">
          <h2><i>2</i> Match your columns</h2>
          <p className="note">{table.length - 1} rows found. We guessed; change any that are wrong.</p>
          <div className="matchgrid">
            {FIELDS.map(([key, label]) => (
              <label className="field" key={key}>
                <span>{label}</span>
                <select className="input" value={map[key] ?? ""} onChange={(e) => { setResult(null); setMap({ ...map, [key]: e.target.value === "" ? undefined : Number(e.target.value) }); }}>
                  <option value="">Not in my sheet</option>
                  {head.map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}
                </select>
                <em>{map[key] === undefined ? "" : table.slice(1, 4).map((r) => r[map[key]!]).filter(Boolean).join(", ")}</em>
              </label>
            ))}
          </div>
          <button className="btn primary" type="button" disabled={busy || map.name === undefined} onClick={() => run(false)}>{busy ? <><i className="kopi" />Checking...</> : "Check the rows"}</button>
          {map.name === undefined && <p className="note">Pick which column is the name.</p>}
        </div>
      )}

      {result && (
        <div className="step">
          <h2><i>3</i> Check, then import</h2>
          {result.error && <p className="alert" role="alert">{result.error}</p>}
          <p><b>{result.ready}</b> new {result.ready === 1 ? "customer" : "customers"}{result.children ? ` · ${result.children} ${clientWord?.toLowerCase() ?? "extra"} name${result.children === 1 ? "" : "s"} to add` : ""} · <b>{result.skipped.length}</b> skipped</p>
          {result.skipped.length > 0 && (
            <ul className="skips">
              {result.skipped.slice(0, 50).map((s) => <li key={s.line}><span>Row {s.line}</span><b>{s.who}</b><span>{s.why}</span></li>)}
              {result.skipped.length > 50 && <li><span>and {result.skipped.length - 50} more</span></li>}
            </ul>
          )}
          {result.maybes.length > 0 && (
            <p><button className="btn" type="button" onClick={() => setAsking(true)}>Review {result.maybes.length} possible {result.maybes.length === 1 ? "duplicate" : "duplicates"}</button></p>
          )}
          <button className="btn primary" type="button" disabled={busy || (!result.ready && !result.children)} onClick={() => run(true)}>
            {busy ? <><i className="kopi" />Importing...</> : result.ready ? `Import ${added(result)}` : "Save changes"}
          </button>
          <p className="note">Nothing is sent to anyone, and no one is marked as agreeing to marketing.</p>
        </div>
      )}

      <dialog ref={dialog} className="dupes" onClose={() => setAsking(false)} aria-labelledby="dupes-h">
        <h3 id="dupes-h">Are these the same people?</h3>
        <p className="note">These rows look like someone you already have. Nothing is saved until you press Import.</p>
        <div className="dupelist">
          {result?.maybes.map((m) => {
            const pick = choices[m.line] ?? "skip";
            const option = (value: Choice, label: string) => (
              <label className={pick === value ? "on" : ""}>
                <input type="radio" name={`d${m.line}`} checked={pick === value} onChange={() => setChoices({ ...choices, [m.line]: value })} /> {label}
              </label>
            );
            return (
              <article key={m.line}>
                <p><span className="tag amber">{m.why}</span> <span className="note">Row {m.line} of your file</span></p>
                <div className="dsides">
                  <Side title="Already saved" p={m.theirs} other={m.yours} childWord={clientWord} />
                  <Side title="In your file" p={m.yours} other={m.theirs} childWord={clientWord} />
                </div>
                <div className="picks">
                  {option("skip", "Same person, skip")}
                  {m.newChildren.length > 0 && clientWord && option("kids", `Same person, add ${m.newChildren.join(", ")}`)}
                  {option("add", "Different person, add")}
                </div>
                {pick === "add" && m.why.includes("phone") && <p className="note warnline">Two customers with one number can confuse the bot about who is booking.</p>}
              </article>
            );
          })}
        </div>
        <div className="dupefoot"><button className="btn primary" type="button" onClick={answered}>Done</button></div>
      </dialog>
    </>
  );
}
