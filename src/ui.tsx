// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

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
  type Ref,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { shortcut } from "./links";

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

  // What had the focus before it opened, read before anything inside takes it.
  const [before] = useState(() => document.activeElement as HTMLElement | null);
  useEffect(() => {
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
      if (before?.isConnected) before.focus();
    };
  }, [before]);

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
              <button className="btn ghost" data-autofocus={pending.danger ? true : undefined} onClick={() => answer(false)}>
                Cancel
              </button>
              <button
                className={`btn${pending.danger ? " danger" : ""}`}
                data-autofocus={pending.danger ? undefined : true}
                onClick={() => answer(true)}
              >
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

// --- Menus -------------------------------------------------------------------------------------

export type MenuItem =
  | {
      label: string;
      onSelect: () => void;
      swatch?: string;
      danger?: boolean;
      hint?: string;
      /** The menu stays open, for a step that's often pressed again (larger words). */
      stay?: boolean;
      /** One of a choice (the list's sort): ticked when it's the one in use. */
      checked?: boolean;
    }
  | { separator: true }
  | { heading: string };

/** The button last pressed, and when: a menu opened by it knows its button (below). */
let lastPress: { el: Element; at: number } | null = null;
window.addEventListener(
  "pointerdown",
  (e) => {
    const b = e.target instanceof Element ? e.target.closest("button, [role=button]") : null;
    lastPress = b ? { el: b, at: Date.now() } : null;
  },
  true,
);

/** A menu at a point on the screen, drawn over everything (so a panel's edge never cuts it off) and
 *  kept inside the window. Arrow keys move through it; Esc or a press outside closes it, and so does the
 *  button that opened it, pressed again (its click would otherwise open it again). */
export function Menu({
  x,
  y,
  items,
  onClose,
  label,
  alignRight,
}: {
  x: number;
  y: number;
  items: MenuItem[];
  onClose: () => void;
  label: string;
  /** x is where the menu's right edge goes (under a button at the right), not its left. */
  alignRight?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  // What had the focus before it opened (the layout effect below moves it inside).
  const [before] = useState(() => document.activeElement as HTMLElement | null);

  useLayoutEffect(() => {
    const el = box.current!;
    const r = el.getBoundingClientRect();
    const left = Math.max(8, Math.min(alignRight ? x - r.width : x, window.innerWidth - r.width - 8));
    // Below the point if it fits. A tall menu with a fair room below (a phone's More) still opens below
    // and scrolls, rather than moving up over the button that opened it, where the same tap could land
    // on one of its items. Otherwise above the point, otherwise as high as the window allows.
    const room = window.innerHeight - y - 8;
    let top: number;
    if (r.height <= room) top = y;
    else if (room >= 280) {
      top = y;
      el.style.maxHeight = `calc(${room}px - var(--safe-bottom))`;
      el.style.overflowY = "auto";
    } else top = Math.max(8, Math.min(y - r.height, window.innerHeight - r.height - 8));
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
    el.querySelector<HTMLElement>("button")?.focus();
  }, [x, y, alignRight]);

  useEffect(() => {
    const opener = lastPress && Date.now() - lastPress.at < 1500 ? lastPress.el : null;
    const outside = (e: PointerEvent) => {
      if (box.current?.contains(e.target as Node)) return;
      close.current();
      if (!opener?.contains(e.target as Node)) return;
      // Its button pressed again: closed, and the click that follows doesn't open it again.
      const swallow = (c: MouseEvent) => {
        if (opener.contains(c.target as Node)) {
          c.stopPropagation();
          c.preventDefault();
        }
      };
      window.addEventListener("click", swallow, { capture: true, once: true });
      window.setTimeout(() => window.removeEventListener("click", swallow, true), 800);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close.current();
      }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        e.stopPropagation();
        const all = [...box.current!.querySelectorAll<HTMLElement>("button")];
        const i = all.indexOf(document.activeElement as HTMLElement);
        all[(i + (e.key === "ArrowDown" ? 1 : -1) + all.length) % all.length]?.focus();
      }
    };
    window.addEventListener("pointerdown", outside, true);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("keydown", key, true);
      if (before?.isConnected) before.focus();
    };
  }, [before]);

  return createPortal(
    <div className="menu" role="menu" aria-label={label} ref={box} style={{ left: x, top: y }}>
      {items.map((it, i) =>
        "separator" in it ? (
          <hr key={i} />
        ) : "heading" in it ? (
          <div key={i} className="menu-heading">
            {it.heading}
          </div>
        ) : (
          <button
            key={i}
            role={it.checked === undefined ? "menuitem" : "menuitemradio"}
            aria-checked={it.checked}
            className={it.danger ? "danger" : undefined}
            onClick={() => {
              if (!it.stay) close.current();
              it.onSelect();
            }}
          >
            {it.swatch && <span className="swatch" style={{ background: it.swatch }} />}
            <span className="menu-label">{it.label}</span>
            {it.hint && <kbd>{it.hint}</kbd>}
            {it.checked && (
              <svg className="menu-check" viewBox="0 0 16 16" aria-hidden="true">
                <path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            )}
          </button>
        ),
      )}
    </div>,
    document.body,
  );
}

