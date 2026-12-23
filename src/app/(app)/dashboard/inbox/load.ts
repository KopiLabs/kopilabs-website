// Server only. The Inbox's chats for the business the signed-in person has open (getHub): who is with the team (staff_threads), what was said
// (messages), the customer and their child, and the child's next lesson. Everything runs as that person, so the database's row
// rules decide what comes back (owner, admin and front desk can read all of it; page.tsx keeps tutors out).
import { addDays, ASKED, ymdIn, type Workspace } from "@/lib/hub";
import { supabaseServer } from "@/lib/supabase";
import { DAY, keepDaysOf, MESSAGES_SAVED, stateOf, YOU, type Chat, type Msg } from "./shape";

type Thread = {
  contact_id: string; status: "bot" | "staff"; reason: string; handed_off_at: string | null; chat_began_at: string | null; assigned_to: string | null;
  closed_at: string | null; closed_by: string | null; handover_at: string | null; handover_by: string | null; keep_open: boolean;
  contact: { name: string; channel: string | null } | null;
};
type Said = { contact_id: string; direction: "in" | "out"; body: string; created_at: string };
type Lesson = {
  start_at: string; student_name: string; student_contact_id: string | null; parent_contact_id: string | null;
  service: { name: string } | null; provider: { name: string } | null;
};

const sec = (iso: string) => Math.floor(Date.parse(iso) / 1000);
const plain = (s: string) => s.replace(/,\s*/g, " ").trim(); // the page splits the lesson line on ", "

// "Today 5 pm", "Tomorrow 10:30 am", "Sat 10 am", or "Sat 9 Jan 10 am" further ahead, in the business's own time zone.
function whenOf(iso: string, tz: string, now: Date) {
  const d = new Date(iso), day = ymdIn(tz, d), today = ymdIn(tz, now);
  const time = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit", hour12: true }).format(d)
    .replace(/:00(?=\D)/, "").replace(/\s*([AP])M$/i, (_, x: string) => ` ${x.toLowerCase()}m`);
  if (day === today) return `Today ${time}`;
  if (day === addDays(today, 1)) return `Tomorrow ${time}`;
  const weekday = new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "short" }).format(d);
  if (Date.parse(day) - Date.parse(today) < 7 * DAY * 1000) return `${weekday} ${time}`;
  return `${weekday} ${new Intl.DateTimeFormat("en-GB", { timeZone: tz, day: "numeric", month: "short" }).format(d)} ${time}`;
}

