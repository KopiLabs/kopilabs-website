import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { BUSINESS_COOKIE, BUSINESS_COOKIE_SET, myBusinesses } from "@/lib/hub";
import { inboxDoor } from "@/lib/inbox-door";

export const dynamic = "force-dynamic";

// [Open in Inbox] from a staff chat: /dashboard/inbox?b=<business>&c=<chat> comes here. A member of that business gets it
// opened (the same cookie as the picker) and the chat shown; anyone else gets the picker. Not signed in: the login page.
export async function GET(request: Request) {
  const at = new URL(request.url).searchParams;
  const { list } = await myBusinesses();
  const door = inboxDoor(list.map((x) => x.workspace.id), at.get("b"), at.get("c"));
  if (door.business) (await cookies()).set(BUSINESS_COOKIE, door.business, BUSINESS_COOKIE_SET);
  redirect(door.path);
}
