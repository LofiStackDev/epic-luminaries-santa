"use client";

import { useEffect, useRef, useState } from "react";
import { CALL_SECONDS } from "@/lib/voice/limits";

type Props = {
  name: string;
  /** Rejects with a message to show if the address isn't accepted. */
  onSubmit: (email: string) => Promise<void>;
  onClose: () => void;
};

/** The popup at the end of the free minutes: more time for an email address. */
export default function MoreTime({ name, onSubmit, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mins = CALL_SECONDS / 60;

  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
    return () => d?.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="more-time"
      aria-labelledby="more-time-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            await onSubmit(email);
          } catch (err) {
            setError((err as Error).message);
            setBusy(false);
          }
        }}
      >
        <h2 id="more-time-title">Keep talking to {name}?</h2>
        <p>Your {mins} minutes are up. Enter an email address to get {mins} more.</p>
        <label htmlFor="more-time-email">Email address</label>
        <input
          id="more-time-email"
          type="email"
          name="email"
          autoComplete="email"
          required
          maxLength={254}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-describedby="more-time-note"
        />
        {error && (
          <p className="more-time-error" role="alert">
            {error}
          </p>
        )}
        <p id="more-time-note" className="more-time-note">
          Children: please ask a grown-up to enter theirs. Epic Luminaries saves this address with a short summary of the call. {name} never sees it.
        </p>
        <div className="more-time-actions">
          <button type="button" className="btn-end" onClick={onClose} disabled={busy}>
            End call
          </button>
          <button type="submit" className="btn-red" disabled={busy || !email.trim()}>
            {busy ? "Connecting…" : `Get ${mins} more minutes`}
          </button>
        </div>
      </form>
    </dialog>
  );
}
