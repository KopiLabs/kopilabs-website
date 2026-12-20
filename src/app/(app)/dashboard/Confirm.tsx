"use client";
// "Are you sure?" for anything hard to undo. A <dialog> opened as a modal sits above every card, so nothing can clip it.
import { useRef } from "react";

export default function Confirm({ trigger, label, triggerClass = "btn sm danger", title, children }:
  { trigger: React.ReactNode; label?: string; triggerClass?: string; title: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const close = () => ref.current?.close();
  return (
    <>
      <button type="button" className={triggerClass} aria-label={label} onClick={() => ref.current?.showModal()}>{trigger}</button>
      {/* a click on the dimmed page around the box closes it, and so does sending the form inside */}
      <dialog ref={ref} className="ask" aria-label={title} onClick={(e) => { if (e.target === ref.current) close(); }} onSubmit={close}>
        <div className="ask-in">
          <h3>{title}</h3>
          {children}
          <button type="button" className="btn ghost" onClick={close}>No, go back</button>
        </div>
      </dialog>
    </>
  );
}
