"use client";
// Only for someone with several businesses. If they switch business in another tab, this tab would still show the old one while its
// buttons save to the new one. So whenever they come back to it, or it reads fresh data, it goes to the business that is open now.
import { useEffect, useRef } from "react";

export function SameBusiness({ id }: { id: string }) {
  const shown = useRef(id);
  useEffect(() => {
    const check = () => {
      const open = /(?:^|; )kopi_business=([^;]+)/.exec(document.cookie)?.[1];
      const same = open === shown.current;
      document.body.inert = !same; // nothing can be pressed while it leaves
      if (!same) window.location.replace("/dashboard");
    };
    check();
    window.addEventListener("focus", check);
    window.addEventListener("pageshow", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.removeEventListener("focus", check);
      window.removeEventListener("pageshow", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [id]);
  return null;
}
