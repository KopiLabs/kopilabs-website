// The frame every Settings screen sits in: the title, setup progress until it is finished, the side menu, and one panel.
// Customer fields and Activity log have their own addresses, so they use this too and keep the menu on screen.
import type { ReactNode } from "react";
import type { Hub, vocab, Workspace } from "@/lib/hub";
import { Shell } from "../Shell";

const PAGES = [
  { id: "business", label: "Business" }, { id: "theme", label: "Theme" }, { id: "rules", label: "Booking rules" }, { id: "services", label: "Services" },
  { id: "team", label: "Team" }, { id: "hours", label: "Working hours" }, { id: "bot", label: "Bot and FAQ" }, { id: "privacy", label: "Privacy and data" },
  { id: "fields", label: "Customer fields" }, { id: "activity", label: "Activity log" },
];
const link = (id: string) => (id === "fields" || id === "activity" ? `/dashboard/settings/${id}` : `/dashboard/settings?s=${id}`);
export const pagesFor = (w: Workspace) => PAGES.map((p) => (p.id === "team" && w.type === "solo" ? { ...p, label: "You" } : p));

// steps: the setup steps only. A screen that isn't in the list is never "to do".
export function SettingsFrame({ hub, v, at, steps, wide, children }: {
  hub: Extract<Hub, { workspace: Workspace }>; v: ReturnType<typeof vocab>; at: string; steps: { id: string; done: boolean }[]; wide?: boolean; children: ReactNode;
}) {
  const finished = steps.filter((x) => x.done).length, ready = finished === steps.length;
  return (
    <Shell hub={hub} v={v} active="settings">
      <div className="top"><h1>Settings</h1></div>
      <div className="content">
        <div className={`setwrap${wide ? " wide" : ""}`}>
          {!ready && (
            <div className="setprog">
              <div><b>Set up your business</b><span>{finished} of {steps.length} done</span></div>
              <div className="pbar" role="progressbar" aria-label="Setup progress" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={finished}><i style={{ width: `${(finished / steps.length) * 100}%` }} /></div>
            </div>
          )}
          <nav className="setnav" aria-label="Settings sections">
            {pagesFor(hub.workspace).map((x) => {
              const step = steps.find((s) => s.id === x.id);
              return (
                <a key={x.id} href={link(x.id)} className={x.id === at ? "on" : ""} aria-current={x.id === at ? "page" : undefined}>
                  {x.label}
                  {!ready && step && (step.done ? <span className="sdone" role="img" aria-label="Done">✓</span> : <span className="todo">To do</span>)}
                </a>
              );
            })}
          </nav>
          <section className="panel setbody">{children}</section>
        </div>
      </div>
    </Shell>
  );
}
