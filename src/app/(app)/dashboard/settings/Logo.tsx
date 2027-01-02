"use client";
// The business's logo: choose a picture, move and zoom it until the square looks right, then save. What is saved is that square, made small
// here first, so big phone photos work, the booking page stays quick, and hidden details in a photo (like where it was taken) are left behind.
import { useRef, useState, useTransition } from "react";
import { Submit } from "../../Busy";
import { removeLogo, saveLogo } from "../settings-actions";
import { LogoCrop } from "./LogoCrop";

const TYPES = ["image/png", "image/jpeg", "image/webp"];
const CANT = "That file can't be used. Choose a PNG, JPG or WebP picture.";

export function Logo({ url, initials }: { url: string | null; initials: string }) {
  const pick = useRef<HTMLInputElement>(null);
  const [wrong, setWrong] = useState(""), [doing, setDoing] = useState<"save" | "remove" | null>(null);
  const [pic, setPic] = useState<ImageBitmap | null>(null); // the picture being cropped
  const [busy, start] = useTransition();
  const choose = async (file: File | undefined) => {
    if (!file || busy) return;
    setWrong("");
    const ready = TYPES.includes(file.type) ? await createImageBitmap(file).catch(() => null) : null;
    if (ready) setPic(ready); else setWrong(CANT);
  };
  const save = (square: Blob | null) => {
    if (busy) return;
    if (!square) { setPic(null); setWrong(CANT); return; }
    setDoing("save");
    start(async () => {
      const f = new FormData();
      f.set("logo", square, "logo");
      try { await saveLogo(f); } finally { setPic(null); }
    });
  };
  return (
    <section className="setbox logobox" aria-labelledby="logobox">
      <h3 id="logobox">Your logo</h3>
      <div>
        {url ? <img src={url} alt="Your logo now" /> : <span className="noimg" aria-hidden>{initials}</span>}
        <div>
          <p>{url ? "This shows on your booking page, your login page and at the top of your menu." : "Your initials show until you add a logo."}</p>
          <p className="note">PNG, JPG or WebP. You can crop it before it is saved. Anyone who opens your booking page can see it.</p>
          <div className="acts">
            <input ref={pick} type="file" accept={TYPES.join(",")} hidden aria-label="Logo picture" onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = ""; }} />
            <Submit type="button" className="btn" busy={busy && doing === "save"} onClick={() => pick.current?.click()}>{url ? "Change logo" : "Upload logo"}</Submit>
            {url && <Submit type="button" className="btn" busy={busy && doing === "remove"} onClick={() => { if (busy) return; setWrong(""); setDoing("remove"); start(() => removeLogo()); }}>Remove</Submit>}
          </div>
          <p className="warn" role="alert">{wrong}</p>
        </div>
      </div>
      {pic && <LogoCrop pic={pic} busy={busy} save={save} cancel={() => setPic(null)} />}
    </section>
  );
}
