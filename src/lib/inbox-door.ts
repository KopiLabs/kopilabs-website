// Where an [Open in Inbox] link from a staff chat (the bot) goes. The link names the business and the chat; the business is
// only opened if the logged-in person is a member of it (their own members rows, as the picker checks), else they get the
// picker. Never a permission: the Inbox still reads everything as the signed-in person.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function inboxDoor(mine: string[], business: string | null, contact: string | null): { business: string | null; path: string } {
  const b = (business ?? "").toLowerCase();
  if (!UUID.test(b) || !mine.some((id) => id.toLowerCase() === b)) return { business: null, path: "/dashboard/choose" };
  const c = contact && UUID.test(contact) ? `?c=${contact.toLowerCase()}` : "";
  return { business: b, path: `/dashboard/inbox${c}` };
}
