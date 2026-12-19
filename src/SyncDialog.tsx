// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

// Sync's dialog, from the sync button in the song list's foot. On a computer, Phones and tablets: a pairing code, and the devices paired
// with how each last synced (sync.rs). On a phone or tablet, Sync with your computer: finding and pairing with it, and
// how syncing is going (syncClient.ts).
import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { Dialog, useConfirm } from "./ui";
import { ago, deviceLine, failing, type Device } from "./syncStatus";
import { HANDHELD, MACHINE, onDesktop, onHandheld } from "./platform";
import { DEFAULT_PORT, discover, pair, syncLine, syncNow, unpair, useSync, type Found } from "./syncClient";

/** What the computer calls pairing, on its button and in the handheld's directions to it. */
const PAIR = "Pair a phone or tablet";

/** The computer's Phones and tablets dialog. */
export function TabletsDialog({ onClose }: { onClose: () => void }) {
  const [devices, setDevices] = useState<Device[]>([]);
  const [now, setNow] = useState(Date.now());
  const [code, setCode] = useState<{ code: string; name: string; at: string } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const showing = useRef(false);
  showing.current = !!code;
  useEffect(() => {
    const load = () =>
      invoke<Device[]>("sync_devices")
        .then(setDevices)
        .catch(() => {});
    load();
    const un = listen("sync-devices", () => {
      load();
      // Paired: the code is used up.
      setCode(null);
    });
    // Five wrong tries: the code stops working.
    const gone = listen("sync-code", () => {
      setCode(null);
      setNote("That code was entered wrongly too many times, so it no longer works. Show a new one to try again.");
    });
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      void un.then((u) => u());
      void gone.then((u) => u());
      window.clearInterval(t);
      // A code works only while it's showing.
      if (showing.current) void invoke("sync_cancel_code").catch(() => {});
    };
  }, []);
  // It works for two minutes.
  useEffect(() => {
    if (!code) return;
    const t = window.setTimeout(() => {
      setCode(null);
      setNote("The pairing code has run out. Show a new one to pair.");
    }, 120_000);
    return () => window.clearTimeout(t);
  }, [code]);
  const showCode = () =>
    invoke<[string, string, number, string]>("sync_pair_code")
      .then(([c, name, port, ip]) => {
        setNote(null);
        setCode({ code: c, name, at: ip ? `${ip}${port === DEFAULT_PORT ? "" : `:${port}`}` : "" });
      })
      .catch((e) => setNote(String(e).replace(/^Error: /, "")));

  return (
    <Dialog title="Phones and tablets" className="sync" onClose={onClose}>
      <div className="dialog-body">
        <p className="note">
          Songs and sets stay the same on this {MACHINE} and the phones and tablets paired with it, whenever they're on the same Wi-Fi.
        </p>
        {devices.length > 0 && (
          <ul className="sync-devices">
            {devices.map((d) => (
              <li key={d.id}>
                <div>
                  <strong>{d.name}</strong>
                  <span className="note">{deviceLine(d, now)}</span>
                </div>
                <button
                  className="btn ghost small"
                  onClick={() =>
                    invoke("sync_forget", { id: d.id })
                      .then(() => setDevices((ds) => ds.filter((x) => x.id !== d.id)))
                      .catch(() => {})
                  }
                >
                  Forget
                </button>
              </li>
            ))}
          </ul>
        )}
        {code ? (
          <div className="sync-code">
            <p>
              In Songloft on the phone or tablet, press <b>Sync with your computer</b> under Add a song and enter
            </p>
            <p className="sync-digits" aria-label={`Pairing code ${code.code.split("").join(" ")}`}>
              {code.code}
            </p>
            <p className="note">
              For “{code.name}”. It works for 2 minutes, while this is open.
              {code.at && ` If it doesn't find this ${MACHINE}, enter its address: ${code.at}`}
            </p>
          </div>
        ) : (
          <div>
            <button className="btn" onClick={() => void showCode()}>
              {devices.length ? "Pair another" : PAIR}
            </button>
          </div>
        )}
        {note && <p className="note">{note}</p>}
      </div>
    </Dialog>
  );
}

