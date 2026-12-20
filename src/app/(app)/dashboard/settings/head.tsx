// The top of every settings screen: a sign, the name, one line on what it is for, and the main button if there is one.
import type { ReactNode } from "react";

const SIGNS = {
  business: "M4 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16M16 9h2a2 2 0 0 1 2 2v10M3 21h18M8 7h4M8 11h4M8 15h4",
  theme: "M12 3a9 9 0 1 0 0 18c1.1 0 1.7-.8 1.7-1.7 0-1.3-1.2-1.6-1.2-2.8 0-1 .8-1.7 1.8-1.7H17a4 4 0 0 0 4-4c0-4.3-4-7.800-9-7.800ZM7.5 11h.01M10 7h.01M15 7.5h.01",
  rules: "M9 4h6v3H9zM9 5.500H6a1 1 0 0 0-1 1V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V6.500a1 1 0 0 0-1-1h-3M8.500 13l2.500 2.500 4.500-4.500",
  services: "M20 12.500 12.500 20a2 2 0 0 1-2.800 0L4 14.300V4h10.300L20 9.700a2 2 0 0 1 0 2.800ZM8.500 8.500h.01",
  team: "M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7ZM3 20c0-3.300 2.700-5.500 6-5.500s6 2.200 6 5.500M16 4.500a3.500 3.500 0 0 1 0 6.500M18 15c1.800.800 3 2.500 3 5",
  hours: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 7v5l3.500 2",
  bot: "M12 8V4M8 4h8M5 8h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2ZM9 13v1M15 13v1",
  privacy: "M12 3 4.500 6v6c0 4.500 3.200 7.500 7.500 9 4.300-1.500 7.500-4.500 7.500-9V6L12 3ZM9 12l2 2 4-4",
  fields: "M4 6h16M4 12h10M4 18h7M18 15v6M15 18h6",
  activity: "M3 12h4l3-8 4 16 3-8h4",
};

export function Head({ sign, title, line, action }: { sign: keyof typeof SIGNS | (string & {}); title: string; line: ReactNode; action?: ReactNode }) {
  return (
    <header className="sechead">
      <span className="botico" aria-hidden>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={SIGNS[sign as keyof typeof SIGNS]} /></svg>
      </span>
      <div><h2>{title}</h2><p>{line}</p></div>
      {action}
    </header>
  );
}
