"use client";

import { useActionState, useState } from "react";
import { sendLoginLink, signInWithPassword, type LoginState } from "./actions";

export default function LoginForm({ initialError }: { initialError?: string }) {
  const [mode, setMode] = useState<"password" | "link">("password");
  const [pwState, pwAction, pwPending] = useActionState<LoginState, FormData>(signInWithPassword, {
    error: initialError,
  });
  const [linkState, linkAction, linkPending] = useActionState<LoginState, FormData>(sendLoginLink, {});

  if (mode === "link") {
    if (linkState.sent) {
      return (
        <div className="card text-center">
          <h2 className="text-lg font-semibold">Check your email</h2>
          <p className="mt-2 text-sm text-muted">
            If this email is on the instructor list, a sign-in link is on its way. Open it on this device.
          </p>
          <button type="button" className="btn-secondary mt-4" onClick={() => setMode("password")}>
            Back to password sign-in
          </button>
        </div>
      );
    }
    return (
      <form action={linkAction} className="card space-y-4">
        <p className="text-sm text-muted">
          We&apos;ll email you a one-time sign-in link. Only a few links can be sent per hour, so use this only if you
          can&apos;t sign in with your password.
        </p>
        <label className="block">
          <span className="label">Email</span>
          <input name="email" type="email" required autoComplete="email" className="input mt-1" />
        </label>
        <ErrorBox text={linkState.error} />
        <button type="submit" disabled={linkPending} className="btn-primary w-full">
          {linkPending ? "Sending…" : "Email me a sign-in link"}
        </button>
        <button type="button" className="w-full text-sm text-muted hover:text-ink" onClick={() => setMode("password")}>
          Back to password sign-in
        </button>
      </form>
    );
  }

  return (
    <form action={pwAction} className="card space-y-4">
      <label className="block">
        <span className="label">Email</span>
        <input
          key={pwState.email ?? ""}
          name="email"
          type="email"
          required
          autoComplete="email"
          defaultValue={pwState.email}
          className="input mt-1"
        />
      </label>
      <label className="block">
        <span className="label">Password</span>
        <input name="password" type="password" required autoComplete="current-password" className="input mt-1" />
      </label>
      <ErrorBox text={pwState.error} />
      <button type="submit" disabled={pwPending} className="btn-primary w-full">
        {pwPending ? "Signing in…" : "Sign in"}
      </button>
      <button type="button" className="w-full text-sm text-muted hover:text-ink" onClick={() => setMode("link")}>
        No password yet? Email me a sign-in link
      </button>
    </form>
  );
}

function ErrorBox({ text }: { text?: string }) {
  if (!text) return null;
  return (
    <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
      {text}
    </p>
  );
}
