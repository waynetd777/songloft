// Shared pieces: the dialog shell every dialog uses, a confirm dialog in place of the browser's, and
// tooltips. A tooltip is any element's data-tip (with data-key for its shortcut); one <Tips /> shows them.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
} from "react";

// --- Dialogs -----------------------------------------------------------------------------------

type DialogProps = {
  title: string;
  onClose: () => void;
  children: ReactNode;
  foot?: ReactNode;
  className?: string;
  role?: "dialog" | "alertdialog";
};

/** A dialog over a dimmed page: Escape or a click outside closes it, Tab stays inside, and focus goes
 *  back where it was when it closes. */
export function Dialog({ title, onClose, children, foot, className, role = "dialog" }: DialogProps) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const el = box.current!;
    // Focus the first field, or the dialog itself, unless something inside asked for focus already.
    if (!el.contains(document.activeElement)) (el.querySelector<HTMLElement>("[autofocus], [data-autofocus]") ?? el).focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        // Esc in a search box with something in it clears the box first (SearchInput does that).
        const t = e.target;
        if (t instanceof HTMLInputElement && t.closest(".clearable") && t.value) return;
        e.stopPropagation();
        close.current();
      }
      if (e.key !== "Tab") return;
      const items = [
        ...el.querySelectorAll<HTMLElement>("button, input, select, textarea, summary, a[href], [tabindex]:not([tabindex='-1'])"),
      ].filter((x) => !x.hasAttribute("disabled") && x.offsetParent !== null);
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("keydown", key, true);
      before?.focus?.();
    };
  }, []);

  return (
    <div className="scrim" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} className={`dialog${className ? ` ${className}` : ""}`} role={role} aria-modal="true" aria-label={title} tabIndex={-1}>
        <div className="dialog-head">
          <h2>{title}</h2>
          <button className="icon-btn" aria-label="Close" data-tip="Close" data-key="Esc" onClick={onClose}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        {children}
        {foot && <div className="dialog-foot">{foot}</div>}
      </div>
    </div>
  );
}

type ConfirmOptions = { title: string; body?: ReactNode; ok: string; danger?: boolean };
type Pending = ConfirmOptions & { resolve: (yes: boolean) => void };

const ConfirmContext = createContext<(o: ConfirmOptions) => Promise<boolean>>(() => Promise.resolve(false));

/** Holds the confirm dialog: useConfirm() anywhere below it asks a yes/no question. */
export function DialogHost({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null);
  const confirm = useCallback((o: ConfirmOptions) => new Promise<boolean>((resolve) => setPending({ ...o, resolve })), []);
  const answer = (yes: boolean) => {
    pending?.resolve(yes);
    setPending(null);
  };
  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {pending && (
        <Dialog
          title={pending.title}
          role="alertdialog"
          className="confirm"
          onClose={() => answer(false)}
          foot={
            <>
              <button className="btn ghost" onClick={() => answer(false)}>
                Cancel
              </button>
              <button className={`btn${pending.danger ? " danger" : ""}`} data-autofocus onClick={() => answer(true)}>
                {pending.ok}
              </button>
            </>
          }
        >
          {pending.body && <div className="dialog-body">{pending.body}</div>}
        </Dialog>
      )}
    </ConfirmContext.Provider>
  );
}

export const useConfirm = () => useContext(ConfirmContext);

// --- Search boxes ------------------------------------------------------------------------------

type SearchProps = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> & {
  value: string;
  onChange: (value: string) => void;
  /** Also called when the box is cleared, for anything that goes with what was typed (results). */
  onClear?: () => void;
};

/** A text box with an × that clears it; Esc clears it too, while there's something in it. */
export function SearchInput({ value, onChange, onClear, className, ...rest }: SearchProps) {
  const input = useRef<HTMLInputElement>(null);
  const clear = () => {
    onChange("");
    onClear?.();
    input.current?.focus();
  };
  return (
    <span className={`clearable${className ? ` ${className}` : ""}`}>
      <input
        ref={input}
        {...rest}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && value) {
            e.preventDefault();
            e.stopPropagation();
            clear();
          }
          rest.onKeyDown?.(e);
        }}
      />
      {value && (
        <button type="button" className="clear" aria-label="Clear" data-tip="Clear" data-key="Esc" onClick={clear}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
            <path d="M8 8l8 8M16 8l-8 8" />
          </svg>
        </button>
      )}
    </span>
  );
}

// --- Tooltips ----------------------------------------------------------------------------------

type Tip = { text: string; key: string | null; x: number; y: number; below: boolean; anchor: DOMRect };

const DELAY_MS = 450;
// Once one tooltip has shown, moving to the next control shows its tooltip at once.
const WARM_MS = 600;

/** Shows the data-tip of whatever the pointer rests on or the keyboard focuses. Not on touch, where a
 *  press would show it and act at the same time. */
export function Tips() {
  const [tip, setTip] = useState<Tip | null>(null);
  const bubble = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let timer = 0;
    let shownAt = 0;
    let current: HTMLElement | null = null;
    const find = (t: EventTarget | null) => (t instanceof Element ? t.closest<HTMLElement>("[data-tip]") : null);
    const show = (el: HTMLElement) => {
      const text = el.dataset.tip;
      if (!text || !el.isConnected) return;
      const r = el.getBoundingClientRect();
      const below = r.bottom + 44 < window.innerHeight;
      setTip({ text, key: el.dataset.key ?? null, x: r.left + r.width / 2, y: below ? r.bottom + 8 : r.top - 8, below, anchor: r });
      shownAt = Date.now();
    };
    const hide = () => {
      clearTimeout(timer);
      if (current) shownAt = Date.now();
      current = null;
      setTip(null);
    };
    const enter = (el: HTMLElement | null, now: boolean) => {
      if (el === current) return;
      clearTimeout(timer);
      current = el;
      if (!el) return setTip(null);
      if (now || Date.now() - shownAt < WARM_MS) show(el);
      else timer = window.setTimeout(() => show(el), DELAY_MS);
    };
    const over = (e: PointerEvent) => {
      if (e.pointerType === "touch" || e.buttons) return;
      enter(find(e.target), false);
    };
    const focus = (e: FocusEvent) => {
      const el = find(e.target);
      if (el?.matches(":focus-visible")) enter(el, true);
    };
    window.addEventListener("pointerover", over);
    window.addEventListener("pointerdown", hide, true);
    window.addEventListener("focusin", focus);
    window.addEventListener("focusout", hide);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("blur", hide);
    const keys = (e: KeyboardEvent) => e.key === "Escape" && hide();
    window.addEventListener("keydown", keys);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointerover", over);
      window.removeEventListener("pointerdown", hide, true);
      window.removeEventListener("focusin", focus);
      window.removeEventListener("focusout", hide);
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("blur", hide);
      window.removeEventListener("keydown", keys);
    };
  }, []);

  // Keep the bubble on screen: nudge it in from the edges once its width is known.
  useLayoutEffect(() => {
    const el = bubble.current;
    if (!el || !tip) return;
    const w = el.offsetWidth;
    const left = Math.min(Math.max(8, tip.x - w / 2), window.innerWidth - w - 8);
    el.style.left = `${left}px`;
    el.style.setProperty("--arrow", `${tip.x - left}px`);
  }, [tip]);

  if (!tip) return null;
  return (
    <div ref={bubble} className={`tip${tip.below ? " below" : " above"}`} role="tooltip" style={{ top: tip.y, left: tip.x }}>
      {tip.text}
      {tip.key && <kbd>{tip.key}</kbd>}
    </div>
  );
}
