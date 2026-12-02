"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { dict, type Lang } from "@/lib/i18n";
import type { TicketInfo } from "@/lib/ticket";

type NotifyState = "checking" | "off" | "working" | "on" | "blocked" | "unsupported" | "ios-install";

const POLL_MS = 5000;

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

const isIos = () =>
  typeof navigator !== "undefined" &&
  (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
const isStandalone = () =>
  typeof window !== "undefined" &&
  (window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true);

export default function TicketView({
  token,
  initial,
  vapidPublicKey,
}: {
  token: string;
  initial: TicketInfo | null;
  vapidPublicKey: string;
}) {
  const [lang, setLang] = useState<Lang>("en");
  const t = dict[lang];
  const tt = t.ticket;
  useEffect(() => {
    try {
      const saved = localStorage.getItem("lang");
      if (saved === "en" || saved === "id") setLang(saved);
    } catch {}
  }, []);
  const changeLang = (l: Lang) => {
    setLang(l);
    try {
      localStorage.setItem("lang", l);
    } catch {}
  };

  const [ticket, setTicket] = useState<TicketInfo | null>(initial);
  const prevStatus = useRef(initial?.status);

  // ---------- sound + vibration ----------
  const audio = useRef<AudioContext | null>(null);
  const unlockAudio = useCallback(() => {
    try {
      if (!audio.current) {
        const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        audio.current = new Ctx();
      }
      if (audio.current.state === "suspended") void audio.current.resume();
    } catch {}
  }, []);
  useEffect(() => {
    window.addEventListener("pointerdown", unlockAudio);
    return () => window.removeEventListener("pointerdown", unlockAudio);
  }, [unlockAudio]);

  const ring = useCallback(() => {
    try {
      navigator.vibrate?.([500, 200, 500, 200, 500]);
    } catch {}
    const ctx = audio.current;
    if (!ctx) return;
    const now = ctx.currentTime;
    [0, 0.35, 0.7, 1.4, 1.75, 2.1].forEach((offset, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = i % 3 === 2 ? 1320 : 880;
      gain.gain.setValueAtTime(0.0001, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.5, now + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.3);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.32);
    });
  }, []);

  // ---------- live updates ----------
  const refresh = useCallback(async () => {
    try {
      const res = await fetch(`/api/ticket/${token}`, { cache: "no-store" });
      if (res.ok) setTicket((await res.json()) as TicketInfo);
    } catch {}
  }, [token]);

  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, POLL_MS);
    const onVisible = () => document.visibilityState === "visible" && void refresh();
    document.addEventListener("visibilitychange", onVisible);
    const onMessage = (e: MessageEvent) => e.data?.type === "queue-update" && void refresh();
    navigator.serviceWorker?.addEventListener("message", onMessage);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
      navigator.serviceWorker?.removeEventListener("message", onMessage);
    };
  }, [refresh]);

  // Ring when the number is called; remember the ticket on this phone while it's live.
  useEffect(() => {
    if (!ticket) return;
    if (ticket.status === "called" && prevStatus.current !== "called") ring();
    prevStatus.current = ticket.status;
    try {
      if (ticket.status === "waiting" || ticket.status === "called") localStorage.setItem("ticket", token);
      else if (localStorage.getItem("ticket") === token) localStorage.removeItem("ticket");
    } catch {}
  }, [ticket, ring, token]);

  // Flash the tab title while called.
  useEffect(() => {
    if (ticket?.status !== "called") {
      document.title = ticket ? `${ticket.label} · HoI Week` : "HoI Week";
      return;
    }
    let on = false;
    const id = setInterval(() => {
      on = !on;
      document.title = on ? `🔔 ${tt.calledTitle}` : `${ticket.label} · HoI Week`;
    }, 1000);
    return () => clearInterval(id);
  }, [ticket?.status, ticket?.label, ticket, tt.calledTitle]);

  // ---------- push notifications ----------
  const [notify, setNotify] = useState<NotifyState>("checking");

  const saveSubscription = useCallback(
    async (sub: PushSubscription) => {
      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, subscription: sub.toJSON() }),
      });
      return res.ok;
    },
    [token],
  );

  useEffect(() => {
    const supported = !!vapidPublicKey && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    if (!supported) {
      setNotify(isIos() && !isStandalone() ? "ios-install" : "unsupported");
      return;
    }
    (async () => {
      try {
        const reg = await navigator.serviceWorker.register("/sw.js");
        if (Notification.permission === "denied") return setNotify("blocked");
        const existing = await reg.pushManager.getSubscription();
        if (existing && Notification.permission === "granted") {
          // Make sure this ticket knows about the phone (it may be a new ticket on the same phone).
          setNotify((await saveSubscription(existing)) ? "on" : "off");
        } else {
          setNotify("off");
        }
      } catch {
        setNotify("unsupported");
      }
    })();
  }, [saveSubscription, vapidPublicKey]);

  const turnOn = async () => {
    unlockAudio();
    setNotify("working");
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") return setNotify(permission === "denied" ? "blocked" : "off");
      const reg = await navigator.serviceWorker.ready;
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
        }));
      setNotify((await saveSubscription(sub)) ? "on" : "off");
    } catch (err) {
      console.error(err);
      setNotify("off");
    }
  };

  const langToggle = (
    <div className="inline-flex rounded-full border border-line bg-surface p-0.5 text-sm" role="group" aria-label="Language">
      {(["en", "id"] as const).map((l) => (
        <button
          key={l}
          type="button"
          onClick={() => changeLang(l)}
          aria-pressed={lang === l}
          className={`rounded-full px-3 py-1 font-medium transition ${lang === l ? "bg-ink text-surface" : "text-muted hover:text-ink"}`}
        >
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );

  if (!ticket) {
    return (
      <main className="mx-auto w-full max-w-md px-4 py-10">
        <div className="mb-6 flex justify-end">{langToggle}</div>
        <div className="card text-center">
          <h1 className="text-xl font-semibold">{tt.notFoundTitle}</h1>
          <p className="mt-2 text-muted">{tt.notFoundBody}</p>
          <Link href="/" className="btn-primary mt-6">
            {tt.joinAgain}
          </Link>
        </div>
      </main>
    );
  }

  const topic = lang === "id" ? ticket.topicIdName : ticket.topicEn;
  const called = ticket.status === "called";
  const live = ticket.status === "waiting" || called;

  return (
    <main className="mx-auto w-full max-w-md px-4 py-6 sm:py-10">
      <div className="mb-4 flex items-center justify-between gap-3">
        <span className="flex items-center gap-2 text-xs text-muted">
          {live && <span className="h-2 w-2 animate-pulse rounded-full bg-green-600" aria-hidden />}
          {live ? tt.live : ""}
        </span>
        {langToggle}
      </div>

      <section
        className={`rounded-3xl border p-6 text-center transition ${
          called ? "animate-[pulse_1.5s_ease-in-out_infinite] border-accent bg-accent text-white" : "border-line bg-surface"
        }`}
        aria-live="polite"
      >
        <p className={`text-sm font-medium uppercase tracking-wide ${called ? "text-white/80" : "text-muted"}`}>
          {tt.yourNumber}
        </p>
        <p className="mt-1 text-7xl font-bold tabular-nums tracking-tight sm:text-8xl">{ticket.label}</p>
        <p className={`mt-2 text-sm ${called ? "text-white/90" : "text-muted"}`}>
          {tt.topic}: <span className="font-medium">{topic}</span>
          {ticket.firstName && <> · {ticket.firstName}</>}
        </p>

        <div className={`mt-6 rounded-2xl p-4 ${called ? "bg-white/15" : "bg-canvas"}`}>
          {ticket.status === "waiting" && (
            <>
              <p className="text-lg font-semibold">{ticket.ahead === 0 ? tt.next : tt.waitingTitle}</p>
              {ticket.ahead > 0 && <p className="mt-1 text-2xl font-bold">{tt.ahead(ticket.ahead)}</p>}
              <p className="mt-1 text-sm text-muted">{tt.wait(ticket.waitMinutes)}</p>
            </>
          )}
          {called && (
            <>
              <p className="text-2xl font-bold">🔔 {tt.calledTitle}</p>
              {ticket.goTo ? (
                <p className="mt-2 text-lg">
                  {tt.goTo} <span className="font-bold">{ticket.goTo}</span>
                </p>
              ) : (
                <p className="mt-2">{tt.goToFallback}</p>
              )}
            </>
          )}
          {ticket.status === "done" && (
            <>
              <p className="text-lg font-semibold">{tt.doneTitle}</p>
              <p className="mt-1 text-sm text-muted">{tt.doneBody}</p>
            </>
          )}
          {ticket.status === "no_show" && (
            <>
              <p className="text-lg font-semibold">{tt.noShowTitle}</p>
              <p className="mt-1 text-sm text-muted">{tt.noShowBody}</p>
            </>
          )}
        </div>
      </section>

      {ticket.status === "waiting" && (
        <section className="card mt-4 space-y-3 text-sm">
          <h2 className="font-semibold">{tt.notifyTitle}</h2>
          {(notify === "off" || notify === "working") && (
            <button type="button" onClick={turnOn} disabled={notify === "working"} className="btn-primary w-full">
              🔔 {notify === "working" ? tt.notifyWorking : tt.notifyOn}
            </button>
          )}
          {notify === "on" && <p className="rounded-lg bg-green-50 px-3 py-2 text-green-800">✓ {tt.notifyIsOn}</p>}
          {notify === "blocked" && <p className="text-muted">{tt.notifyBlocked}</p>}
          {notify === "unsupported" && <p className="text-muted">{tt.notifyUnsupported}</p>}
          {notify === "ios-install" && <p className="rounded-lg bg-accent-soft px-3 py-2">{tt.iosHint}</p>}
          <p className="text-muted">{tt.keepOpen}</p>
          <button
            type="button"
            onClick={() => {
              unlockAudio();
              ring();
            }}
            className="btn-small"
          >
            🔊 {tt.testSound}
          </button>
        </section>
      )}

      {(ticket.status === "done" || ticket.status === "no_show") && (
        <div className="mt-6 text-center">
          <Link href="/" className="btn-secondary">
            {tt.joinAgain}
          </Link>
        </div>
      )}
    </main>
  );
}
