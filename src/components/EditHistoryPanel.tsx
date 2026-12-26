"use client";

import { useState, useMemo } from "react";
import {
  type EditLogAction,
  type EditLogDTO,
  type GroupDTO,
  fmtNum,
} from "@/lib/analytics";

type HistoryFilter = "all" | "steps" | "members" | "settings";

function formatRelativeTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 45) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function actionBadge(action: EditLogAction): { label: string; className: string } {
  switch (action) {
    case "step_set":
      return { label: "Steps", className: "badge badge-steps" };
    case "step_clear":
      return { label: "Cleared", className: "badge badge-clear" };
    case "member_add":
    case "member_update":
    case "member_remove":
      return { label: "Member", className: "badge badge-member" };
    case "group_update":
      return { label: "Settings", className: "badge badge-settings" };
  }
}

export function canRevertStepLog(group: GroupDTO, log: EditLogDTO): boolean {
  if (log.action !== "step_set" && log.action !== "step_clear") return false;
  if (!log.memberId || log.year === null || log.month === null) return false;
  const member = group.members.find((m) => m.id === log.memberId);
  if (!member) return false;
  const currentEntry = member.entries.find(
    (e) => e.year === log.year && e.month === log.month
  );
  const currentVal = currentEntry ? currentEntry.steps : null;
  return currentVal !== log.previousValue;
}

interface EditHistoryPanelProps {
  group: GroupDTO;
  actorName: string;
  onChangeActorName: (name: string) => void;
  onRevertStep: (log: EditLogDTO) => Promise<void>;
  onRefresh: () => Promise<void>;
  refreshing: boolean;
  saving: boolean;
}

