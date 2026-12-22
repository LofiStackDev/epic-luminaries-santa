"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { SITE_URL } from "@/lib/site";
import { EMAIL_RE } from "@/lib/voice/limits";
import { sealLetter } from "./motion";

const FEATURES: [value: string, label: string, icon: ReactNode][] = [
  [
    "talk",
    "Talk with great minds",
    <path
      key="i"
      d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z"
    />,
  ],
  [
    "books",
    "Read the holy books",
    <path key="i" d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5zM4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5" />,
  ],
  [
    "memorial",
    "Memorial Corner",
    <path
      key="i"
      d="M12 21s-7.5-4.6-9.4-9.2C1.2 8.4 3.3 4.5 7 4.5c2.1 0 3.6 1.2 5 3 1.4-1.8 2.9-3 5-3 3.7 0 5.8 3.9 4.4 7.3C19.5 16.4 12 21 12 21z"
    />,
  ],
  ["all", "All three", <path key="i" d="M12 2v20M2 12h20M4.9 4.9l14.2 14.2M19.1 4.9 4.9 19.1" />],
];

/** The signup form, written as a letter from the North Pole. */
export default function Letter() {
  const card = useRef<HTMLDivElement>(null);
  const success = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sealed, setSealed] = useState(false);

  useEffect(() => {
    if (!sealed) return;
    success.current?.focus({ preventScroll: true });
    return sealLetter(card.current!);
  }, [sealed]);

  const submit = async (form: HTMLFormElement) => {
    const data = new FormData(form);
    const email = String(data.get("email")).trim();
    const complain = (message: string, field: string) => {
      setError(message);
      (form.elements.namedItem(field) as HTMLElement).focus();
    };
    if (!EMAIL_RE.test(email)) return complain("Please enter a valid email address.", "email");
    if (!data.get("consent")) return complain("Please tick the box to join.", "consent");
    setError("");
    setBusy(true);
    try {
      const res = await fetch("/api/wishlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          feature: data.get("feature"),
          consent: true,
          source: new URLSearchParams(location.search).get("from"),
          website: data.get("website"),
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error);
      setSealed(true);
    } catch (e) {
      setError((e as Error).message || "Sorry, we couldn't save that just now. Please try again in a moment.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="letter" id="wish-card" ref={card}>
      <div className="letter-edge" aria-hidden="true" />
      {sealed ? (
        <div className="letter-success" ref={success} tabIndex={-1}>
          <div className="seal" aria-hidden="true">
            <span>EL</span>
          </div>
          <h3>You&apos;re on the list</h3>
          <p>Merry Christmas. We&apos;ll write to you when it opens.</p>
          <div className="actions">
            <a className="btn btn-primary" href={SITE_URL}>
              Explore Epic Luminaries
            </a>
            <Link className="btn btn-quiet" href="/chat/santa">
              Call Santa again
            </Link>
          </div>
        </div>
      ) : (
        <form
          className="letter-form"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void submit(e.currentTarget);
          }}
        >
          <p className="letter-k">North Pole · Wishlist</p>
          <h2 className="letter-title">Join the wishlist</h2>
          <p className="letter-sub">One email when it opens for you. No spam, and you can leave any time.</p>
          <fieldset className="pick">
            <legend>What would you use first?</legend>
            {FEATURES.map(([value, label, icon]) => (
              <label key={value} className="pick-opt">
                <input type="radio" name="feature" value={value} />
                <span>
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    {icon}
                  </svg>
                  {label}
                </span>
              </label>
            ))}
          </fieldset>
          <div className="field">
            <label htmlFor="email">Email address</label>
            <input id="email" name="email" type="email" inputMode="email" autoComplete="email" maxLength={254} placeholder="you@example.com" />
          </div>
          {/* Only bots see and fill this one. */}
          <label className="hp" aria-hidden="true">
            Website <input type="text" name="website" tabIndex={-1} autoComplete="off" />
          </label>
          <label className="check">
            <input type="checkbox" name="consent" />
            <span className="box" aria-hidden="true" />
            <span>I&apos;m 13 or older, or I&apos;m a parent adding my own email, and I&apos;m happy to get emails from Epic Luminaries about this.</span>
          </label>
          <div className="letter-foot">
            <button className="btn btn-primary btn-seal" type="submit" disabled={busy}>
              <span className="seal-mini" aria-hidden="true" />
              <span className="btn-label">{busy ? "Sealing…" : "Seal & add me to the wishlist"}</span>
            </button>
          </div>
          <p className="form-msg" role="alert">
            {error}
          </p>
        </form>
      )}
    </div>
  );
}
