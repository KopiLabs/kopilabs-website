"use client";
// The business's logo: choose a picture and it is saved at once. It is made small here first, so big phone photos work, the booking page
// stays quick, and hidden details in a photo (like where it was taken) are left behind.
import { useRef, useState, useTransition } from "react";
import { Submit } from "../../Busy";
import { removeLogo, saveLogo } from "../settings-actions";

const TYPES = ["image/png", "image/jpeg", "image/webp"], SIDE = 512;
async function small(file: File): Promise<Blob | null> {
  const pic = await createImageBitmap(file);
  const k = Math.min(1, SIDE / Math.max(pic.width, pic.height)), c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(pic.width * k)); c.height = Math.max(1, Math.round(pic.height * k));
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(pic, 0, 0, c.width, c.height);
  return new Promise((done) => c.toBlob(done, "image/webp", 0.92)); // a browser that can't write WebP gives a PNG, which is fine too
}

export function Logo({ url, initials }: { url: string | null; initials: string }) {
  const pick = useRef<HTMLInputElement>(null);
  const [wrong, setWrong] = useState(""), [doing, setDoing] = useState<"save" | "remove" | null>(null);
  const [busy, start] = useTransition();
  const choose = (file: File | undefined) => {
    if (!file || busy) return;
    setWrong(""); setDoing("save");
    start(async () => {
      const ready = TYPES.includes(file.type) ? await small(file).catch(() => null) : null;
      if (!ready) { setWrong("That file can't be used. Choose a PNG, JPG or WebP picture."); return; }
      const f = new FormData();
      f.set("logo", ready, "logo");
      await saveLogo(f);
    });
  };
  return (
    <section className="setbox logobox" aria-labelledby="logobox">
      <h3 id="logobox">Your logo</h3>
      <div>
        {url ? <img src={url} alt="Your logo now" /> : <span className="noimg" aria-hidden>{initials}</span>}
        <div>
          <p>{url ? "This shows at the top of your booking page." : "Your booking page shows your initials until you add a logo."}</p>
          <p className="note">PNG, JPG or WebP. Anyone who opens your booking page can see it.</p>
          <div className="acts">
            <input ref={pick} type="file" accept={TYPES.join(",")} hidden aria-label="Logo picture" onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ""; }} />
            <Submit type="button" className="btn" busy={busy && doing === "save"} onClick={() => pick.current?.click()}>{url ? "Change logo" : "Upload logo"}</Submit>
            {url && <Submit type="button" className="btn" busy={busy && doing === "remove"} onClick={() => { if (busy) return; setWrong(""); setDoing("remove"); start(() => removeLogo()); }}>Remove</Submit>}
          </div>
          <p className="warn" role="alert">{wrong}</p>
        </div>
      </div>
    </section>
  );
}
