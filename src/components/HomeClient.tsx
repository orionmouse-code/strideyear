"use client";

import { useState, FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ThemeToggle } from "./ThemeToggle";
import { fmtCompact, parseStepInput } from "@/lib/analytics";

export interface UnlockedGroupSummary {
  id: string;
  slug: string;
  name: string;
  yearlyGoal: number;
  unit: string;
  memberCount: number;
}

interface HomeClientProps {
  initialGroups: UnlockedGroupSummary[];
  hasDemoGroup: boolean;
}

function slugPreview(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 36);
}

export function HomeClient({ initialGroups, hasDemoGroup }: HomeClientProps) {
  const router = useRouter();

  // Create group state
  const [groupName, setGroupName] = useState("");
  const [customSlug, setCustomSlug] = useState("");
  const [passcode, setPasscode] = useState("");
  const [goalInput, setGoalInput] = useState("3.2m");
  const [starterFriends, setStarterFriends] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  // Join group state
  const [joinCode, setJoinCode] = useState("");
  const [joinPasscode, setJoinPasscode] = useState("");
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);

  // Demo quick-enter state
  const [enteringDemo, setEnteringDemo] = useState(false);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setCreateError(null);

    const parsedGoal = parseStepInput(goalInput);
    if (goalInput.trim() && (Number.isNaN(parsedGoal) || !parsedGoal || parsedGoal < 10_000)) {
      setCreateError("Enter a valid yearly goal (e.g. 3.2m or 3200000).");
      return;
    }

    const initialMembers = starterFriends
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    setCreating(true);
    try {
      const res = await fetch("/api/groups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: groupName,
          slug: customSlug || undefined,
          passcode,
          yearlyGoal: parsedGoal ?? 3_200_000,
          initialMembers,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCreateError(data.error || "Could not create group.");
        setCreating(false);
        return;
      }
      router.push(`/g/${data.group.slug}`);
      router.refresh();
    } catch {
      setCreateError("Network error while creating group.");
      setCreating(false);
    }
  }

  function extractSlug(input: string): string {
    const trimmed = input.trim();
    const match = trimmed.match(/\/g\/([a-zA-Z0-9-]+)/);
    if (match) return match[1].toLowerCase();
    return slugPreview(trimmed);
  }

  async function handleJoin(e: FormEvent) {
    e.preventDefault();
    setJoinError(null);
    const slug = extractSlug(joinCode);
    if (!slug) {
      setJoinError("Enter a group invite code or paste an invite link.");
      return;
    }

    setJoining(true);
    try {
      const res = await fetch(`/api/groups/${encodeURIComponent(slug)}/unlock`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passcode: joinPasscode }),
      });
      const data = await res.json();
      if (!res.ok) {
        setJoinError(data.error || "Could not unlock group.");
        setJoining(false);
        return;
      }
      router.push(`/g/${slug}`);
      router.refresh();
    } catch {
      setJoinError("Network error while joining group.");
      setJoining(false);
    }
  }

  async function handleOpenDemo() {
    setEnteringDemo(true);
    try {
      await fetch("/api/groups/demo-crew/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passcode: "steps2026" }),
      });
      router.push("/g/demo-crew");
      router.refresh();
    } catch {
      router.push("/g/demo-crew");
    }
  }

  const effectiveSlug = customSlug ? slugPreview(customSlug) : slugPreview(groupName);

  return (
    <main className="container stack-lg">
      {/* Top Bar */}
      <header className="topbar">
        <div className="row">
          <div className="brand-mark" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 16v-2.38C4 11.5 2.97 10.5 3 8c.03-2.72 1.49-6 4.5-6C9.37 2 10 3.8 10 5.5c0 3.11-2 5.66-2 8.68V16a2 2 0 1 1-4 0Z" />
              <path d="M20 20v-2.38c0-2.12 1.03-3.12 1-5.62-.03-2.72-1.49-6-4.5-6C14.63 6 14 7.8 14 9.5c0 3.11 2 5.66 2 8.68V20a2 2 0 1 0 4 0Z" />
              <path d="M16 17h4" />
              <path d="M4 13h4" />
            </svg>
          </div>
          <div>
            <div style={{ fontWeight: 700, fontSize: 16, letterSpacing: "-0.02em" }}>StrideYear</div>
            <div className="text-xs muted">Yearly monthly step tracker for friend groups</div>
          </div>
        </div>
        <div className="row">
          {hasDemoGroup && (
            <button
              id="btn-try-demo"
              type="button"
              onClick={handleOpenDemo}
              disabled={enteringDemo}
              className="btn btn-secondary btn-sm"
            >
              {enteringDemo ? "Opening demo..." : "Explore Demo Crew →"}
            </button>
          )}
          <ThemeToggle />
        </div>
      </header>

      {/* Hero Intro */}
      <section className="hero-header">
        <h1 className="h1">Track your year in steps, together.</h1>
        <p className="muted" style={{ margin: 0, fontSize: 15 }}>
          Spin up a private group with an invite link and passcode—no accounts needed. Friends log their monthly step counts from any device and immediately see trends, pace forecasts, consistency scores, and head-to-head matchups.
        </p>
      </section>

      {/* Returning User's Unlocked Groups */}
      {initialGroups.length > 0 && (
        <section className="card stack-md">
          <div className="row-between">
            <div>
              <h2 className="h2">Your Groups</h2>
              <p className="text-xs muted" style={{ margin: "2px 0 0" }}>
                Unlocked on this device—jump right back in
              </p>
            </div>
            <span className="text-xs muted tabular">
              {initialGroups.length} group{initialGroups.length === 1 ? "" : "s"}
            </span>
          </div>
          <div className="grid-2">
            {initialGroups.map((g) => (
              <Link key={g.id} href={`/g/${g.slug}`} className="group-card-link">
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>{g.name}</div>
                  <div className="text-xs muted tabular">
                    /g/{g.slug} · {g.memberCount} member{g.memberCount === 1 ? "" : "s"} · Goal{" "}
                    {fmtCompact(g.yearlyGoal)}/yr
                  </div>
                </div>
                <span className="text-xs" style={{ color: "var(--primary)", fontWeight: 600 }}>
                  Open →
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Create & Join Forms */}
      <section className="grid-2">
        {/* Create Group */}
        <div className="card stack-md">
          <div>
            <h2 className="h2">Create a Friend Group</h2>
            <p className="text-xs muted" style={{ margin: "3px 0 0" }}>
              Set a shared passcode so only your crew can view and edit step counts.
            </p>
          </div>

          <form id="form-create-group" onSubmit={handleCreate} className="stack-sm">
            <div>
              <label htmlFor="create-name" className="label">
                Group Name
              </label>
              <input
                id="create-name"
                type="text"
                className="input"
                placeholder="e.g. Weekend Walkers"
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                required
                maxLength={48}
              />
            </div>

            <div className="grid-2" style={{ gap: 10 }}>
              <div>
                <label htmlFor="create-slug" className="label">
                  Invite Link Code (optional)
                </label>
                <input
                  id="create-slug"
                  type="text"
                  className="input mono"
                  placeholder={effectiveSlug || "weekend-walkers"}
                  value={customSlug}
                  onChange={(e) => setCustomSlug(e.target.value)}
                  maxLength={36}
                />
              </div>
              <div>
                <label htmlFor="create-goal" className="label">
                  Yearly Goal / Person
                </label>
                <input
                  id="create-goal"
                  type="text"
                  className="input tabular"
                  placeholder="3.2m"
                  value={goalInput}
                  onChange={(e) => setGoalInput(e.target.value)}
                />
              </div>
            </div>

            {effectiveSlug && (
              <div className="text-xs muted">
                Invite URL preview: <span className="mono">/g/{effectiveSlug}</span>
              </div>
            )}

            <div>
              <label htmlFor="create-passcode" className="label">
                Group Passcode (min 4 characters)
              </label>
              <input
                id="create-passcode"
                type="password"
                className="input"
                placeholder="Share this with your friends"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                required
                minLength={4}
                maxLength={64}
              />
            </div>

            <div>
              <label htmlFor="create-members" className="label">
                Starting Friends (optional, comma-separated)
              </label>
              <input
                id="create-members"
                type="text"
                className="input"
                placeholder="e.g. Alex, Maya, Jordan, Priya"
                value={starterFriends}
                onChange={(e) => setStarterFriends(e.target.value)}
              />
            </div>

            {createError && <div className="alert-error">{createError}</div>}

            <button
              id="btn-create-group"
              type="submit"
              disabled={creating}
              className="btn btn-primary"
              style={{ marginTop: 4 }}
            >
              {creating ? "Creating group..." : "Create Group & Open Tracker"}
            </button>
          </form>
        </div>

        {/* Join Group + How it works */}
        <div className="stack-md">
          <div className="card stack-md">
            <div>
              <h2 className="h2">Join an Existing Group</h2>
              <p className="text-xs muted" style={{ margin: "3px 0 0" }}>
                Paste the invite link or group code your friend sent you.
              </p>
            </div>

            <form id="form-join-group" onSubmit={handleJoin} className="stack-sm">
              <div>
                <label htmlFor="join-code" className="label">
                  Invite Link or Group Code
                </label>
                <input
                  id="join-code"
                  type="text"
                  className="input mono"
                  placeholder="e.g. demo-crew or https://.../g/demo-crew"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value)}
                  required
                />
              </div>

              <div>
                <label htmlFor="join-passcode" className="label">
                  Group Passcode
                </label>
                <input
                  id="join-passcode"
                  type="password"
                  className="input"
                  placeholder="Enter group passcode"
                  value={joinPasscode}
                  onChange={(e) => setJoinPasscode(e.target.value)}
                  required
                />
              </div>

              {joinError && <div className="alert-error">{joinError}</div>}

              <button
                id="btn-join-group"
                type="submit"
                disabled={joining}
                className="btn btn-secondary"
                style={{ marginTop: 4 }}
              >
                {joining ? "Unlocking..." : "Unlock & Join Group"}
              </button>
            </form>
          </div>

          {hasDemoGroup && (
            <div className="card-subtle stack-sm">
              <div className="row-between">
                <span className="h3">Try the preloaded 2026 demo</span>
                <span className="text-xs mono muted">/g/demo-crew</span>
              </div>
              <p className="text-xs muted" style={{ margin: 0 }}>
                See 5 friends across 11 logged months with interactive trend lines, cumulative race charts, consistency scores, and head-to-head matchups. Passcode:{" "}
                <span className="mono">steps2026</span>
              </p>
              <div>
                <button
                  id="btn-card-demo"
                  type="button"
                  onClick={handleOpenDemo}
                  disabled={enteringDemo}
                  className="btn btn-secondary btn-sm"
                >
                  {enteringDemo ? "Opening..." : "Open Demo Group"}
                </button>
              </div>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
