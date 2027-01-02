"use client";
// Remembers the logo of the business that is open, in this browser only, so the login page can show it (readLast in src/lib/logo.ts).
import { useEffect } from "react";

export function LastBusiness({ logo, name }: { logo: string | null; name: string }) {
  useEffect(() => {
    const value = logo ? encodeURIComponent(`${logo} ${name.replace(/\s+/g, " ").trim().slice(0, 120)}`) : "";
    document.cookie = `kopi_last=${value}; path=/; max-age=${logo ? 60 * 60 * 24 * 400 : 0}; samesite=lax${location.protocol === "https:" ? "; secure" : ""}`;
  }, [logo, name]);
  return null;
}
