"use client";

import { useState, useRef } from "react";
import {
  type AnalyticsSummary,
  MONTHS,
  MONTHS_FULL,
  daysInMonth,
  fmtCompact,
  fmtNum,
  memberColorVar,
} from "@/lib/analytics";

export type ChartMode = "monthly" | "cumulative" | "stacked";

interface TrendChartProps {
  data: AnalyticsSummary;
  groupGoal: number;
  mode: ChartMode;
  showGoalLine: boolean;
  showAvgLine: boolean;
  hiddenIds: Set<string>;
}

export function TrendChart({
  data,
  groupGoal,
  mode,
  showGoalLine,
  showAvgLine,
  hiddenIds,
}: TrendChartProps) {
  const [hoverMonth, setHoverMonth] = useState<number | null>(null);
  const innerRef = useRef<HTMLDivElement>(null);

  const visibleItems = data.perMember.filter((x) => !hiddenIds.has(x.member.id));
  const hasAnyData = visibleItems.some((x) => x.count > 0);

  if (!hasAnyData) {
    return (
      <div
        className="card-subtle"
        style={{
          height: 240,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          textAlign: "center",
          gap: 6,
          borderStyle: "dashed",
        }}
      >
        <div className="h3">No step counts to chart for {data.year}</div>
        <p className="text-xs muted" style={{ maxWidth: 340, margin: 0 }}>
          Log monthly steps in the Monthly Log tab (or unhide a member above) to view trends and pace projections.
        </p>
      </div>
    );
  }

  const W = 760;
  const H = 290;
  const padL = 56;
  const padR = 20;
  const padT = 18;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const monthlyGoal = groupGoal / 12;

  let yMax = 0;
  if (mode === "stacked") {
    for (let m = 0; m < 12; m++) {
      let sum = 0;
      for (const item of visibleItems) {
        if (typeof item.raw[m] === "number") sum += item.raw[m]!;
      }
      if (sum > yMax) yMax = sum;
    }
  } else if (mode === "cumulative") {
    for (const item of visibleItems) {
      if (item.total > yMax) yMax = item.total;
    }
    if (showGoalLine && groupGoal > yMax) yMax = groupGoal;
  } else {
    for (const item of visibleItems) {
      for (const l of item.logged) {
        if (l.v > yMax) yMax = l.v;
      }
    }
    if (showGoalLine && monthlyGoal > yMax) yMax = monthlyGoal;
  }

  if (yMax <= 0) yMax = 100_000;
  const rawStep = yMax / 4;
  const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const niceStep = Math.ceil(rawStep / mag) * mag;
  const niceMax = niceStep * 4;

  const xForMonth = (m: number) =>
    padL + (mode === "stacked" ? ((m + 0.5) / 12) * plotW : (m / 11) * plotW);
  const yForVal = (v: number) => padT + plotH - (Math.max(0, v) / niceMax) * plotH;

  // Group avg line path
  let avgPath = "";
  if (mode !== "stacked" && showAvgLine && visibleItems.length > 1) {
    const pts: { m: number; v: number }[] = [];
    let runningAvg = 0;
    for (let m = 0; m < 12; m++) {
      const vals = visibleItems
        .map((x) => x.raw[m])
        .filter((v): v is number => typeof v === "number");
      if (vals.length > 0) {
        const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
        runningAvg += avg;
        pts.push({ m, v: mode === "cumulative" ? runningAvg : avg });
      }
    }
    if (pts.length >= 2) {
      avgPath = pts
        .map((p, i) => `${i === 0 ? "M" : "L"}${xForMonth(p.m).toFixed(1)} ${yForVal(p.v).toFixed(1)}`)
        .join(" ");
    }
  }

  // Tooltip calculations
  const tooltipRows =
    hoverMonth !== null
      ? visibleItems
          .map((item) => ({
            member: item.member,
            val: mode === "cumulative" ? item.cumulative[hoverMonth] : item.raw[hoverMonth],
            raw: item.raw[hoverMonth],
          }))
          .filter((r): r is { member: typeof r.member; val: number; raw: number | null } => typeof r.val === "number")
          .sort((a, b) => b.val - a.val)
      : [];

  const tooltipLeftPct =
    hoverMonth !== null ? (xForMonth(hoverMonth) / W) * 100 : 0;
  const placeLeft = hoverMonth !== null && hoverMonth >= 7;

  const colW = plotW / 12;
  const barW = Math.min(36, (plotW / 12) * 0.6);

  return (
    <div className="chart-container">
      <div
        ref={innerRef}
        className="chart-inner"
        onMouseLeave={() => setHoverMonth(null)}
      >
        <svg
          viewBox={`0 0 ${W} ${H}`}
          style={{ width: "100%", height: "auto", display: "block", userSelect: "none" }}
          role="img"
          aria-label={`Monthly step chart for ${data.year}`}
        >
          {/* Y-Axis grid & ticks */}
          {[0, 1, 2, 3, 4].map((i) => {
            const val = niceStep * i;
            const y = yForVal(val);
            return (
              <g key={i}>
                <line
                  x1={padL}
                  y1={y}
                  x2={W - padR}
                  y2={y}
                  stroke="var(--border)"
                  strokeWidth="1"
                  strokeDasharray={i === 0 ? undefined : "3 4"}
                />
                <text
                  x={padL - 10}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="12"
                  fill="var(--muted)"
                  className="tabular"
                >
                  {fmtCompact(val)}
                </text>
              </g>
            );
          })}

          {/* X-Axis month labels */}
          {MONTHS.map((label, m) => (
            <text
              key={label}
              x={xForMonth(m)}
              y={H - 10}
              textAnchor="middle"
              fontSize="12"
              fill={hoverMonth === m ? "var(--fg)" : "var(--muted)"}
              fontWeight={hoverMonth === m ? 600 : 400}
            >
              {label}
            </text>
          ))}

          {/* Stacked bars mode */}
          {mode === "stacked" &&
            MONTHS.map((_, m) => {
              let acc = 0;
              const cx = xForMonth(m);
              return (
                <g key={m}>
                  {visibleItems.map((item) => {
                    const v = item.raw[m];
                    if (typeof v !== "number" || v <= 0) return null;
                    const yTop = yForVal(acc + v);
                    const yBot = yForVal(acc);
                    const bh = Math.max(1, yBot - yTop);
                    acc += v;
                    return (
                      <rect
                        key={item.member.id}
                        x={cx - barW / 2}
                        y={yTop}
                        width={barW}
                        height={bh}
                        fill={memberColorVar(item.member.colorIndex)}
                        opacity={hoverMonth === null || hoverMonth === m ? 0.92 : 0.45}
                        rx="2"
                      />
                    );
                  })}
                </g>
              );
            })}

          {/* Line modes */}
          {mode !== "stacked" && (
            <>
              {/* Goal pace reference line */}
              {showGoalLine && groupGoal > 0 && (
                mode === "monthly" ? (
                  <g>
                    <line
                      x1={padL}
                      y1={yForVal(monthlyGoal)}
                      x2={W - padR}
                      y2={yForVal(monthlyGoal)}
                      stroke="var(--muted)"
                      strokeWidth="1.25"
                      strokeDasharray="5 5"
                      opacity="0.7"
                    />
                    <rect
                      x={W - padR - 102}
                      y={yForVal(monthlyGoal) - 20}
                      width={102}
                      height={18}
                      rx="4"
                      fill="var(--surface)"
                      opacity="0.92"
                    />
                    <text
                      x={W - padR - 4}
                      y={yForVal(monthlyGoal) - 7}
                      textAnchor="end"
                      fontSize="12"
                      fill="var(--muted)"
                    >
                      Goal {fmtCompact(monthlyGoal)}/mo
                    </text>
                  </g>
                ) : (
                  <g>
                    <line
                      x1={xForMonth(0)}
                      y1={yForVal(monthlyGoal)}
                      x2={xForMonth(11)}
                      y2={yForVal(groupGoal)}
                      stroke="var(--muted)"
                      strokeWidth="1.25"
                      strokeDasharray="5 5"
                      opacity="0.7"
                    />
                    <rect
                      x={xForMonth(11) - 82}
                      y={Math.max(4, yForVal(groupGoal) - 20)}
                      width={82}
                      height={18}
                      rx="4"
                      fill="var(--surface)"
                      opacity="0.92"
                    />
                    <text
                      x={xForMonth(11) - 4}
                      y={Math.max(17, yForVal(groupGoal) - 7)}
                      textAnchor="end"
                      fontSize="12"
                      fill="var(--muted)"
                    >
                      Goal {fmtCompact(groupGoal)}
                    </text>
                  </g>
                )
              )}

              {/* Group average line */}
              {avgPath && (
                <path
                  d={avgPath}
                  fill="none"
                  stroke="var(--fg)"
                  strokeWidth="1.5"
                  strokeDasharray="3 4"
                  opacity="0.4"
                />
              )}

              {/* Individual member lines & points */}
              {visibleItems.map((item) => {
                const col = memberColorVar(item.member.colorIndex);
                const series = mode === "cumulative" ? item.cumulative : item.raw;
                let d = "";
                let started = false;
                const dots: { m: number; x: number; y: number }[] = [];

                for (let m = 0; m < 12; m++) {
                  const v = series[m];
                  if (typeof v === "number") {
                    const x = xForMonth(m);
                    const y = yForVal(v);
                    d += `${started ? " L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`;
                    started = true;
                    dots.push({ m, x, y });
                  } else {
                    started = false;
                  }
                }

                return (
                  <g key={item.member.id}>
                    {d && (
                      <path
                        d={d}
                        fill="none"
                        stroke={col}
                        strokeWidth="2.4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    )}
                    {dots.map((pt) => (
                      <circle
                        key={pt.m}
                        cx={pt.x}
                        cy={pt.y}
                        r={hoverMonth === pt.m ? 5 : 3.5}
                        fill="var(--surface)"
                        stroke={col}
                        strokeWidth="2.2"
                      />
                    ))}
                  </g>
                );
              })}
            </>
          )}

          {/* Crosshair guide */}
          {hoverMonth !== null && (
            <line
              x1={xForMonth(hoverMonth)}
              y1={padT}
              x2={xForMonth(hoverMonth)}
              y2={padT + plotH}
              stroke="var(--muted)"
              strokeWidth="1"
              strokeDasharray="2 3"
              opacity="0.65"
              pointerEvents="none"
            />
          )}

          {/* Hover hit columns */}
          {MONTHS.map((label, m) => {
            const cx = xForMonth(m);
            const rx = mode === "stacked" ? padL + m * colW : Math.max(padL, cx - colW / 2);
            return (
              <rect
                key={label}
                x={rx}
                y={padT}
                width={colW}
                height={plotH}
                fill="transparent"
                style={{ cursor: "pointer" }}
                onMouseEnter={() => setHoverMonth(m)}
                onClick={() => setHoverMonth(m)}
              />
            );
          })}
        </svg>

        {/* Floating Tooltip */}
        {hoverMonth !== null && (
          <div
            className="chart-tooltip"
            style={
              placeLeft
                ? { right: `${Math.max(2, 100 - tooltipLeftPct + 2)}%` }
                : { left: `${Math.min(72, tooltipLeftPct + 2)}%` }
            }
          >
            <div
              className="row-between"
              style={{ paddingBottom: 6, marginBottom: 6, borderBottom: "1px solid var(--border)" }}
            >
              <strong>
                {MONTHS_FULL[hoverMonth]} {data.year}
              </strong>
              <span className="muted tabular">
                {mode === "cumulative"
                  ? "YTD"
                  : `${fmtCompact(tooltipRows.reduce((s, r) => s + (r.raw ?? 0), 0))} grp`}
              </span>
            </div>
            {tooltipRows.length === 0 ? (
              <div className="muted">No steps logged</div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                {tooltipRows.map((r) => (
                  <div key={r.member.id} className="row-between" style={{ gap: 16 }}>
                    <span className="row" style={{ gap: 6 }}>
                      <span
                        className="dot"
                        style={{ width: 8, height: 8, backgroundColor: memberColorVar(r.member.colorIndex) }}
                      />
                      <span>{r.member.name}</span>
                    </span>
                    <span className="tabular" style={{ fontWeight: 600 }}>
                      {fmtNum(r.val)}
                      {mode !== "cumulative" && (
                        <span className="muted" style={{ fontWeight: 400 }}>
                          {" "}
                          ({fmtCompact(r.val / daysInMonth(data.year, hoverMonth))}/d)
                        </span>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function Sparkline({ raw, color }: { raw: (number | null)[]; color: string }) {
  const pts: { i: number; v: number }[] = [];
  for (let i = 0; i < 12; i++) {
    if (typeof raw[i] === "number") pts.push({ i, v: raw[i]! });
  }
  if (pts.length < 2) {
    return (
      <svg width="88" height="24" aria-hidden="true">
        <line
          x1="2"
          y1="12"
          x2="86"
          y2="12"
          stroke="var(--border)"
          strokeDasharray="3 3"
          strokeWidth="1.5"
        />
      </svg>
    );
  }
  const min = Math.min(...pts.map((p) => p.v));
  const max = Math.max(...pts.map((p) => p.v));
  const span = max - min || 1;
  const w = 88;
  const h = 24;
  const pad = 3;
  const d = pts
    .map((p, idx) => {
      const x = pad + (p.i / 11) * (w - pad * 2);
      const y = h - pad - ((p.v - min) / span) * (h - pad * 2);
      return `${idx === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(" ");
  const last = pts[pts.length - 1];
  const lx = pad + (last.i / 11) * (w - pad * 2);
  const ly = h - pad - ((last.v - min) / span) * (h - pad * 2);

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <path d={d} fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={lx} cy={ly} r="2.4" fill={color} />
    </svg>
  );
}
