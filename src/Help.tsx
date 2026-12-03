// The user guide (docs/using.md) inside the app: the same text, so the two never drift apart.
import guide from "../docs/using.md?raw";
import type { ReactNode } from "react";
import { Dialog } from "./ui";

/** Bold, and `keys`, in a line of the guide. */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/).map((part, i) => {
    if (part.startsWith("**")) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("`")) return <kbd key={i}>{part.slice(1, -1)}</kbd>;
    return part;
  });
}

/** The guide is plain: # and ## headings, paragraphs, and - lists. That's all this reads. */
function render(md: string): ReactNode[] {
  const out: ReactNode[] = [];
  let list: string[] = [];
  const flush = () => {
    if (list.length)
      out.push(
        <ul key={out.length}>
          {list.map((l, i) => (
            <li key={i}>{inline(l)}</li>
          ))}
        </ul>,
      );
    list = [];
  };
  for (const raw of md.split("\n")) {
    const line = raw.trim();
    if (line.startsWith("- ")) {
      list.push(line.slice(2));
      continue;
    }
    flush();
    if (!line || line.startsWith("# ")) continue;
    if (line.startsWith("## ")) out.push(<h3 key={out.length}>{line.slice(3)}</h3>);
    else out.push(<p key={out.length}>{inline(line)}</p>);
  }
  flush();
  return out;
}

export function HelpDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title="How to use Songloft" className="help" onClose={onClose}>
      <div className="dialog-body guide">{render(guide)}</div>
    </Dialog>
  );
}
