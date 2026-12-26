"use client";

import { useState, useMemo, useRef, useEffect, FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  type GroupDTO,
  type DistanceUnit,
  type EditLogDTO,
  MONTHS,
  MONTHS_FULL,
  CHART_COLOR_VARS,
  computeAnalytics,
  daysInMonth,
  fmtCompact,
  fmtDistance,
  fmtNum,
  memberColorVar,
  parseStepInput,
} from "@/lib/analytics";
import { ThemeToggle } from "./ThemeToggle";
import { TrendChart, Sparkline, type ChartMode } from "./TrendChart";
import { EditHistoryPanel, RecentEditsCard } from "./EditHistoryPanel";

type TabKey = "overview" | "log" | "analyses" | "history" | "settings";

interface GroupWorkspaceProps {
  initialGroup: GroupDTO;
}

export function GroupWorkspace({ initialGroup }: GroupWorkspaceProps) {
  const router = useRouter();
  const [group, setGroup] = useState<GroupDTO>(initialGroup);
  const [year, setYear] = useState<number>(2026);
  const [activeTab, setActiveTab] = useState<TabKey>("overview");
  const [chartMode, setChartMode] = useState<ChartMode>("monthly");
  const [showGoalLine, setShowGoalLine] = useState(true);
  const [showAvgLine, setShowAvgLine] = useState(true);
  const [hiddenIds, setHiddenIds] = useState<Set<string>>(new Set());

  // Optional "Editing as" name persisted per group on this device
  const [actorName, setActorName] = useState<string>("");
  const [refreshingHistory, setRefreshingHistory] = useState<boolean>(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(`strideyear_actor_${initialGroup.slug}`);
      if (saved) setActorName(saved);
    } catch {
      // ignore storage errors
    }
  }, [initialGroup.slug]);

  function handleChangeActorName(nextName: string) {
    setActorName(nextName);
    try {
      const key = `strideyear_actor_${group.slug}`;
      if (nextName) localStorage.setItem(key, nextName);
      else localStorage.removeItem(key);
    } catch {
      // ignore storage errors
    }
  }

  // Quick log form
  const [qlMemberId, setQlMemberId] = useState<string>(initialGroup.members[0]?.id ?? "");
  const [qlMonth, setQlMonth] = useState<number>(11);
  const [qlSteps, setQlSteps] = useState<string>("");
  const [saving, setSaving] = useState<boolean>(false);

  // Matrix cell draft state (keyed by `${memberId}-${month}`)
  const [cellDrafts, setCellDrafts] = useState<Record<string, string>>({});

  // Head-to-head selectors
  const [h2hA, setH2hA] = useState<string>(initialGroup.members[0]?.id ?? "");
  const [h2hB, setH2hB] = useState<string>(initialGroup.members[1]?.id ?? "");

  // Settings / Friends forms
  const [newFriendName, setNewFriendName] = useState("");
  const [newFriendGoal, setNewFriendGoal] = useState("");
  const [groupNameInput, setGroupNameInput] = useState(initialGroup.name);
  const [groupGoalInput, setGroupGoalInput] = useState(fmtNum(initialGroup.yearlyGoal));
  const [newPasscode, setNewPasscode] = useState("");
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  // Toast
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const quickStepsInputRef = useRef<HTMLInputElement>(null);

  function showToast(msg: string) {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2800);
  }

  const data = useMemo(
    () => computeAnalytics(group.members, year, group.yearlyGoal),
    [group.members, year, group.yearlyGoal]
  );

  // Ensure selected quick-log & H2H member IDs remain valid
  const activeQlMemberId = group.members.some((m) => m.id === qlMemberId)
    ? qlMemberId
    : group.members[0]?.id ?? "";

  const activeH2hA = group.members.some((m) => m.id === h2hA)
    ? h2hA
    : data.standings[0]?.member.id ?? "";

  const activeH2hB =
    group.members.some((m) => m.id === h2hB) && h2hB !== activeH2hA
      ? h2hB
      : (data.standings.find((x) => x.member.id !== activeH2hA) ?? data.standings[1])?.member.id ?? "";

  // ==================== API MUTATIONS ====================
  async function apiRequest(url: string, init: RequestInit): Promise<GroupDTO | null> {
    setSaving(true);
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (actorName.trim()) {
        headers["x-stride-actor"] = actorName.trim();
      }
      const res = await fetch(url, {
        ...init,
        headers: { ...headers, ...(init.headers as Record<string, string> | undefined) },
      });
      const json = await res.json();
      if (!res.ok) {
        showToast(json.error || "Request failed");
        return null;
      }
      if (json.group) {
        setGroup(json.group);
        return json.group as GroupDTO;
      }
      return null;
    } catch {
      showToast("Network error — changes were not saved");
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function saveStepEntry(
    memberId: string,
    month: number,
    steps: number | null,
    targetYear = year,
    isRevert = false
  ) {
    const updated = await apiRequest(`/api/groups/${encodeURIComponent(group.slug)}/steps`, {
      method: "PUT",
      body: JSON.stringify({ memberId, year: targetYear, month, steps, isRevert }),
    });
    if (updated) {
      const mName = updated.members.find((m) => m.id === memberId)?.name ?? "";
      if (isRevert) {
        showToast(
          steps === null
            ? `Reverted ${mName} (${MONTHS[month]} ${targetYear}) to empty`
            : `Reverted ${mName} (${MONTHS[month]} ${targetYear}) to ${fmtNum(steps)}`
        );
      } else {
        showToast(
          steps === null
            ? `Cleared ${MONTHS[month]} for ${mName}`
            : `Saved ${fmtNum(steps)} steps for ${mName} (${MONTHS[month]})`
        );
      }
    }
  }

  async function handleRevertStep(log: EditLogDTO) {
    if (!log.memberId || log.year === null || log.month === null) return;
    await saveStepEntry(log.memberId, log.month, log.previousValue, log.year, true);
  }

  async function handleRefreshHistory() {
    setRefreshingHistory(true);
    try {
      const res = await fetch(`/api/groups/${encodeURIComponent(group.slug)}/history`);
      const json = await res.json();
      if (res.ok && json.group) {
        setGroup(json.group);
        showToast("History refreshed");
      } else {
        showToast(json.error || "Could not refresh history");
      }
    } catch {
      showToast("Network error while refreshing");
    } finally {
      setRefreshingHistory(false);
    }
  }

  async function handleQuickLogSubmit(e: FormEvent) {
    e.preventDefault();
    if (!activeQlMemberId) return;
    const parsed = parseStepInput(qlSteps);
    if (parsed === null || Number.isNaN(parsed)) {
      showToast("Enter a valid step count (e.g. 285000 or 285k)");
      return;
    }
    await saveStepEntry(activeQlMemberId, qlMonth, parsed);
    setQlSteps("");
  }

  async function handleToggleUnit() {
    const nextUnit: DistanceUnit = group.unit === "mi" ? "km" : "mi";
    const updated = await apiRequest(`/api/groups/${encodeURIComponent(group.slug)}`, {
      method: "PATCH",
      body: JSON.stringify({ unit: nextUnit }),
    });
    if (updated) {
      showToast(`Distance unit set to ${nextUnit === "km" ? "kilometers" : "miles"}`);
    }
  }

  async function handleAddFriend(e: FormEvent) {
    e.preventDefault();
    const name = newFriendName.trim();
    if (!name) return;

    let yearlyGoal: number | null = null;
    if (newFriendGoal.trim()) {
      const parsed = parseStepInput(newFriendGoal);
      if (Number.isNaN(parsed) || !parsed || parsed < 10_000) {
        showToast("Enter a valid yearly goal (e.g. 3m) or leave blank");
        return;
      }
      yearlyGoal = parsed;
    }

    const updated = await apiRequest(`/api/groups/${encodeURIComponent(group.slug)}/members`, {
      method: "POST",
      body: JSON.stringify({ name, yearlyGoal }),
    });
    if (updated) {
      setNewFriendName("");
      setNewFriendGoal("");
      showToast(`Added ${name} to ${group.name}`);
    }
  }

  async function handleUpdateMember(
    memberId: string,
    patch: { name?: string; yearlyGoal?: number | null; colorIndex?: number },
    msg?: string
  ) {
    const updated = await apiRequest(
      `/api/groups/${encodeURIComponent(group.slug)}/members/${encodeURIComponent(memberId)}`,
      {
        method: "PATCH",
        body: JSON.stringify(patch),
      }
    );
    if (updated && msg) showToast(msg);
  }

  async function handleDeleteMember(memberId: string) {
    const targetName = group.members.find((m) => m.id === memberId)?.name ?? "member";
    const updated = await apiRequest(
      `/api/groups/${encodeURIComponent(group.slug)}/members/${encodeURIComponent(memberId)}`,
      { method: "DELETE" }
    );
    if (updated) {
      setPendingDeleteId(null);
      setHiddenIds((prev) => {
        const next = new Set(prev);
        next.delete(memberId);
        return next;
      });
      showToast(`Removed ${targetName}`);
    }
  }

  async function handleSaveGroupSettings(e: FormEvent) {
    e.preventDefault();
    const parsedGoal = parseStepInput(groupGoalInput);
    if (Number.isNaN(parsedGoal) || !parsedGoal || parsedGoal < 10_000) {
      showToast("Enter a valid positive yearly goal (e.g. 3.2m)");
      return;
    }

    const payload: { name?: string; yearlyGoal?: number; newPasscode?: string } = {
      name: groupNameInput.trim() || group.name,
      yearlyGoal: parsedGoal,
    };
    if (newPasscode.trim()) {
      if (newPasscode.trim().length < 4) {
        showToast("New passcode must be at least 4 characters");
        return;
      }
      payload.newPasscode = newPasscode.trim();
    }

    const updated = await apiRequest(`/api/groups/${encodeURIComponent(group.slug)}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
    if (updated) {
      setGroupNameInput(updated.name);
      setGroupGoalInput(fmtNum(updated.yearlyGoal));
      setNewPasscode("");
      showToast(payload.newPasscode ? "Updated group settings & passcode" : "Updated group settings");
    }
  }

  async function handleLockDevice() {
    await fetch(`/api/groups/${encodeURIComponent(group.slug)}/unlock`, { method: "DELETE" });
    router.push("/");
    router.refresh();
  }

  async function handleCopyInvite() {
    const inviteUrl = `${window.location.origin}/g/${group.slug}`;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      showToast(`Copied invite link: ${inviteUrl}`);
    } catch {
      showToast(`Share link: ${inviteUrl}`);
    }
  }

  function handleExportCsv() {
    const header = ["Friend", ...MONTHS, "YTD Total", "Daily Avg"];
    const rows = data.perMember.map((item) => [
      `"${item.member.name.replace(/"/g, '""')}"`,
      ...item.raw.map((v) => (typeof v === "number" ? String(v) : "")),
      String(item.total),
      String(Math.round(item.dailyAvg)),
    ]);
    const csv = [header.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${group.slug}-${year}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Exported ${year} CSV`);
  }

  function toggleFriendFilter(memberId: string) {
    setHiddenIds((prev) => {
      const next = new Set(prev);
      if (next.has(memberId)) next.delete(memberId);
      else next.add(memberId);
      return next;
    });
  }

  // Quick-log live preview
  const qlParsed = qlSteps.trim() ? parseStepInput(qlSteps) : null;
  const qlDays = daysInMonth(year, qlMonth);

  // KPI metrics
  const leader = data.standings[0];
  const runnerUp = data.standings[1];
  const leadMargin = leader && runnerUp && leader.total > 0 ? leader.total - runnerUp.total : null;
  const groupDailyAvg = data.avgPerLoggedEntry > 0 ? data.avgPerLoggedEntry / 30.4375 : 0;

  // Head-to-head calculations
  const h2hPair = useMemo(() => {
    const a = data.perMember.find((x) => x.member.id === activeH2hA);
    const b = data.perMember.find((x) => x.member.id === activeH2hB);
    if (!a || !b || a.member.id === b.member.id) return null;
    let aWins = 0;
    let bWins = 0;
    let ties = 0;
    let shared = 0;
    const maxVal = Math.max(...a.raw.map((v) => v ?? 0), ...b.raw.map((v) => v ?? 0), 1);
    const rows: { m: number; va: number; vb: number; hasA: boolean; hasB: boolean }[] = [];
    for (let m = 0; m < 12; m++) {
      const va = a.raw[m];
      const vb = b.raw[m];
      if (typeof va === "number" && typeof vb === "number") {
        shared++;
        if (va > vb) aWins++;
        else if (vb > va) bWins++;
        else ties++;
      }
      if (typeof va === "number" || typeof vb === "number") {
        rows.push({ m, va: va ?? 0, vb: vb ?? 0, hasA: typeof va === "number", hasB: typeof vb === "number" });
      }
    }
    return { a, b, aWins, bWins, ties, shared, maxVal, rows };
  }, [data.perMember, activeH2hA, activeH2hB]);

  // Seasonal highlights
  const maxQ = Math.max(...data.quarters.map((q) => q.avgPerPersonMonth), 1);
  const activeQs = data.quarters.filter((q) => q.entries > 0);
  const bestQ =
    activeQs.length > 0
      ? activeQs.reduce((best, q) => (q.avgPerPersonMonth > best.avgPerPersonMonth ? q : best))
      : null;
  const lowQ =
    activeQs.length > 0
      ? activeQs.reduce((low, q) => (q.avgPerPersonMonth < low.avgPerPersonMonth ? q : low))
      : null;

  return (
    <div className="container stack-lg">
      {/* Header */}
      <header className="topbar">
        <div className="row" style={{ minWidth: 0 }}>
          <Link href="/" className="btn btn-ghost btn-icon" title="All Groups" aria-label="All Groups">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="m15 18-6-6 6-6" />
            </svg>
          </Link>
          <div className="brand-mark" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 16v-2.38C4 11.5 2.97 10.5 3 8c.03-2.72 1.49-6 4.5-6C9.37 2 10 3.8 10 5.5c0 3.11-2 5.66-2 8.68V16a2 2 0 1 1-4 0Z" />
              <path d="M20 20v-2.38c0-2.12 1.03-3.12 1-5.62-.03-2.72-1.49-6-4.5-6C14.63 6 14 7.8 14 9.5c0 3.11 2 5.66 2 8.68V20a2 2 0 1 0 4 0Z" />
              <path d="M16 17h4" />
              <path d="M4 13h4" />
            </svg>
          </div>
          <div style={{ minWidth: 0 }}>
            <h1 className="h2" style={{ fontSize: 18 }}>
              {group.name}
            </h1>
            <div className="text-xs muted">
              <span className="mono">/g/{group.slug}</span> · {group.members.length} member
              {group.members.length === 1 ? "" : "s"}
              {saving ? " · Saving..." : ""}
            </div>
          </div>
        </div>

        <div className="row-wrap">
          <div className="year-picker" aria-label="Select year">
            <button
              id="btn-prev-year"
              type="button"
              onClick={() => setYear((y) => y - 1)}
              aria-label="Previous year"
            >
              ‹
            </button>
            <span id="current-year-label">{year}</span>
            <button
              id="btn-next-year"
              type="button"
              onClick={() => setYear((y) => y + 1)}
              aria-label="Next year"
            >
              ›
            </button>
          </div>

          <button
            id="btn-unit-toggle"
            type="button"
            onClick={handleToggleUnit}
            className="btn btn-secondary btn-sm"
          >
            {group.unit === "km" ? "Kilometers" : "Miles"}
          </button>

          <button
            id="btn-copy-invite"
            type="button"
            onClick={handleCopyInvite}
            className="btn btn-secondary btn-sm"
          >
            Share Link
          </button>

          <button
            id="btn-cta-log"
            type="button"
            onClick={() => {
              setActiveTab("log");
              setTimeout(() => quickStepsInputRef.current?.focus(), 40);
            }}
            className="btn btn-primary btn-sm"
          >
            + Log Steps
          </button>

          <ThemeToggle />
        </div>
      </header>

      {/* Tabs */}
      <nav className="tabs" role="tablist" aria-label="Workspace sections">
        {(
          [
            ["overview", "Overview & Trends"],
            ["log", "Monthly Log"],
            ["analyses", "Quick Analyses"],
            [
              "history",
              group.editLogs.length > 0
                ? `Edit History (${group.editLogs.length})`
                : "Edit History",
            ],
            ["settings", "Friends & Settings"],
          ] as [TabKey, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            id={`tab-${key}`}
            type="button"
            role="tab"
            aria-selected={activeTab === key}
            onClick={() => setActiveTab(key)}
            className={`tab ${activeTab === key ? "active" : ""}`}
          >
            {label}
          </button>
        ))}
      </nav>

      {/* ==================== TAB 1: OVERVIEW & TRENDS ==================== */}
      {activeTab === "overview" && (
        <section className="stack-lg">
          {/* KPI Grid */}
          <div className="grid-4">
            <div className="card stack-sm" style={{ gap: 4, padding: 16 }}>
              <div className="text-xs muted">Group Total ({year})</div>
              <div className="kpi-value tabular">{fmtCompact(data.groupTotal)}</div>
              <div className="text-xs muted tabular">
                {data.groupTotal > 0
                  ? `${fmtNum(data.groupTotal)} · ~${fmtDistance(data.groupTotal, group.unit)}`
                  : "No steps logged yet"}
              </div>
            </div>
            <div className="card stack-sm" style={{ gap: 4, padding: 16 }}>
              <div className="text-xs muted">Current Leader</div>
              <div className="kpi-value" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {leader && leader.total > 0 ? leader.member.name : "—"}
              </div>
              <div className="text-xs muted tabular">
                {leader && leader.total > 0
                  ? `${fmtCompact(leader.total)}${
                      leadMargin !== null && runnerUp && runnerUp.total > 0
                        ? ` · +${fmtCompact(leadMargin)} lead`
                        : ""
                    }`
                  : "Log steps to start the race"}
              </div>
            </div>
            <div className="card stack-sm" style={{ gap: 4, padding: 16 }}>
              <div className="text-xs muted">Avg Month / Person</div>
              <div className="kpi-value tabular">
                {data.avgPerLoggedEntry > 0 ? fmtCompact(data.avgPerLoggedEntry) : "—"}
              </div>
              <div className="text-xs muted tabular">
                {data.avgPerLoggedEntry > 0
                  ? `~${fmtNum(groupDailyAvg)} steps/day`
                  : "Across logged months"}
              </div>
            </div>
            <div className="card stack-sm" style={{ gap: 4, padding: 16 }}>
              <div className="text-xs muted">Peak Group Month</div>
              <div className="kpi-value">
                {data.peakMonth ? MONTHS_FULL[data.peakMonth.m] : "—"}
              </div>
              <div className="text-xs muted tabular">
                {data.peakMonth
                  ? `${fmtCompact(data.peakMonth.total)} total (${fmtCompact(data.peakMonth.avg)}/person)`
                  : "No monthly data yet"}
              </div>
            </div>
          </div>

          {/* Interactive Chart Card */}
          <div className="card stack-md">
            <div className="row-between">
              <div>
                <h2 className="h2">Monthly Step Trends</h2>
                <p className="text-xs muted" style={{ margin: "2px 0 0" }}>
                  Hover or tap any month to inspect totals, daily pace, and rankings
                </p>
              </div>
              <div className="row-wrap">
                <div className="segmented" role="group" aria-label="Chart display mode">
                  {(
                    [
                      ["monthly", "Monthly"],
                      ["cumulative", "Cumulative"],
                      ["stacked", "Group Bars"],
                    ] as [ChartMode, string][]
                  ).map(([mKey, mLabel]) => (
                    <button
                      key={mKey}
                      id={`mode-${mKey}`}
                      type="button"
                      onClick={() => setChartMode(mKey)}
                      className={`seg-btn ${chartMode === mKey ? "active" : ""}`}
                    >
                      {mLabel}
                    </button>
                  ))}
                </div>
                {chartMode !== "stacked" && (
                  <>
                    <label className="row text-xs muted" style={{ gap: 5, cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        checked={showGoalLine}
                        onChange={(e) => setShowGoalLine(e.target.checked)}
                        style={{ accentColor: "var(--primary)" }}
                      />
                      <span>Goal pace</span>
                    </label>
                    <label className="row text-xs muted" style={{ gap: 5, cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        checked={showAvgLine}
                        onChange={(e) => setShowAvgLine(e.target.checked)}
                        style={{ accentColor: "var(--primary)" }}
                      />
                      <span>Group avg</span>
                    </label>
                  </>
                )}
              </div>
            </div>

            {/* Friend Filter Chips */}
            <div className="row-wrap" style={{ gap: 6 }}>
              {group.members.length === 0 ? (
                <span className="text-xs muted">
                  Add friends in Friends &amp; Settings to begin tracking.
                </span>
              ) : (
                group.members.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => toggleFriendFilter(m.id)}
                    className={`chip ${hiddenIds.has(m.id) ? "is-hidden" : ""}`}
                  >
                    <span className="dot" style={{ backgroundColor: memberColorVar(m.colorIndex) }} />
                    <span>{m.name}</span>
                  </button>
                ))
              )}
            </div>

            <TrendChart
              data={data}
              groupGoal={group.yearlyGoal}
              mode={chartMode}
              showGoalLine={showGoalLine}
              showAvgLine={showAvgLine}
              hiddenIds={hiddenIds}
            />
          </div>

          {/* Standings + Takeaways */}
          <div className="grid-main-aside">
            <div className="card stack-md">
              <div className="row-between">
                <div>
                  <h2 className="h2">Yearly Standings &amp; Goal Pace</h2>
                  <p className="text-xs muted" style={{ margin: "2px 0 0" }}>
                    Ranked by logged steps with projected year-end totals
                  </p>
                </div>
                <span className="text-xs muted tabular">
                  Default goal: {fmtCompact(group.yearlyGoal)}/yr
                </span>
              </div>

              {data.standings.length === 0 ? (
                <div className="text-xs muted" style={{ padding: "24px 0", textAlign: "center" }}>
                  No members yet. Head to <strong>Friends &amp; Settings</strong> to add your group.
                </div>
              ) : (
                <div className="list-divide">
                  {data.standings.map((item, idx) => {
                    const col = memberColorVar(item.member.colorIndex);
                    const pct = Math.min(100, Math.max(0, item.goalPct));
                    return (
                      <div key={item.member.id} className="stack-sm" style={{ padding: "12px 0", gap: 8 }}>
                        <div className="row-between">
                          <div className="row" style={{ gap: 8 }}>
                            <span className="text-xs muted tabular" style={{ width: 22, fontWeight: 600 }}>
                              #{idx + 1}
                            </span>
                            <span className="dot" style={{ backgroundColor: col }} />
                            <span style={{ fontWeight: 600, fontSize: 14 }}>{item.member.name}</span>
                            {item.latestMomPct !== null ? (
                              <span
                                className="text-xs tabular"
                                style={{
                                  fontWeight: 600,
                                  color: item.latestMomPct >= 0 ? "var(--success)" : "var(--warning)",
                                }}
                              >
                                {item.latestMomPct >= 0 ? "+" : ""}
                                {item.latestMomPct.toFixed(0)}% MoM
                              </span>
                            ) : (
                              <span className="text-xs muted">{item.count} mo logged</span>
                            )}
                          </div>
                          <div className="row" style={{ gap: 16 }}>
                            <Sparkline raw={item.raw} color={col} />
                            <div style={{ textAlign: "right" }}>
                              <div className="tabular" style={{ fontWeight: 700, fontSize: 14 }}>
                                {fmtNum(item.total)}
                              </div>
                              <div className="text-xs muted tabular">
                                {fmtDistance(item.total, group.unit)} · {fmtCompact(item.dailyAvg)}/day
                              </div>
                            </div>
                          </div>
                        </div>
                        <div className="row" style={{ gap: 12 }}>
                          <div className="progress-track" style={{ flex: 1 }}>
                            <div
                              className="progress-fill"
                              style={{ width: `${pct.toFixed(1)}%`, backgroundColor: col }}
                            />
                          </div>
                          <span className="text-xs muted tabular" style={{ whiteSpace: "nowrap" }}>
                            {Math.round(item.goalPct)}% of {fmtCompact(item.goal)} · Pace:{" "}
                            <strong style={{ color: "var(--fg)" }}>{fmtCompact(item.projected)}</strong>
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Quick Takeaways */}
            <div className="card stack-md" style={{ justifyContent: "space-between" }}>
              <div className="stack-sm">
                <div className="row-between">
                  <h2 className="h2">Quick Takeaways</h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab("analyses")}
                    className="btn btn-ghost btn-sm"
                    style={{ color: "var(--primary)", padding: "4px 6px" }}
                  >
                    Full analysis →
                  </button>
                </div>

                {data.hottestStreak && (data.hottestStreak.slope ?? 0) > 0 && (
                  <div className="card-subtle">
                    <div className="text-xs muted" style={{ fontWeight: 600 }}>
                      Strongest upward trend
                    </div>
                    <div className="text-xs" style={{ marginTop: 2 }}>
                      <strong>{data.hottestStreak.member.name}</strong> is climbing at{" "}
                      <strong>+{fmtCompact(data.hottestStreak.slope)}/mo</strong> across{" "}
                      {data.hottestStreak.count} logged months.
                    </div>
                  </div>
                )}

                {data.mostConsistent && (
                  <div className="card-subtle">
                    <div className="text-xs muted" style={{ fontWeight: 600 }}>
                      Most consistent walker
                    </div>
                    <div className="text-xs" style={{ marginTop: 2 }}>
                      <strong>{data.mostConsistent.member.name}</strong> holds a{" "}
                      <strong>{data.mostConsistent.consistencyScore}%</strong> consistency score (±
                      {Math.round((data.mostConsistent.cv ?? 0) * 100)}% variation).
                    </div>
                  </div>
                )}

                {data.tightestRace && (
                  <div className="card-subtle">
                    <div className="text-xs muted" style={{ fontWeight: 600 }}>
                      Closest matchup
                    </div>
                    <div className="text-xs" style={{ marginTop: 2 }}>
                      <strong>{data.tightestRace.a.member.name}</strong> leads{" "}
                      <strong>{data.tightestRace.b.member.name}</strong> by just{" "}
                      <strong>{fmtNum(data.tightestRace.gap)}</strong> steps.
                    </div>
                  </div>
                )}

                {data.biggestSurge && (
                  <div className="card-subtle">
                    <div className="text-xs muted" style={{ fontWeight: 600 }}>
                      Biggest monthly jump
                    </div>
                    <div className="text-xs" style={{ marginTop: 2 }}>
                      <strong>{data.biggestSurge.memberName}</strong> surged{" "}
                      <strong>+{fmtCompact(data.biggestSurge.diff)}</strong> (+
                      {Math.round(data.biggestSurge.pct)}%) from {MONTHS[data.biggestSurge.fromM]} to{" "}
                      {MONTHS[data.biggestSurge.toM]}.
                    </div>
                  </div>
                )}

                {!data.hottestStreak && !data.mostConsistent && !data.biggestSurge && (
                  <div className="card-subtle text-xs muted">
                    Log 2–3 months of steps across your group to unlock momentum, consistency, and rivalry takeaways.
                  </div>
                )}
              </div>

              <div
                className="row-between text-xs muted"
                style={{ paddingTop: 12, borderTop: "1px solid var(--border)" }}
              >
                <span className="tabular">
                  {data.totalLoggedCells} of {data.possibleCells} friend-months logged
                </span>
                <button
                  type="button"
                  onClick={() => setActiveTab("log")}
                  className="btn btn-ghost btn-sm"
                  style={{ color: "var(--fg)", padding: "2px 6px" }}
                >
                  Update log
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ==================== TAB 2: MONTHLY LOG ==================== */}
      {activeTab === "log" && (
        <section className="stack-lg">
          {/* Quick Single Entry */}
          <div className="card stack-md">
            <div className="row-between">
              <div>
                <h2 className="h2">Quick Log Monthly Steps</h2>
                <p className="text-xs muted" style={{ margin: "2px 0 0" }}>
                  Enter exact numbers or shorthand like <span className="mono">285k</span> or{" "}
                  <span className="mono">310,500</span>. Saves directly to your shared database.
                </p>
              </div>
              {group.members.length > 0 && (
                <label className="row text-xs muted" style={{ gap: 6 }}>
                  <span>Editing as:</span>
                  <select
                    id="log-actor-select"
                    className="select"
                    style={{ width: "auto", padding: "5px 9px", fontSize: 12 }}
                    value={actorName}
                    onChange={(e) => handleChangeActorName(e.target.value)}
                  >
                    <option value="">Not set</option>
                    {group.members.map((m) => (
                      <option key={m.id} value={m.name}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            <form id="form-quick-log" onSubmit={handleQuickLogSubmit} className="quick-log-grid">
              <div>
                <label htmlFor="ql-member" className="label">
                  Friend
                </label>
                <select
                  id="ql-member"
                  className="select"
                  value={activeQlMemberId}
                  onChange={(e) => setQlMemberId(e.target.value)}
                  disabled={group.members.length === 0}
                >
                  {group.members.length === 0 ? (
                    <option value="">Add a friend first</option>
                  ) : (
                    group.members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div>
                <label htmlFor="ql-month" className="label">
                  Month ({year})
                </label>
                <select
                  id="ql-month"
                  className="select"
                  value={qlMonth}
                  onChange={(e) => setQlMonth(Number(e.target.value))}
                >
                  {MONTHS_FULL.map((name, idx) => (
                    <option key={name} value={idx}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="ql-steps" className="label">
                  Monthly Steps
                </label>
                <input
                  ref={quickStepsInputRef}
                  id="ql-steps"
                  type="text"
                  inputMode="decimal"
                  className="input tabular"
                  placeholder="e.g. 285000 or 285k"
                  value={qlSteps}
                  onChange={(e) => setQlSteps(e.target.value)}
                  required
                />
              </div>
              <button
                id="btn-ql-save"
                type="submit"
                disabled={saving || group.members.length === 0}
                className="btn btn-primary"
              >
                Save Steps
              </button>
            </form>

            {qlSteps.trim() !== "" && (
              <div className="text-xs muted tabular">
                {Number.isNaN(qlParsed) ? (
                  <span style={{ color: "var(--danger)" }}>
                    Invalid number — try 285000 or 285k
                  </span>
                ) : qlParsed !== null ? (
                  `= ${fmtNum(qlParsed)} steps · ~${fmtNum(qlParsed / qlDays)}/day across ${qlDays} days in ${MONTHS_FULL[qlMonth]} · ~${fmtDistance(qlParsed, group.unit)}`
                ) : null}
              </div>
            )}
          </div>

          {/* Editable Full-Year Matrix */}
          <div className="card stack-md">
            <div className="row-between">
              <div>
                <h2 className="h2">Full-Year Step Grid ({year})</h2>
                <p className="text-xs muted" style={{ margin: "2px 0 0" }}>
                  Click any cell to edit. Press Enter or click away to save; clear a cell to remove it.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab("settings")}
                className="btn btn-secondary btn-sm"
              >
                + Add Friend
              </button>
            </div>

            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th className="sticky-col" style={{ minWidth: 120 }}>
                      Friend
                    </th>
                    {MONTHS.map((m) => (
                      <th key={m} className="num">
                        {m}
                      </th>
                    ))}
                    <th className="num" style={{ color: "var(--fg)", fontWeight: 600 }}>
                      YTD Total
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.perMember.length === 0 ? (
                    <tr>
                      <td colSpan={14} className="muted" style={{ textAlign: "center", padding: 28 }}>
                        No friends yet. Add members in Friends &amp; Settings to start logging.
                      </td>
                    </tr>
                  ) : (
                    data.perMember.map((item) => {
                      const bestM = item.best && item.count >= 2 ? item.best.m : -1;
                      return (
                        <tr key={item.member.id}>
                          <td className="sticky-col">
                            <div className="row" style={{ gap: 8, fontWeight: 500 }}>
                              <span
                                className="dot"
                                style={{ backgroundColor: memberColorVar(item.member.colorIndex) }}
                              />
                              <span>{item.member.name}</span>
                            </div>
                          </td>
                          {item.raw.map((val, m) => {
                            const key = `${item.member.id}-${year}-${m}`;
                            const isEditing = Object.prototype.hasOwnProperty.call(cellDrafts, key);
                            const display = isEditing
                              ? cellDrafts[key]
                              : typeof val === "number"
                                ? fmtNum(val)
                                : "";
                            return (
                              <td key={m} style={{ padding: "4px 2px" }}>
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  className={`cell-input ${m === bestM ? "is-best" : ""}`}
                                  value={display}
                                  placeholder="—"
                                  aria-label={`${item.member.name} ${MONTHS_FULL[m]} ${year} steps`}
                                  onFocus={() => {
                                    setCellDrafts((prev) => ({
                                      ...prev,
                                      [key]: typeof val === "number" ? String(val) : "",
                                    }));
                                  }}
                                  onChange={(e) => {
                                    setCellDrafts((prev) => ({ ...prev, [key]: e.target.value }));
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                      e.currentTarget.blur();
                                    } else if (e.key === "Escape") {
                                      setCellDrafts((prev) => {
                                        const next = { ...prev };
                                        delete next[key];
                                        return next;
                                      });
                                      e.currentTarget.blur();
                                    }
                                  }}
                                  onBlur={async () => {
                                    const draft = cellDrafts[key];
                                    setCellDrafts((prev) => {
                                      const next = { ...prev };
                                      delete next[key];
                                      return next;
                                    });
                                    if (draft === undefined) return;
                                    const parsed = parseStepInput(draft);
                                    if (Number.isNaN(parsed)) {
                                      showToast("Enter a valid step count (e.g. 250000 or 250k)");
                                      return;
                                    }
                                    if (parsed !== val) {
                                      await saveStepEntry(item.member.id, m, parsed);
                                    }
                                  }}
                                />
                              </td>
                            );
                          })}
                          <td className="num" style={{ fontWeight: 700 }}>
                            {fmtNum(item.total)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
                {data.perMember.length > 0 && (
                  <tfoot>
                    <tr style={{ backgroundColor: "var(--surface-subtle)", fontWeight: 600 }}>
                      <td className="sticky-col" style={{ backgroundColor: "var(--surface-subtle)" }}>
                        Group Total
                      </td>
                      {data.monthlyGroupTotals.map((t, m) => (
                        <td key={m} className="num muted">
                          {data.monthlyLoggedCounts[m] > 0 ? fmtCompact(t) : "—"}
                        </td>
                      ))}
                      <td className="num">{fmtNum(data.groupTotal)}</td>
                    </tr>
                    <tr className="muted">
                      <td className="sticky-col">Group Avg</td>
                      {data.monthlyGroupAvg.map((a, m) => (
                        <td key={m} className="num">
                          {a !== null ? fmtCompact(a) : "—"}
                        </td>
                      ))}
                      <td className="num">
                        {data.avgPerLoggedEntry > 0 ? `${fmtCompact(data.avgPerLoggedEntry)}/mo` : "—"}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>

          <RecentEditsCard
            group={group}
            onRevertStep={handleRevertStep}
            onOpenFullHistory={() => setActiveTab("history")}
            saving={saving}
          />
        </section>
      )}

      {/* ==================== TAB 3: QUICK ANALYSES ==================== */}
      {activeTab === "analyses" && (
        <section className="stack-lg">
          {/* Highlights Row */}
          <div className="grid-4">
            <div className="card stack-sm" style={{ gap: 4, padding: 16 }}>
              <div className="text-xs muted">Best Single Month</div>
              <div className="h2">
                {data.bestSingleMonth ? data.bestSingleMonth.memberName : "—"}
              </div>
              <div className="text-xs muted tabular">
                {data.bestSingleMonth
                  ? `${fmtNum(data.bestSingleMonth.v)} in ${MONTHS_FULL[data.bestSingleMonth.m]} (~${fmtNum(data.bestSingleMonth.daily)}/day)`
                  : "Log steps to see top month"}
              </div>
            </div>
            <div className="card stack-sm" style={{ gap: 4, padding: 16 }}>
              <div className="text-xs muted">Most Consistent</div>
              <div className="h2">
                {data.mostConsistent ? data.mostConsistent.member.name : "—"}
              </div>
              <div className="text-xs muted tabular">
                {data.mostConsistent
                  ? `${data.mostConsistent.consistencyScore}% score (±${Math.round((data.mostConsistent.cv ?? 0) * 100)}% spread)`
                  : "Needs 3+ logged months"}
              </div>
            </div>
            <div className="card stack-sm" style={{ gap: 4, padding: 16 }}>
              <div className="text-xs muted">Biggest Monthly Surge</div>
              <div className="h2">
                {data.biggestSurge ? data.biggestSurge.memberName : "—"}
              </div>
              <div className="text-xs muted tabular">
                {data.biggestSurge
                  ? `+${fmtNum(data.biggestSurge.diff)} (+${Math.round(data.biggestSurge.pct)}%) ${MONTHS[data.biggestSurge.fromM]}→${MONTHS[data.biggestSurge.toM]}`
                  : "Needs consecutive months"}
              </div>
            </div>
            <div className="card stack-sm" style={{ gap: 4, padding: 16 }}>
              <div className="text-xs muted">Tightest Race</div>
              <div className="h2">
                {data.tightestRace
                  ? `${data.tightestRace.a.member.name} vs ${data.tightestRace.b.member.name}`
                  : "—"}
              </div>
              <div className="text-xs muted tabular">
                {data.tightestRace
                  ? `${fmtNum(data.tightestRace.gap)} steps apart (~${fmtDistance(data.tightestRace.gap, group.unit)})`
                  : "Needs 2+ active friends"}
              </div>
            </div>
          </div>

          {/* Individual Momentum & Forecast Table */}
          <div className="card stack-md">
            <div>
              <h2 className="h2">Individual Trend &amp; Pace Analysis</h2>
              <p className="text-xs muted" style={{ margin: "2px 0 0" }}>
                Linear monthly momentum, daily average, consistency score, range, and year-end forecast
              </p>
            </div>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Friend</th>
                    <th>Momentum</th>
                    <th className="num">Daily Avg</th>
                    <th className="num">Consistency</th>
                    <th>Best / Lowest Mo</th>
                    <th className="num">Projected Year-End</th>
                  </tr>
                </thead>
                <tbody>
                  {data.standings.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="muted" style={{ textAlign: "center", padding: 24 }}>
                        No members in this group yet.
                      </td>
                    </tr>
                  ) : (
                    data.standings.map((item) => {
                      const toneColor =
                        item.trendTone === "success"
                          ? "var(--success)"
                          : item.trendTone === "warning"
                            ? "var(--warning)"
                            : item.trendTone === "primary"
                              ? "var(--primary)"
                              : "var(--muted)";
                      return (
                        <tr key={item.member.id}>
                          <td style={{ fontWeight: 600 }}>
                            <span className="row" style={{ gap: 8 }}>
                              <span
                                className="dot"
                                style={{ backgroundColor: memberColorVar(item.member.colorIndex) }}
                              />
                              <span>{item.member.name}</span>
                            </span>
                          </td>
                          <td>
                            <span style={{ color: toneColor, fontWeight: 600 }}>{item.trendLabel}</span>
                            {item.slope !== null && (
                              <span className="muted tabular" style={{ marginLeft: 6 }}>
                                ({item.slope >= 0 ? "+" : ""}
                                {fmtCompact(item.slope)}/mo)
                              </span>
                            )}
                          </td>
                          <td className="num">{item.count > 0 ? fmtNum(item.dailyAvg) : "—"}</td>
                          <td className="num">
                            {item.consistencyScore !== null ? `${item.consistencyScore}%` : "—"}
                          </td>
                          <td className="muted tabular">
                            {item.best && item.worst
                              ? `${MONTHS[item.best.m]} (${fmtCompact(item.best.v)}) / ${MONTHS[item.worst.m]} (${fmtCompact(item.worst.v)})`
                              : "—"}
                          </td>
                          <td className="num">
                            {item.count > 0 ? (
                              <>
                                <strong>{fmtCompact(item.projected)}</strong>{" "}
                                <span className="muted">
                                  ({Math.round(item.projGoalPct)}%
                                  {item.projected >= item.goal ? " ✓" : ""})
                                </span>
                              </>
                            ) : (
                              "—"
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Seasonal + Head-to-Head Split */}
          <div className="grid-2">
            {/* Seasonal Pattern */}
            <div className="card stack-md">
              <div>
                <h2 className="h2">Seasonal &amp; Quarterly Pattern</h2>
                <p className="text-xs muted" style={{ margin: "2px 0 0" }}>
                  Average steps per logged person-month across quarters
                </p>
              </div>

              <div className="stack-sm" style={{ gap: 14 }}>
                {data.quarters.map((q) => {
                  const pct = q.entries > 0 ? (q.avgPerPersonMonth / maxQ) * 100 : 0;
                  const isTop = bestQ && q.label === bestQ.label && q.entries > 0;
                  return (
                    <div key={q.label} className="stack-sm" style={{ gap: 5 }}>
                      <div className="row-between text-xs">
                        <span style={{ fontWeight: 600 }}>
                          {q.label}
                          {isTop && (
                            <span style={{ color: "var(--primary)", marginLeft: 6 }}>· Peak</span>
                          )}
                        </span>
                        <span className="muted tabular">
                          {q.entries > 0 ? (
                            <>
                              <strong style={{ color: "var(--fg)" }}>
                                {fmtCompact(q.avgPerPersonMonth)}
                              </strong>{" "}
                              avg/mo · {fmtCompact(q.total)} total
                            </>
                          ) : (
                            "No data"
                          )}
                        </span>
                      </div>
                      <div className="progress-track">
                        <div
                          className="progress-fill"
                          style={{
                            width: `${pct.toFixed(1)}%`,
                            backgroundColor: isTop ? "var(--primary)" : "var(--chart-2)",
                            opacity: isTop ? 1 : 0.65,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div
                className="text-xs muted"
                style={{ paddingTop: 10, borderTop: "1px solid var(--border)" }}
              >
                {activeQs.length >= 2 && bestQ && lowQ && lowQ.avgPerPersonMonth > 0 ? (
                  <>
                    Group pace peaks in <strong>{bestQ.label}</strong>, running{" "}
                    <strong>
                      +{Math.round(((bestQ.avgPerPersonMonth - lowQ.avgPerPersonMonth) / lowQ.avgPerPersonMonth) * 100)}%
                    </strong>{" "}
                    higher per person-month than <strong>{lowQ.label}</strong>.
                  </>
                ) : (
                  "Log steps across multiple quarters to reveal your group's seasonal rhythm."
                )}
              </div>
            </div>

            {/* Head-to-Head */}
            <div className="card stack-md">
              <div className="row-between">
                <div>
                  <h2 className="h2">Head-to-Head Matchup</h2>
                  <p className="text-xs muted" style={{ margin: "2px 0 0" }}>
                    Compare two friends month by month
                  </p>
                </div>
                {group.members.length >= 2 && (
                  <div className="row" style={{ gap: 6 }}>
                    <select
                      id="h2h-select-a"
                      className="select"
                      style={{ width: "auto", padding: "5px 8px", fontSize: 12 }}
                      value={activeH2hA}
                      onChange={(e) => setH2hA(e.target.value)}
                      aria-label="First friend"
                    >
                      {group.members.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                    <span className="text-xs muted">vs</span>
                    <select
                      id="h2h-select-b"
                      className="select"
                      style={{ width: "auto", padding: "5px 8px", fontSize: 12 }}
                      value={activeH2hB}
                      onChange={(e) => setH2hB(e.target.value)}
                      aria-label="Second friend"
                    >
                      {group.members.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {!h2hPair ? (
                <div className="text-xs muted" style={{ padding: "16px 0" }}>
                  Add at least two different friends to compare head-to-head.
                </div>
              ) : (
                <div className="stack-sm">
                  <div
                    className="card-subtle"
                    style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", textAlign: "center", gap: 8 }}
                  >
                    <div>
                      <div className="text-xs muted">{h2hPair.a.member.name}</div>
                      <div className="tabular" style={{ fontWeight: 700, fontSize: 15 }}>
                        {fmtCompact(h2hPair.a.total)}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs muted">Months Won</div>
                      <div className="tabular" style={{ fontWeight: 700, fontSize: 15 }}>
                        {h2hPair.aWins} – {h2hPair.bWins}
                        {h2hPair.ties ? ` (${h2hPair.ties}t)` : ""}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs muted">{h2hPair.b.member.name}</div>
                      <div className="tabular" style={{ fontWeight: 700, fontSize: 15 }}>
                        {fmtCompact(h2hPair.b.total)}
                      </div>
                    </div>
                  </div>

                  <div className="text-xs muted">
                    {h2hPair.a.total === h2hPair.b.total ? (
                      <>
                        <strong>{h2hPair.a.member.name}</strong> and{" "}
                        <strong>{h2hPair.b.member.name}</strong> are tied overall.
                      </>
                    ) : (
                      <>
                        <strong>
                          {h2hPair.a.total > h2hPair.b.total
                            ? h2hPair.a.member.name
                            : h2hPair.b.member.name}
                        </strong>{" "}
                        leads by{" "}
                        <strong>{fmtNum(Math.abs(h2hPair.a.total - h2hPair.b.total))}</strong> steps (~
                        {fmtDistance(Math.abs(h2hPair.a.total - h2hPair.b.total), group.unit)}) across{" "}
                        {h2hPair.shared} shared month{h2hPair.shared === 1 ? "" : "s"}.
                      </>
                    )}
                  </div>

                  <div className="stack-sm" style={{ gap: 6, maxHeight: 220, overflowY: "auto" }}>
                    {h2hPair.rows.map((r) => (
                      <div key={r.m} className="h2h-row">
                        <span className="muted">{MONTHS[r.m]}</span>
                        <div className="h2h-side right-align">
                          <span className="muted tabular">{r.hasA ? fmtCompact(r.va) : "—"}</span>
                          <div className="h2h-bar-track from-right">
                            <div
                              className="progress-fill"
                              style={{
                                width: `${(r.va / h2hPair.maxVal) * 100}%`,
                                backgroundColor: memberColorVar(h2hPair.a.member.colorIndex),
                              }}
                            />
                          </div>
                        </div>
                        <div className="h2h-side">
                          <div className="h2h-bar-track">
                            <div
                              className="progress-fill"
                              style={{
                                width: `${(r.vb / h2hPair.maxVal) * 100}%`,
                                backgroundColor: memberColorVar(h2hPair.b.member.colorIndex),
                              }}
                            />
                          </div>
                          <span className="muted tabular">{r.hasB ? fmtCompact(r.vb) : "—"}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* ==================== TAB 4: EDIT HISTORY ==================== */}
      {activeTab === "history" && (
        <EditHistoryPanel
          group={group}
          actorName={actorName}
          onChangeActorName={handleChangeActorName}
          onRevertStep={handleRevertStep}
          onRefresh={handleRefreshHistory}
          refreshing={refreshingHistory}
          saving={saving}
        />
      )}

      {/* ==================== TAB 5: FRIENDS & SETTINGS ==================== */}
      {activeTab === "settings" && (
        <section className="grid-aside-main">
          <div className="stack-md">
            {/* Add Friend */}
            <div className="card stack-sm">
              <h2 className="h2">Add a Friend</h2>
              <form id="form-add-friend" onSubmit={handleAddFriend} className="stack-sm">
                <div>
                  <label htmlFor="new-friend-name" className="label">
                    Name
                  </label>
                  <input
                    id="new-friend-name"
                    type="text"
                    className="input"
                    placeholder="e.g. Jordan"
                    value={newFriendName}
                    onChange={(e) => setNewFriendName(e.target.value)}
                    maxLength={28}
                    required
                  />
                </div>
                <div>
                  <label htmlFor="new-friend-goal" className="label">
                    Personal Yearly Goal (optional)
                  </label>
                  <input
                    id="new-friend-goal"
                    type="text"
                    className="input tabular"
                    placeholder={`Uses group goal (${fmtCompact(group.yearlyGoal)})`}
                    value={newFriendGoal}
                    onChange={(e) => setNewFriendGoal(e.target.value)}
                  />
                </div>
                <button
                  id="btn-add-friend"
                  type="submit"
                  disabled={saving}
                  className="btn btn-primary"
                >
                  Add to Group
                </button>
              </form>
            </div>

            {/* Group Settings */}
            <div className="card stack-sm">
              <h2 className="h2">Group Settings</h2>
              <form id="form-group-settings" onSubmit={handleSaveGroupSettings} className="stack-sm">
                <div>
                  <label htmlFor="setting-name" className="label">
                    Group Name
                  </label>
                  <input
                    id="setting-name"
                    type="text"
                    className="input"
                    value={groupNameInput}
                    onChange={(e) => setGroupNameInput(e.target.value)}
                    required
                    maxLength={48}
                  />
                </div>
                <div>
                  <label htmlFor="setting-goal" className="label">
                    Default Yearly Goal
                  </label>
                  <input
                    id="setting-goal"
                    type="text"
                    className="input tabular"
                    value={groupGoalInput}
                    onChange={(e) => setGroupGoalInput(e.target.value)}
                    required
                  />
                  <div className="text-xs muted tabular" style={{ marginTop: 4 }}>
                    ≈ {fmtNum(group.yearlyGoal / 12)}/mo · ~{fmtNum(group.yearlyGoal / 365)}/day · ~
                    {fmtDistance(group.yearlyGoal, group.unit)}
                  </div>
                </div>
                <div>
                  <label htmlFor="setting-passcode" className="label">
                    Change Group Passcode (optional)
                  </label>
                  <input
                    id="setting-passcode"
                    type="password"
                    className="input"
                    placeholder="Leave blank to keep current"
                    value={newPasscode}
                    onChange={(e) => setNewPasscode(e.target.value)}
                  />
                </div>
                <button type="submit" disabled={saving} className="btn btn-secondary">
                  Save Settings
                </button>
              </form>
            </div>

            {/* Invite & Export */}
            <div className="card stack-sm">
              <h2 className="h2">Invite &amp; Export</h2>
              <div className="card-subtle text-xs mono" style={{ wordBreak: "break-all" }}>
                /g/{group.slug}
              </div>
              <div className="row-wrap">
                <button type="button" onClick={handleCopyInvite} className="btn btn-primary btn-sm">
                  Copy Invite Link
                </button>
                <button type="button" onClick={handleExportCsv} className="btn btn-secondary btn-sm">
                  Export {year} CSV
                </button>
                <button type="button" onClick={handleLockDevice} className="btn btn-danger btn-sm">
                  Lock on Device
                </button>
              </div>
            </div>
          </div>

          {/* Member Directory */}
          <div className="card stack-md">
            <div className="row-between">
              <div>
                <h2 className="h2">Group Members</h2>
                <p className="text-xs muted" style={{ margin: "2px 0 0" }}>
                  Click a color dot to cycle chart colors, edit names, or set custom goals
                </p>
              </div>
              <span className="text-xs muted tabular">
                {group.members.length} member{group.members.length === 1 ? "" : "s"}
              </span>
            </div>

            {group.members.length === 0 ? (
              <div className="text-xs muted" style={{ padding: "24px 0", textAlign: "center" }}>
                No members yet. Use the form on the left to add yourself and your friends.
              </div>
            ) : (
              <div className="list-divide">
                {group.members.map((m) => {
                  const stats = data.perMember.find((x) => x.member.id === m.id);
                  const isConfirming = pendingDeleteId === m.id;
                  return (
                    <div key={m.id} className="row-between" style={{ padding: "12px 0" }}>
                      <div className="row" style={{ flex: 1, minWidth: 180 }}>
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateMember(m.id, {
                              colorIndex: (m.colorIndex + 1) % CHART_COLOR_VARS.length,
                            })
                          }
                          title="Click to cycle color"
                          aria-label={`Change color for ${m.name}`}
                          style={{
                            width: 20,
                            height: 20,
                            borderRadius: 999,
                            border: "1px solid var(--border)",
                            backgroundColor: memberColorVar(m.colorIndex),
                            cursor: "pointer",
                            flexShrink: 0,
                          }}
                        />
                        <input
                          type="text"
                          className="input"
                          style={{ maxWidth: 170, padding: "6px 9px", fontWeight: 500 }}
                          defaultValue={m.name}
                          key={`name-${m.id}-${m.name}`}
                          maxLength={28}
                          aria-label={`Name for ${m.name}`}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") e.currentTarget.blur();
                          }}
                          onBlur={(e) => {
                            const next = e.currentTarget.value.trim();
                            if (next && next !== m.name) {
                              handleUpdateMember(m.id, { name: next }, `Renamed to ${next}`);
                            } else {
                              e.currentTarget.value = m.name;
                            }
                          }}
                        />
                        <span className="text-xs muted tabular">
                          {stats ? `${fmtCompact(stats.total)} in ${year}` : ""}
                        </span>
                      </div>

                      <div className="row-wrap" style={{ gap: 8 }}>
                        <label className="row text-xs muted" style={{ gap: 6 }}>
                          <span>Goal:</span>
                          <input
                            type="text"
                            className="input tabular"
                            style={{ width: 104, padding: "5px 8px", textAlign: "right" }}
                            defaultValue={m.yearlyGoal ? fmtNum(m.yearlyGoal) : ""}
                            key={`goal-${m.id}-${m.yearlyGoal ?? "default"}`}
                            placeholder={fmtCompact(group.yearlyGoal)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") e.currentTarget.blur();
                            }}
                            onBlur={(e) => {
                              const parsed = parseStepInput(e.currentTarget.value);
                              if (Number.isNaN(parsed)) {
                                e.currentTarget.value = m.yearlyGoal ? fmtNum(m.yearlyGoal) : "";
                                showToast("Enter a valid goal (e.g. 3m) or leave blank");
                                return;
                              }
                              const nextGoal = parsed && parsed >= 10_000 ? parsed : null;
                              if (nextGoal !== m.yearlyGoal) {
                                handleUpdateMember(
                                  m.id,
                                  { yearlyGoal: nextGoal },
                                  nextGoal
                                    ? `Updated ${m.name}'s goal to ${fmtCompact(nextGoal)}`
                                    : `${m.name} now uses the group goal`
                                );
                              }
                            }}
                          />
                        </label>

                        {isConfirming ? (
                          <div className="row" style={{ gap: 6 }}>
                            <button
                              type="button"
                              onClick={() => handleDeleteMember(m.id)}
                              className="btn btn-danger-solid btn-sm"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setPendingDeleteId(null)}
                              className="btn btn-secondary btn-sm"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setPendingDeleteId(m.id)}
                            className="btn btn-danger btn-sm"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      )}

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}
