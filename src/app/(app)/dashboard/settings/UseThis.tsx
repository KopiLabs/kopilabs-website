"use client";
// "Use this" under a shopfront. It says so while saving, and no other one can be pressed meanwhile.
import { useFormStatus } from "react-dom";

export function UseThis({ id, name }: { id: string; name: string }) {
  const { pending, data } = useFormStatus();
  return <button className="btn" name="shopfront" value={id} disabled={pending} aria-label={`Use ${name}`}>{pending && data?.get("shopfront") === id ? "Saving…" : "Use this"}</button>;
}
