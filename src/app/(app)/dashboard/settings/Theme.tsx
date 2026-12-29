import { Head } from "./head";
import { TINTS } from "@/lib/calendar";
import { THEMES, lookVars, readLook } from "@/lib/calendar-look";
import { saveLook } from "../look-actions";
import { Submit } from "../../Busy";
// One theme for the whole dashboard. Every button saves straight away, and this page changes with it.
export function Theme({ raw, owner, session }: { raw: unknown; owner: boolean; session: string }) {
  const look = readLook(raw);
  const block = (t: (typeof TINTS)[number]) => (look.blocks === "solid" ? { background: t.so, borderColor: t.so } : { background: t.bg, borderColor: t.bd });
  return (
    <>
      <Head sign="theme" title="Theme" line="One look for the whole dashboard. Everyone in your business sees it." />
      {!owner ? <p className="note">Your business uses {look.theme === "own" ? "its own colour" : THEMES[look.theme].name}. Only the owner can change this.</p> : (
        <div className="look-set">
          <form action={saveLook} className="looks" role="group" aria-label="Theme">
            {(Object.keys(THEMES) as (keyof typeof THEMES)[]).map((id) => (
              <Submit name="theme" value={id} key={id} aria-pressed={look.theme === id} style={lookVars({ theme: id, color: look.color })}>
                <span className="look-pic" aria-hidden><i className={look.pattern && id !== "plain" ? "tiled" : undefined} /><span>{TINTS.slice(0, 3).map((t) => <em key={t.bd} style={block(t)} />)}</span></span>{THEMES[id].name}
              </Submit>
            ))}
          </form>
          <form action={saveLook} className="look-row" key={look.color}>
            <input type="hidden" name="theme" value="own" />
            <div><b>Your own colour</b><p>Like your logo or shopfront</p></div>
            <span className="look-own">
              <input type="color" name="color" defaultValue={look.color} aria-label="Your own colour" />
              <Submit className="btn" aria-pressed={look.theme === "own"}>{look.theme === "own" ? "Update" : "Use it"}</Submit>
            </span>
          </form>
          <form action={saveLook} className="look-row" role="group" aria-label={`${session} blocks in the calendar`}>
            <div><b>{session} blocks</b><p>How each one is coloured in the calendar</p></div>
            <span className="pills"><Submit name="blocks" value="solid" aria-pressed={look.blocks === "solid"}>Bold</Submit><Submit name="blocks" value="soft" aria-pressed={look.blocks === "soft"}>Soft</Submit></span>
          </form>
          <form action={saveLook} className="look-row" role="group" aria-label="Tile pattern">
            <div><b>Tile pattern</b><p>On the coloured header</p></div>
            <span className="pills"><Submit name="pattern" value="on" aria-pressed={look.pattern}>On</Submit><Submit name="pattern" value="off" aria-pressed={!look.pattern}>Off</Submit></span>
          </form>
        </div>
      )}
    </>
  );
}
