"use client";

import { useActionState } from "react";
import { sendLoginLink, type LoginState } from "./actions";

export default function LoginForm({ initialError }: { initialError?: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(sendLoginLink, { error: initialError });

  if (state.sent) {
    return (
      <div className="card text-center">
        <h2 className="text-lg font-semibold">Check your email</h2>
        <p className="mt-2 text-sm text-muted">
          If this email is on the instructor list, a sign-in link is on its way. Open it on this device.
        </p>
      </div>
    );
  }

  return (
    <form action={action} className="card space-y-4">
      <label className="block">
        <span className="label">Email</span>
        <input name="email" type="email" required autoComplete="email" className="input mt-1" />
      </label>
      {state.error && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={pending} className="btn-primary w-full">
        {pending ? "Sending…" : "Send sign-in link"}
      </button>
    </form>
  );
}
