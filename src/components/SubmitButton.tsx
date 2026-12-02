"use client";

import { useFormStatus } from "react-dom";

/** A form button that disables itself while the action runs, so a double tap can't call two people. */
export default function SubmitButton({
  children,
  className,
  name,
  value,
  pendingText,
}: {
  children: React.ReactNode;
  className?: string;
  name?: string;
  value?: string;
  pendingText?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" name={name} value={value} disabled={pending} className={className}>
      {pending && pendingText ? pendingText : children}
    </button>
  );
}