/** Where to open a menu for a button: just under it, lined up with its left edge. */
export function below(el: Element): { x: number; y: number } {
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.bottom + 6 };
}

/** Whether a dialog, a menu or a popover is open over the screen: the keys are its own then. */
export const overlayOpen = () => !!document.querySelector("[role=dialog], [role=alertdialog], [role=menu]");

// --- Notices -------------------------------------------------------------------------------------

/** A short message at the bottom: what just happened, with Undo when it can be undone. It goes after a
 *  few seconds. */
export function Toast({ text, n, onUndo, onDone }: { text: string; n: number; onUndo?: () => void; onDone: () => void }) {
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const t = window.setTimeout(() => done.current(), 6000);
    return () => clearTimeout(t);
  }, [n]);
  return (
    <div className="toast" role="status">
      <span>{text}</span>
      {onUndo && (
        <button className="btn small ghost" onClick={onUndo} data-tip="Put it back" data-key={shortcut("⌘Z")}>
          Undo
        </button>
      )}
    </div>
  );
}

// --- Search boxes ------------------------------------------------------------------------------

type SearchProps = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> & {
  value: string;
  onChange: (value: string) => void;
  /** Also called when the box is cleared, for anything that goes with what was typed (results). */
  onClear?: () => void;
  ref?: Ref<HTMLInputElement>;
};