export function EditHistoryPanel({
  group,
  actorName,
  onChangeActorName,
  onRevertStep,
  onRefresh,
  refreshing,
  saving,
}: EditHistoryPanelProps) {
  const [filter, setFilter] = useState<HistoryFilter>("all");
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return group.editLogs.filter((log) => {
      if (filter === "steps" && log.action !== "step_set" && log.action !== "step_clear") {
        return false;
      }
      if (
        filter === "members" &&
        log.action !== "member_add" &&
        log.action !== "member_update" &&
        log.action !== "member_remove"
      ) {
        return false;
      }
      if (filter === "settings" && log.action !== "group_update") {
        return false;
      }
      if (!q) return true;
      return (
        log.summary.toLowerCase().includes(q) ||
        log.targetName.toLowerCase().includes(q) ||
        (log.actorLabel ?? "").toLowerCase().includes(q)
      );
    });
  }, [group.editLogs, filter, query]);

  return (
    <section className="stack-lg">
      <div className="card stack-md">
        <div className="row-between">
          <div>
            <h2 className="h2">Edit History Log</h2>
            <p className="text-xs muted" style={{ margin: "2px 0 0" }}>
              Every step update, cleared entry, member change, and setting edit—with 1-click revert for step mistakes.
            </p>
          </div>
          <div className="row-wrap">
            <label className="row text-xs muted" style={{ gap: 6 }}>
              <span>Editing as:</span>
              <select
                id="history-actor-select"
                className="select"
                style={{ width: "auto", padding: "5px 9px", fontSize: 12 }}
                value={actorName}
                onChange={(e) => onChangeActorName(e.target.value)}
              >
                <option value="">Not set (Anonymous)</option>
                {group.members.map((m) => (
                  <option key={m.id} value={m.name}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
            <button
              id="btn-refresh-history"
              type="button"
              onClick={onRefresh}
              disabled={refreshing}
              className="btn btn-secondary btn-sm"
            >
              {refreshing ? "Refreshing..." : "Refresh"}
            </button>
          </div>
        </div>

        {/* Filter & Search bar */}
        <div className="row-between" style={{ gap: 10 }}>
          <div className="segmented" role="group" aria-label="Filter edit history">
            {(
              [
                ["all", "All"],
                ["steps", "Step Edits"],
                ["members", "Members"],
                ["settings", "Settings"],
              ] as [HistoryFilter, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`seg-btn ${filter === key ? "active" : ""}`}
              >
                {label}
              </button>
            ))}
          </div>

          <input
            id="history-search"
            type="search"
            className="input"
            style={{ maxWidth: 240, padding: "6px 10px", fontSize: 12 }}
            placeholder="Filter by friend, month, or editor..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        {/* Log Timeline */}
        {filtered.length === 0 ? (
          <div
            className="card-subtle text-xs muted"
            style={{ padding: "28px 16px", textAlign: "center" }}
          >
            {group.editLogs.length === 0
              ? "No edits recorded yet. Changes to steps, friends, and group settings will appear here automatically."
              : "No edits match your current filter."}
          </div>
        ) : (
          <div className="list-divide">
            {filtered.map((log) => {
              const badge = actionBadge(log.action);
              const revertible = canRevertStepLog(group, log);
              const revertLabel =
                log.previousValue === null
                  ? "Revert (clear)"
                  : `Revert to ${fmtNum(log.previousValue)}`;

              return (
                <div key={log.id} className="row-between" style={{ padding: "12px 0", gap: 12 }}>
                  <div className="stack-sm" style={{ gap: 4, minWidth: 0, flex: 1 }}>
                    <div className="row-wrap" style={{ gap: 8 }}>
                      <span className={badge.className}>{badge.label}</span>
                      <span className="text-sm tabular" style={{ fontWeight: 500 }}>
                        {log.summary}
                      </span>
                    </div>
                    <div className="text-xs muted">
                      <span title={new Date(log.createdAt).toLocaleString()}>
                        {formatRelativeTime(log.createdAt)}
                      </span>
                      {log.actorLabel ? (
                        <>
                          {" "}
                          · by <strong style={{ color: "var(--fg)", fontWeight: 500 }}>{log.actorLabel}</strong>
                        </>
                      ) : (
                        " · by group member"
                      )}
                    </div>
                  </div>

                  {revertible && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => onRevertStep(log)}
                      className="btn btn-secondary btn-sm tabular"
                      title="Restore the previous step count for this cell"
                    >
                      {revertLabel}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}

interface RecentEditsCardProps {
  group: GroupDTO;
  onRevertStep: (log: EditLogDTO) => Promise<void>;
  onOpenFullHistory: () => void;
  saving: boolean;
}

export function RecentEditsCard({
  group,
  onRevertStep,
  onOpenFullHistory,
  saving,
}: RecentEditsCardProps) {
  const recent = group.editLogs.slice(0, 4);

  return (
    <div className="card stack-sm">
      <div className="row-between">
        <div>
          <h2 className="h2">Recent Edits</h2>
          <p className="text-xs muted" style={{ margin: "2px 0 0" }}>
            Spot a typo or wrong-person entry? Revert it with one click.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenFullHistory}
          className="btn btn-ghost btn-sm"
          style={{ color: "var(--primary)" }}
        >
          View full history ({group.editLogs.length}) →
        </button>
      </div>

      {recent.length === 0 ? (
        <div className="text-xs muted" style={{ padding: "8px 0" }}>
          No edits logged yet. Any step entry you save or clear above will show up here.
        </div>
      ) : (
        <div className="list-divide">
          {recent.map((log) => {
            const badge = actionBadge(log.action);
            const revertible = canRevertStepLog(group, log);
            return (
              <div key={log.id} className="row-between" style={{ padding: "9px 0", gap: 10 }}>
                <div className="row-wrap" style={{ gap: 8, minWidth: 0 }}>
                  <span className={badge.className}>{badge.label}</span>
                  <span className="text-xs tabular" style={{ fontWeight: 500 }}>
                    {log.summary}
                  </span>
                  <span className="text-xs muted">
                    · {formatRelativeTime(log.createdAt)}
                    {log.actorLabel ? ` · ${log.actorLabel}` : ""}
                  </span>
                </div>
                {revertible && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => onRevertStep(log)}
                    className="btn btn-secondary btn-sm tabular"
                  >
                    {log.previousValue === null
                      ? "Undo"
                      : `Undo → ${fmtNum(log.previousValue)}`}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
