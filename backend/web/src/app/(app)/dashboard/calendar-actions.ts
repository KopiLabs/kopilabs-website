"use server";
// Remembers on this device how someone likes their week laid out: by time (the hour grid) or by person (one row each).
import { cookies } from "next/headers";

export async function setWeekLayout(f: FormData) {
  (await cookies()).set("week_layout", f.get("layout") === "person" ? "person" : "time", { path: "/dashboard", maxAge: 60 * 60 * 24 * 365, sameSite: "lax", httpOnly: true });
}
