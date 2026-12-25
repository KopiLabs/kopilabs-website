import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { bookingDoor, previewOnly } from "@/lib/booking-link";
import Booking from "./Booking";
import { Shopfront } from "./Shopfront";

export const dynamic = "force-dynamic";

// The booking form on the website is switched off: people book in Telegram or WhatsApp. Its code stays (Booking.tsx and /api/b/<slug>);
// set this to true to bring it back in place of the page below.
const WEB_FORM: boolean = false;

const load = cache(bookingDoor);
type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ from?: string | string[] }> };
const read = async ({ params, searchParams }: Props) => { const { from } = await searchParams; return load((await params).slug, typeof from === "string" ? from : "web"); };

export async function generateMetadata(p: Props): Promise<Metadata> {
  const b = await read(p);
  return b ? { title: `Book with ${b.name}`, description: `Book with ${b.name} on Telegram or WhatsApp.` } : {};
}

// A business's booking link: /<slug>. One question only: Telegram or WhatsApp? Unknown links are a real 404.
export default async function Page(p: Props) {
  const b = await read(p);
  if (!b && previewOnly()) return <main className="plainpage"><h1>Preview only</h1><p>On this laptop you can only see your own business&apos;s page. <a href="/login">Log in</a> first, then open it again.</p></main>;
  if (!b) notFound();
  if (WEB_FORM) return <Booking slug={(await p.params).slug} />;
  return (
    <main>
      {b.preview && <p className="previewnote" role="note">Preview on this laptop. The Telegram button only opens the bot on the live site.</p>}
      <Shopfront shop={b} />
    </main>
  );
}
