"use client";
// "Are you sure?" for anything hard to undo. A <dialog> opened as a modal sits above every card, so nothing can clip it.
import { useCallback, useRef, useState } from "react";
import { Asking } from "../Busy";

export default function Confirm({ trigger, label, triggerClass = "btn sm danger", title, children }:
  { trigger: React.ReactNode; label?: string; triggerClass?: string; title: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [saving, setSaving] = useState(false);
  const close = () => ref.current?.close();
  const tell = useCallback((busy: boolean) => { setSaving(busy); if (!busy) ref.current?.close(); }, []);
  return (
    <>
      <button type="button" className={triggerClass} aria-label={label} onClick={() => ref.current?.showModal()}>{trigger}</button>
      {/* a click on the dimmed page around the box closes it. After a yes it stays until that is done, then closes itself */}
      <dialog ref={ref} className="ask" aria-label={title} onClick={(e) => { if (e.target === ref.current) close(); }}>
        <div className="ask-in">
          <h3>{title}</h3>
          <Asking value={tell}>{children}</Asking>
          <button type="button" className="btn ghost" disabled={saving} onClick={close}>No, go back</button>
        </div>
      </dialog>
    </>
  );
}
