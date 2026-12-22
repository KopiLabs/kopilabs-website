// Is the platform working? For a free uptime monitor to watch (it emails when this stops answering 200): checks the database answers
// and that the scheduled jobs (reminders, booking invoices, the bot's timers) are running. Answers 503 on a real problem, 200 otherwise
// (a "warn", such as the bot not being set up yet, is shown but is still 200). Only job names and codes come back: no customer data.
import { NextResponse } from "next/server";
import { rpc } from "@/lib/db";

export const dynamic = "force-dynamic";

type Problem = { level: "fail" | "warn"; code: string; job?: string };
type Health = { status: "ok" | "warn" | "fail"; checked_at: string; problems: Problem[] };
const HEADERS = { "Cache-Control": "no-store" };

export async function GET() {
  try {
    const h = await rpc<Health>("platform_health");
    const problems = (h.problems ?? []).map(({ level, code, job }) => ({ level, code, ...(job ? { job } : {}) }));
    return NextResponse.json({ status: h.status, checked_at: h.checked_at, problems }, { status: h.status === "fail" ? 503 : 200, headers: HEADERS });
  } catch {
    return NextResponse.json({ status: "fail", checked_at: new Date().toISOString(), problems: [{ level: "fail", code: "database_unreachable" }] }, { status: 503, headers: HEADERS });
  }
}