/** A text box with an × that clears it; Esc clears it too, while there's something in it. */
export function SearchInput({ value, onChange, onClear, className, ref, ...rest }: SearchProps) {
  const input = useRef<HTMLInputElement>(null);
  const setRef = (el: HTMLInputElement | null) => {
    input.current = el;
    if (typeof ref === "function") ref(el);
    else if (ref) ref.current = el;
  };
  const clear = () => {
    onChange("");
    onClear?.();
    input.current?.focus();
  };
  return (
    <span className={`clearable${className ? ` ${className}` : ""}`}>
      <input
        ref={setRef}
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

type Tip = { text: string; key: string | null; x: number; y: number; place: "below" | "above" | "right" };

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
    // A control just pressed shows no tooltip again until the pointer has been somewhere else.
    let pressed: HTMLElement | null = null;
    const find = (t: EventTarget | null) => (t instanceof Element ? t.closest<HTMLElement>("[data-tip]") : null);
    const show = (el: HTMLElement) => {
      const text = el.dataset.tip;
      if (!text || !el.isConnected) return;
      const r = el.getBoundingClientRect();
      // data-tip-place asks for "above" (to keep what's under a control in view) or "right" (lists);
      // otherwise below, unless there's no room.
      const want = el.dataset.tipPlace;
      if (want === "right" && r.right + 320 < window.innerWidth) {
        setTip({ text, key: el.dataset.key ?? null, x: r.right + 10, y: r.top + r.height / 2, place: "right" });
      } else {
        const below = want === "above" ? r.top < 60 : r.bottom + 60 < window.innerHeight;
        setTip({
          text,
          key: el.dataset.key ?? null,
          x: r.left + r.width / 2,
          y: below ? r.bottom + 9 : r.top - 9,
          place: below ? "below" : "above",
        });
      }
      shownAt = Date.now();
    };
    const hide = () => {
      clearTimeout(timer);
      if (current) shownAt = Date.now();
      current = null;
      setTip(null);
    };
    const enter = (el: HTMLElement | null, now: boolean) => {
      if (el !== pressed) pressed = null;
      if (el && (el === pressed || document.body.classList.contains("stage"))) el = null;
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
      // A text box keeps the focus while it's typed in: its tooltip would sit over the results.
      if (el?.matches(":focus-visible") && !el.matches("input, textarea")) enter(el, true);
    };
    window.addEventListener("pointerover", over);
    const press = (e: PointerEvent) => {
      pressed = find(e.target);
      hide();
    };
    window.addEventListener("pointerdown", press, true);
    window.addEventListener("focusin", focus);
    window.addEventListener("focusout", hide);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("blur", hide);
    const keys = (e: KeyboardEvent) => e.key === "Escape" && hide();
    window.addEventListener("keydown", keys);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointerover", over);
      window.removeEventListener("pointerdown", press, true);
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
    if (tip.place === "right") {
      el.style.left = `${tip.x}px`;
      return;
    }
    const w = el.offsetWidth;
    const left = Math.min(Math.max(8, tip.x - w / 2), window.innerWidth - w - 8);
    el.style.left = `${left}px`;
    el.style.setProperty("--arrow", `${tip.x - left}px`);
  }, [tip]);

  if (!tip) return null;
  return (
    <div ref={bubble} className={`tip ${tip.place}`} role="tooltip" style={{ top: tip.y, left: tip.x }}>
      <span className="tip-text">{tip.text}</span>
      {tip.key && <kbd>{tip.key}</kbd>}
    </div>
  );
}

// --- Lists you can reorder -----------------------------------------------------------------------

/** Rows you drag up or down to reorder (or move with Alt and the arrow keys). A press becomes a drag
 *  only once it has moved, so a plain click on a row still does what it does. */
