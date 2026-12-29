"use client";
// Shows that a press was heard: a small cup of kopi being stirred (app.css, "Stirring") until the work is done.
import Link, { useLinkStatus } from "next/link";
import { createContext, useActionState, useContext, useEffect, useRef, type ComponentProps } from "react";
import { useFormStatus } from "react-dom";

// Lets a pop-up know that the form inside it is still being saved.
export const Asking = createContext<((busy: boolean) => void) | null>(null);

// The button that sends a form. While it saves, a second press does nothing. busy: for a form that isn't sent with action={...}.
export function Submit({ busy, name, value, onClick, ...rest }: ComponentProps<"button"> & { busy?: boolean }) {
  const { pending, data } = useFormStatus();
  const tell = useContext(Asking);
  const on = busy || pending, mine = on && (!name || busy || data?.get(name) === value); // of two buttons in a form, only the pressed one stirs
  useEffect(() => { if (!pending) return; tell?.(true); return () => tell?.(false); }, [pending, tell]);
  return <button type="submit" {...rest} name={name} value={value} data-busy={mine || undefined} aria-busy={mine || undefined} aria-disabled={on || undefined}
    onClick={(e) => { if (on) e.preventDefault(); else onClick?.(e); }} />;
}

// What a form's action sends back when something typed is wrong. When all is well it goes to a page instead.
export type Mistake = { error: string } | void;
// A form that keeps what was typed when there is a mistake, and says what it is. Without this React empties the form after every try.
export function KeepForm({ action, children, ...rest }: Omit<ComponentProps<"form">, "action"> & { action: (f: FormData) => Promise<Mistake> }) {
  const [wrong, send] = useActionState<Mistake, FormData>((_, f) => action(f), undefined);
  const note = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (wrong) note.current?.scrollIntoView({ block: "center" }); }, [wrong]);
  return <form {...rest} action={send} onReset={(e) => e.preventDefault()}>{wrong ? <p ref={note} className="alert" role="alert">{wrong.error}</p> : null}{children}</form>;
}

// Inside a <Link>: marks it while the next screen loads.
function Mark() {
  const { pending } = useLinkStatus();
  const here = useRef<HTMLElement>(null);
  useEffect(() => {
    const a = pending && here.current?.closest("a");
    if (!a) return;
    a.dataset.busy = "true";
    return () => { delete a.dataset.busy; };
  }, [pending]);
  return pending ? <i ref={here} hidden /> : null;
}
export const BusyLink = ({ children, ...rest }: ComponentProps<typeof Link>) => <Link {...rest}>{children}<Mark /></Link>;

// Plain links and search forms load a whole new page: the mark goes away with the old one.
// A download leaves the page where it is, so its mark is taken off after a moment.
export function BusyPages() {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined, marked: HTMLElement | null = null;
    const clear = () => { clearTimeout(timer); if (marked) delete marked.dataset.busy; marked = null; };
    const mark = (el: HTMLElement, ms: number) => { clear(); marked = el; el.dataset.busy = "true"; timer = setTimeout(clear, ms); };
    const click = (e: MouseEvent) => {
      const a = (e.target as Element).closest?.<HTMLAnchorElement>("a[href]");
      if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || (a.target && a.target !== "_self")) return;
      const to = new URL(a.href);
      if (to.origin !== location.origin || (to.hash && to.pathname + to.search === location.pathname + location.search)) return;
      mark(a, a.hasAttribute("download") || /\/(export|pdf)$/.test(to.pathname) ? 2500 : 20000);
    };
    const submit = (e: SubmitEvent) => {
      const form = e.target as HTMLFormElement;
      if (!e.defaultPrevented && form.method === "get") mark(e.submitter ?? form, 20000);
    };
    // on window, so a link or form that the page handles itself has already said so (defaultPrevented)
    window.addEventListener("click", click); window.addEventListener("submit", submit);
    window.addEventListener("pageshow", clear); // the Back button can bring the old page back as it was
    return () => { clear(); window.removeEventListener("click", click); window.removeEventListener("submit", submit); window.removeEventListener("pageshow", clear); };
  }, []);
  return null;
}
