"use client";

import { useState, FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ThemeToggle } from "./ThemeToggle";

interface PasscodeGateProps {
  slug: string;
  groupName: string;
}

export function PasscodeGate({ slug, groupName }: PasscodeGateProps) {
  const router = useRouter();
  const [passcode, setPasscode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const isDemo = slug === "demo-crew";

  async function submitPasscode(code: string) {
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/groups/${encodeURIComponent(slug)}/unlock`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passcode: code }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Incorrect passcode.");
        setSubmitting(false);
        return;
      }
      router.refresh();
    } catch {
      setError("Network error while verifying passcode.");
      setSubmitting(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    submitPasscode(passcode);
  }

  return (
    <main className="container" style={{ maxWidth: 480, paddingTop: 48 }}>
      <div className="row-between" style={{ marginBottom: 24 }}>
        <Link href="/" className="btn btn-ghost btn-sm">
          ← All Groups
        </Link>
        <ThemeToggle />
      </div>

      <div className="card stack-md">
        <div className="stack-sm" style={{ gap: 4 }}>
          <div className="text-xs mono muted">/g/{slug}</div>
          <h1 className="h1" style={{ fontSize: 24 }}>
            {groupName}
          </h1>
          <p className="text-sm muted" style={{ margin: 0 }}>
            Enter your group passcode to view standings and log monthly steps. You’ll stay unlocked on this device.
          </p>
        </div>

        <form id="form-unlock-group" onSubmit={handleSubmit} className="stack-sm">
          <div>
            <label htmlFor="gate-passcode" className="label">
              Group Passcode
            </label>
            <input
              id="gate-passcode"
              type="password"
              className="input"
              placeholder="Enter passcode"
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              autoFocus
              required
            />
          </div>

          {error && <div className="alert-error">{error}</div>}

          <button
            id="btn-unlock-submit"
            type="submit"
            disabled={submitting}
            className="btn btn-primary"
          >
            {submitting ? "Unlocking..." : "Unlock Group"}
          </button>
        </form>

        {isDemo && (
          <div className="card-subtle row-between">
            <span className="text-xs muted">
              Demo passcode: <strong className="mono">steps2026</strong>
            </span>
            <button
              id="btn-fill-demo-passcode"
              type="button"
              onClick={() => submitPasscode("steps2026")}
              disabled={submitting}
              className="btn btn-secondary btn-sm"
            >
              One-click unlock
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