// messagesHere: the customers' messages are saved here (else they reach staff on Telegram; MESSAGES_SAVED)
export async function loadInbox(w: Workspace, me: string): Promise<{ chats: Chat[]; keepDays: number; waiting: number; messagesHere: boolean }> {
  const db = await supabaseServer();
  const { data: ws } = await db.from("workspaces").select("settings").eq("id", w.id).single();
  const settings = ws?.settings as { inbox_keep_days?: unknown; inbox_replies?: unknown } | null;
  const keepDays = keepDaysOf(settings?.inbox_keep_days), messagesHere = MESSAGES_SAVED && settings?.inbox_replies === true;
  const shownFrom = new Date(Date.now() - keepDays * DAY * 1000).toISOString();

  const { data, error } = await db.from("staff_threads")
    .select("contact_id,status,reason,handed_off_at,chat_began_at,assigned_to,closed_at,closed_by,handover_at,handover_by,keep_open,contact:contacts(name,channel)")
    .eq("workspace_id", w.id).or(`status.eq.staff,and(status.eq.bot,closed_at.gte.${shownFrom})`);
  if (error) throw new Error("The Inbox didn't load"); // never show a failed load as "no chats"
  const threads = ((data ?? []) as unknown as Thread[]).filter((t) => t.handed_off_at);
  if (!threads.length) return { chats: [], keepDays, waiting: 0, messagesHere };
  const ids = threads.map((t) => t.contact_id);
  const began = (t: Thread) => t.chat_began_at ?? t.handed_off_at!; // a reopened chat began before its handover (Reopen)
  const from = threads.map(began).sort()[0];

  const [said, kids, tutors] = await Promise.all([
    db.from("messages").select("contact_id,direction,body,created_at").eq("workspace_id", w.id).in("contact_id", ids)
      .gte("created_at", from).order("created_at", { ascending: false }).limit(5000), // the newest, if there are ever more
    db.from("contacts").select("id,name,parent_id").eq("workspace_id", w.id).eq("kind", "student").in("parent_id", ids).order("name"),
    db.from("providers").select("user_id,name").eq("workspace_id", w.id).not("user_id", "is", null),
  ]);
  if (said.error || kids.error) throw new Error("The Inbox didn't load");
  const lines = ((said.data ?? []) as Said[]).reverse(); // oldest first
  const children = (kids.data ?? []) as { id: string; name: string; parent_id: string }[];
  const kidIds = children.map((k) => k.id);
  const lessons = await db.from("bookings")
    .select("start_at,student_name,student_contact_id,parent_contact_id,service:services(name),provider:providers(name)")
    .eq("workspace_id", w.id).eq("status", "confirmed").gte("start_at", new Date().toISOString())
    .or([`parent_contact_id.in.(${ids.join(",")})`, ...(kidIds.length ? [`student_contact_id.in.(${kidIds.join(",")})`] : [])].join(","))
    .order("start_at").limit(500);

  // who: 'web:<user id>' from the Inbox (their tutor name, "You", else "Our team"); a Telegram 'staff:<chat>' is "Our team"
  const names = new Map(((tutors.data ?? []) as { user_id: string; name: string }[]).map((p) => [p.user_id, p.name.trim()]));
  const who = (by: string | null) => {
    if (!by || by === "parent") return "";
    if (!by.startsWith("web:")) return "Our team";
    return by.slice(4) === me ? YOU : names.get(by.slice(4)) || "Our team";
  };
  const now = new Date();

  const chats = threads.map((t): Chat => {
    const mine = children.filter((k) => k.parent_id === t.contact_id), kidOf = new Set(mine.map((k) => k.id));
    const next = ((lessons.data ?? []) as unknown as Lesson[])
      .find((l) => l.parent_contact_id === t.contact_id || (l.student_contact_id && kidOf.has(l.student_contact_id)));
    const child = next ? mine.find((k) => k.id === next.student_contact_id)?.name ?? next.student_name : mine[0]?.name ?? "";
    const until = t.status === "bot" && t.closed_at ? t.closed_at : null;
    const said: Msg[] = lines
      .filter((m) => m.contact_id === t.contact_id && m.created_at >= began(t) && (!until || m.created_at <= until))
      .map((m): Msg => ({ by: m.direction === "out" ? "staff" : "parent", text: m.body, at: sec(m.created_at) }));
    const reopened = t.chat_began_at ? sec(t.handed_off_at!) : null; // the messages before it are from before it was closed
    const msgs: Msg[] = [{ by: "note", text: ASKED[t.reason] ?? (t.reason || ASKED.button), at: sec(began(t)) },
      ...(reopened === null ? said : [...said.filter((m) => m.at < reopened), { by: "note", text: "Reopened", at: reopened } as Msg,
        ...said.filter((m) => m.at >= reopened)])];
    return {
      id: t.contact_id, name: t.contact?.name?.trim() || "Someone", child: child.trim(),
      // "when, subject, tutor": the page reads them by place
      lesson: next ? [whenOf(next.start_at, w.timezone, now), plain(next.service?.name ?? ""), plain(next.provider?.name ?? "")].join(", ").replace(/(, )+$/, "") : "",
      owner: who(t.assigned_to), keep: t.keep_open,
      ...(t.status === "staff" && t.handover_at ? { ends: sec(t.handover_at), bye: t.handover_by === "parent" } : {}),
      ...(until ? { closed: { at: sec(until), by: who(t.closed_by) } } : {}),
      ...(t.contact?.channel === "whatsapp" ? { whatsapp: true } : {}),
      msgs,
    };
  });
  return { chats, keepDays, waiting: chats.filter((c) => stateOf(c) === "wait").length, messagesHere };
}