export function ReorderList<T extends { id: string }>({
  items,
  row,
  onReorder,
  className,
  itemClass = "set-item",
}: {
  items: T[];
  row: (item: T, i: number) => ReactNode;
  onReorder: (items: T[]) => void;
  className?: string;
  itemClass?: string;
}) {
  const [drag, setDrag] = useState<{ from: number; to: number; y: number; h: number; moved: boolean } | null>(null);
  const dragged = useRef(false);
  const shown = [...items];
  if (drag?.moved) shown.splice(drag.to, 0, shown.splice(drag.from, 1)[0]);
  // While a row is being dragged, nothing on the page is selected by the sweep of the pointer.
  const moving = !!drag?.moved;
  useEffect(() => {
    if (!moving) return;
    window.getSelection()?.removeAllRanges();
    document.body.classList.add("reordering");
    return () => document.body.classList.remove("reordering");
  }, [moving]);
  return (
    <div className={className}>
      {shown.map((it) => {
        const i = items.indexOf(it);
        return (
          <div
            key={it.id}
            className={`${itemClass}${drag?.moved && drag.from === i ? " lifted" : ""}`}
            onPointerDown={(e) => {
              if (e.button !== 0 || (e.target as HTMLElement).closest("input, [data-no-drag]")) return;
              setDrag({ from: i, to: i, y: e.clientY, h: (e.currentTarget as HTMLElement).offsetHeight, moved: false });
            }}
            onPointerMove={(e) => {
              if (!drag || !e.buttons) return;
              const dy = e.clientY - drag.y;
              if (!drag.moved && Math.abs(dy) < 6) return;
              if (!drag.moved) (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
              const to = Math.min(items.length - 1, Math.max(0, drag.from + Math.round(dy / drag.h)));
              setDrag({ ...drag, to, moved: true });
            }}
            onPointerUp={() => {
              dragged.current = !!drag?.moved;
              if (drag?.moved && drag.to !== drag.from) onReorder(shown);
              setDrag(null);
            }}
            onClickCapture={(e) => {
              // The click that ends a drag doesn't open anything.
              if (dragged.current) e.stopPropagation();
              dragged.current = false;
            }}
            onPointerCancel={() => setDrag(null)}
            onKeyDown={(e) => {
              if (!e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
              e.preventDefault();
              const to = i + (e.key === "ArrowUp" ? -1 : 1);
              if (to < 0 || to >= items.length) return;
              const next = [...items];
              [next[i], next[to]] = [next[to], next[i]];
              onReorder(next);
            }}
          >
            {row(it, i)}
            <span className="grip" aria-hidden="true" data-tip="Drag to move; Alt-↑ and Alt-↓ move it too">
              <svg viewBox="0 0 8 14">
                {[2, 7, 12].map((y) => (
                  <g key={y}>
                    <circle cx="2" cy={y} r="1.3" />
                    <circle cx="6" cy={y} r="1.3" />
                  </g>
                ))}
              </svg>
            </span>
          </div>
        );
      })}
    </div>
  );
}

// --- Words typed in place ------------------------------------------------------------------------

/** Words typed in place: Enter keeps them (and asks for the next line), Esc leaves them as they were,
 *  and clicking away keeps them. */
export function TextInput({
  value,
  label,
  className,
  placeholder,
  tip,
  autoFocus,
  onDone,
  onCancel,
}: {
  value: string;
  label: string;
  className: string;
  placeholder?: string;
  tip?: string;
  autoFocus?: boolean;
  onDone: (value: string, next: boolean) => void;
  onCancel?: () => void;
}) {
  const [v, setV] = useState(value);
  const done = useRef(false);
  const finish = (next: boolean) => {
    if (done.current) return;
    done.current = true;
    onDone(v, next);
  };
  return (
    <input
      className={className}
      value={v}
      aria-label={label}
      placeholder={placeholder}
      data-tip={tip}
      autoFocus={autoFocus}
      size={Math.max(4, v.length + 1)}
      onChange={(e) => {
        done.current = false;
        setV(e.target.value);
      }}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          finish(true);
          if (!onCancel) e.currentTarget.blur();
        } else if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          done.current = true;
          if (onCancel) onCancel();
          else {
            setV(value);
            e.currentTarget.blur();
          }
        }
      }}
      onFocus={() => (done.current = false)}
      onBlur={() => finish(false)}
    />
  );
}

/** Text changed where it stands (the title in its heading): its font, wrapping and height are the text's own,
 *  so nothing moves when editing starts. Enter or clicking away keeps it; Esc puts it back; empty keeps the old. */
export function EditableText({
  value,
  label,
  tip,
  placeholder,
  className,
  onDone,
}: {
  value: string;
  label: string;
  tip?: string;
  placeholder?: string;
  className: string;
  onDone: (v: string) => void;
}) {
  const keep = (el: HTMLElement) => {
    const v = (el.textContent ?? "").replace(/\s+/g, " ").trim();
    if (!v && !placeholder) el.textContent = value;
    else if (v !== value) onDone(v);
  };
  return (
    <span
      className={className}
      role="textbox"
      aria-label={label}
      data-tip={tip}
      data-placeholder={placeholder}
      spellCheck={false}
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          e.currentTarget.blur();
        } else if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          e.currentTarget.textContent = value;
          e.currentTarget.blur();
        }
      }}
      onBlur={(e) => keep(e.currentTarget)}
    >
      {value}
    </span>
  );
}