/** A phone's or tablet's Sync with your computer dialog. */
export function SyncDialog({ onClose }: { onClose: () => void }) {
  const s = useSync();
  const confirm = useConfirm();
  const [step, setStep] = useState<"idle" | "looking" | "pick" | "code">("idle");
  const [found, setFound] = useState<Found[]>([]);
  const [chosen, setChosen] = useState<Found | null>(null);
  const [code, setCode] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [addr, setAddr] = useState("");

  const look = async () => {
    setErr(null);
    setStep("looking");
    const f = await discover();
    setFound(f);
    if (f.length === 1) {
      setChosen(f[0]);
      setStep("code");
    } else setStep("pick");
  };
  const byAddress = () => {
    const [host, port] = addr.trim().split(":");
    if (!host) return;
    setChosen({ name: host, host, port: Number(port) || DEFAULT_PORT });
    setStep("code");
  };
  const go = async () => {
    if (!chosen) return;
    setBusy(true);
    setErr(null);
    try {
      await pair(chosen, code);
      setStep("idle");
      setCode("");
    } catch (e) {
      setErr(String(e).replace(/^Error: /, ""));
    }
    setBusy(false);
  };

  return (
    <Dialog title="Sync with your computer" className="sync" onClose={onClose}>
      <div className="dialog-body">
        {s.paired ? (
          <>
            <p>
              Syncing with <b>{s.paired.name}</b>
            </p>
            <p className="note">{s.busy ? "Syncing…" : syncLine(s)}</p>
            <div className="sync-buttons">
              {s.needsPairing ? (
                <button
                  className="btn"
                  onClick={() => {
                    unpair();
                    void look();
                  }}
                >
                  Pair again
                </button>
              ) : (
                <button className="btn" disabled={s.busy} onClick={() => void syncNow(true)}>
                  Sync now
                </button>
              )}
              <button
                className="btn ghost"
                onClick={async () => {
                  const yes = await confirm({
                    title: `Unpair from ${s.paired?.name ?? "your computer"}?`,
                    body: <p>Syncing stops. The songs and sets here stay. To sync again, pair again with a new code.</p>,
                    ok: "Unpair",
                    danger: true,
                  });
                  if (yes) unpair();
                }}
              >
                Unpair
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="note">
              Keep songs and sets the same as Songloft on your computer, whenever this {HANDHELD} is on the same Wi-Fi.
            </p>
            {step === "idle" && (
              <div>
                <button className="btn" onClick={() => void look()}>
                  Find my computer
                </button>
              </div>
            )}
            {step === "looking" && <p className="note">Looking for Songloft on this Wi-Fi…</p>}
            {step === "pick" && (
              <>
                {found.length ? (
                  <ul className="sync-devices">
                    {found.map((f) => (
                      <li key={f.name}>
                        <strong>{f.name}</strong>
                        <button
                          className="btn ghost small"
                          onClick={() => {
                            setChosen(f);
                            setStep("code");
                          }}
                        >
                          Pair
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="note">No computer found. Open Songloft on your Mac or PC, on the same Wi-Fi, then try again.</p>
                )}
                <div>
                  <button className="btn ghost" onClick={() => void look()}>
                    Look again
                  </button>
                </div>
                <p className="note">Or enter the address the computer shows with its pairing code:</p>
                <form
                  className="field"
                  onSubmit={(e) => {
                    e.preventDefault();
                    byAddress();
                  }}
                >
                  <input
                    inputMode="decimal"
                    placeholder="192.168.1.20"
                    aria-label="The computer's address"
                    value={addr}
                    // The keypad's decimal key is a comma in some regions.
                    onChange={(e) => setAddr(e.target.value.replace(/,/g, ".").replace(/[^0-9.:]/g, ""))}
                  />
                  <button className="btn ghost" disabled={!addr.trim()}>
                    Next
                  </button>
                </form>
              </>
            )}
            {step === "code" && chosen && (
              <>
                <p>
                  On <b>{chosen.name}</b>, press the sync line under Add a song, then <b>{PAIR}</b>. Enter the code it shows:
                </p>
                <form
                  className="field"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (code.length === 6) void go();
                  }}
                >
                  <input
                    className="sync-entry"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    placeholder="123456"
                    aria-label="Pairing code"
                    autoFocus
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  />
                  <button className="btn" disabled={busy || code.length !== 6}>
                    {busy ? "Pairing…" : "Pair"}
                  </button>
                </form>
              </>
            )}
          </>
        )}
        {err && (
          <p className="note sync-error" role="alert">
            {err}
          </p>
        )}
      </div>
    </Dialog>
  );
}

/** Sync in the song list's foot, where it's seen: how the last sync went, in a few words, and a press
 *  opens Tablets (a computer) or Sync with your computer (a tablet). Nothing in the browser prototype. */
export function SyncButton({ onOpen }: { onOpen: () => void }) {
  const mac = onDesktop();
  const tablet = onHandheld();
  const [devices, setDevices] = useState<Device[] | null>(null);
  const [now, setNow] = useState(Date.now());
  const sync = useSync();
  useEffect(() => {
    if (!mac) return;
    const load = () =>
      invoke<Device[]>("sync_devices")
        .then(setDevices)
        .catch(() => {});
    load();
    const un = listen("sync-devices", load);
    const t = window.setInterval(() => (load(), setNow(Date.now())), 60_000);
    return () => {
      void un.then((f) => f());
      clearInterval(t);
    };
  }, [mac]);
  useEffect(() => {
    if (!tablet) return;
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, [tablet]);
  if (!mac && !tablet) return null;

  let text: string;
  let trouble = false;
  if (mac) {
    if (!devices?.length) text = PAIR;
    else {
      const latest = devices.reduce((a, b) => (Math.max(b.ok, b.errAt) > Math.max(a.ok, a.errAt) ? b : a));
      trouble = devices.some((d) => failing(d));
      const when = latest.ok ? `synced ${ago(latest.ok, now)}` : "not synced yet";
      text = devices.length === 1 ? `${latest.name} · ${when}` : `${devices.length} devices · ${when}`;
    }
  } else if (!sync.paired) text = "Sync with your computer";
  else {
    // The computer simply not there (closed, or another Wi-Fi) isn't trouble: the button says when it
    // last synced, as usual, and the Sync dialog says why not since.
    trouble = !!sync.error && sync.errAt >= sync.last && !sync.away;
    text = sync.busy
      ? "Syncing…"
      : trouble
        ? `Sync failed ${ago(sync.errAt, now)}`
        : sync.last
          ? `Synced ${ago(sync.last, now)}`
          : "Not synced yet";
  }
  return (
    <button
      className={`sync-btn${trouble ? " trouble" : ""}`}
      onClick={onOpen}
      data-tip={mac ? "Phones and tablets: pair one, and how each last synced" : "Sync with your computer"}
    >
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <rect x="3" y="1.5" width="10" height="13" rx="1.8" fill="none" stroke="currentColor" strokeWidth="1.4" />
        <circle cx="8" cy="12.2" r="0.8" fill="currentColor" />
      </svg>
      <span>{text}</span>
    </button>
  );
}
