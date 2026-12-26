export const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export const MONTHS_FULL = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export const CHART_COLOR_VARS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
  "var(--chart-6)",
] as const;

export const STEPS_PER_MILE = 2112;
export const STEPS_PER_KM = 1312;

export type DistanceUnit = "mi" | "km";

export interface StepEntryDTO {
  year: number;
  month: number;
  steps: number;
}

export interface MemberDTO {
  id: string;
  name: string;
  colorIndex: number;
  yearlyGoal: number | null;
  entries: StepEntryDTO[];
}

export type EditLogAction =
  | "step_set"
  | "step_clear"
  | "member_add"
  | "member_update"
  | "member_remove"
  | "group_update";

export interface EditLogDTO {
  id: string;
  action: EditLogAction;
  memberId: string | null;
  targetName: string;
  year: number | null;
  month: number | null;
  previousValue: number | null;
  newValue: number | null;
  summary: string;
  actorLabel: string | null;
  createdAt: string;
}

export interface GroupDTO {
  id: string;
  slug: string;
  name: string;
  yearlyGoal: number;
  unit: DistanceUnit;
  members: MemberDTO[];
  editLogs: EditLogDTO[];
}

export interface LoggedMonth {
  m: number;
  v: number;
  daily: number;
}

export interface JumpHighlight {
  memberId: string;
  memberName: string;
  colorIndex: number;
  fromM: number;
  toM: number;
  diff: number;
  pct: number;
}

export interface MemberStats {
  member: MemberDTO;
  raw: (number | null)[];
  cumulative: (number | null)[];
  logged: LoggedMonth[];
  count: number;
  total: number;
  avgPerMonth: number;
  dailyAvg: number;
  projected: number;
  goal: number;
  goalPct: number;
  projGoalPct: number;
  best: LoggedMonth | null;
  worst: LoggedMonth | null;
  cv: number | null;
  consistencyScore: number | null;
  latestMomPct: number | null;
  latestMomDiff: number | null;
  slope: number | null;
  trendLabel: string;
  trendTone: "success" | "warning" | "primary" | "muted";
  biggestJump: JumpHighlight | null;
}

export interface QuarterStat {
  label: string;
  months: number[];
  total: number;
  entries: number;
  avgPerPersonMonth: number;
}

export interface AnalyticsSummary {
  year: number;
  perMember: MemberStats[];
  standings: MemberStats[];
  monthlyGroupTotals: number[];
  monthlyLoggedCounts: number[];
  monthlyGroupAvg: (number | null)[];
  groupTotal: number;
  totalLoggedCells: number;
  possibleCells: number;
  avgPerLoggedEntry: number;
  peakMonth: { m: number; total: number; avg: number; count: number } | null;
  mostConsistent: MemberStats | null;
  biggestSurge: JumpHighlight | null;
  bestSingleMonth: {
    memberName: string;
    colorIndex: number;
    m: number;
    v: number;
    daily: number;
  } | null;
  tightestRace: { a: MemberStats; b: MemberStats; gap: number } | null;
  hottestStreak: MemberStats | null;
  quarters: QuarterStat[];
}

export function daysInMonth(year: number, monthIdx: number): number {
  return new Date(year, monthIdx + 1, 0).getDate();
}

export function memberColorVar(colorIndex: number): string {
  return CHART_COLOR_VARS[Math.abs(colorIndex) % CHART_COLOR_VARS.length];
}

export function parseStepInput(raw: string): number | null {
  const cleaned = raw.trim().toLowerCase().replace(/,/g, "").replace(/\s+/g, "");
  if (!cleaned) return null;
  const match = cleaned.match(/^(\d+(?:\.\d+)?)(k|m)?$/);
  if (!match) return Number.NaN;
  let val = parseFloat(match[1]);
  if (match[2] === "k") val *= 1_000;
  if (match[2] === "m") val *= 1_000_000;
  if (!Number.isFinite(val) || val < 0 || val > 50_000_000) return Number.NaN;
  return Math.round(val);
}

export function fmtNum(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return Math.round(n).toLocaleString("en-US");
}

export function fmtCompact(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (abs >= 1_000_000) {
    return sign + (abs / 1_000_000).toFixed(2).replace(/\.?0+$/, "") + "M";
  }
  if (abs >= 1_000) {
    return sign + (abs / 1_000).toFixed(abs >= 100_000 ? 0 : 1).replace(/\.0$/, "") + "k";
  }
  return String(Math.round(n));
}

export function fmtDistance(steps: number, unit: DistanceUnit): string {
  if (!steps || !Number.isFinite(steps)) return unit === "km" ? "0 km" : "0 mi";
  if (unit === "km") {
    return Math.round(steps / STEPS_PER_KM).toLocaleString("en-US") + " km";
  }
  return Math.round(steps / STEPS_PER_MILE).toLocaleString("en-US") + " mi";
}

export function computeAnalytics(
  members: MemberDTO[],
  year: number,
  groupGoal: number
): AnalyticsSummary {
  const perMember: MemberStats[] = [];
  const monthlyGroupTotals = Array<number>(12).fill(0);
  const monthlyLoggedCounts = Array<number>(12).fill(0);

  for (const m of members) {
    const raw: (number | null)[] = Array(12).fill(null);
    for (const e of m.entries) {
      if (e.year === year && e.month >= 0 && e.month <= 11) {
        raw[e.month] = e.steps;
      }
    }

    const logged: LoggedMonth[] = [];
    const cumulative: (number | null)[] = Array(12).fill(null);
    let total = 0;
    let loggedDays = 0;
    let running = 0;

    for (let mo = 0; mo < 12; mo++) {
      const v = raw[mo];
      if (typeof v === "number" && Number.isFinite(v) && v >= 0) {
        logged.push({ m: mo, v, daily: v / daysInMonth(year, mo) });
        total += v;
        loggedDays += daysInMonth(year, mo);
        monthlyGroupTotals[mo] += v;
        monthlyLoggedCounts[mo] += 1;
        running += v;
        cumulative[mo] = running;
      }
    }

    const count = logged.length;
    const avgPerMonth = count > 0 ? total / count : 0;
    const dailyAvg = loggedDays > 0 ? total / loggedDays : 0;
    const projected = count === 12 ? total : count > 0 ? avgPerMonth * 12 : 0;
    const goal = m.yearlyGoal && m.yearlyGoal > 0 ? m.yearlyGoal : groupGoal;
    const goalPct = goal > 0 ? (total / goal) * 100 : 0;
    const projGoalPct = goal > 0 ? (projected / goal) * 100 : 0;

    let best: LoggedMonth | null = null;
    let worst: LoggedMonth | null = null;
    for (const item of logged) {
      if (!best || item.v > best.v) best = item;
      if (!worst || item.v < worst.v) worst = item;
    }

    let cv: number | null = null;
    let consistencyScore: number | null = null;
    if (count >= 2 && avgPerMonth > 0) {
      const variance =
        logged.reduce((acc, x) => acc + Math.pow(x.v - avgPerMonth, 2), 0) / count;
      cv = Math.sqrt(variance) / avgPerMonth;
      consistencyScore = Math.max(0, Math.min(100, Math.round((1 - cv) * 100)));
    }

    let latestMomPct: number | null = null;
    let latestMomDiff: number | null = null;
    if (count >= 2) {
      const last = logged[count - 1];
      const prev = logged[count - 2];
      if (prev.v > 0) {
        latestMomDiff = last.v - prev.v;
        latestMomPct = (latestMomDiff / prev.v) * 100;
      }
    }

    let slope: number | null = null;
    let trendLabel = "Need data";
    let trendTone: MemberStats["trendTone"] = "muted";
    if (count >= 3) {
      const meanX = logged.reduce((s, x) => s + x.m, 0) / count;
      const meanY = avgPerMonth;
      let num = 0;
      let den = 0;
      for (const x of logged) {
        num += (x.m - meanX) * (x.v - meanY);
        den += (x.m - meanX) * (x.m - meanX);
      }
      slope = den > 0 ? num / den : 0;
      const relSlope = meanY > 0 ? slope / meanY : 0;
      if (relSlope > 0.015) {
        trendLabel = "Trending up";
        trendTone = "success";
      } else if (relSlope < -0.015) {
        trendLabel = "Cooling off";
        trendTone = "warning";
      } else {
        trendLabel = "Steady pace";
        trendTone = "primary";
      }
    } else if (count > 0) {
      trendLabel = "Early data";
    }

    let biggestJump: JumpHighlight | null = null;
    for (let i = 1; i < logged.length; i++) {
      const prev = logged[i - 1];
      const curr = logged[i];
      if (curr.m === prev.m + 1 && prev.v > 0) {
        const diff = curr.v - prev.v;
        const pct = (diff / prev.v) * 100;
        if (diff > 0 && (!biggestJump || diff > biggestJump.diff)) {
          biggestJump = {
            memberId: m.id,
            memberName: m.name,
            colorIndex: m.colorIndex,
            fromM: prev.m,
            toM: curr.m,
            diff,
            pct,
          };
        }
      }
    }

    perMember.push({
      member: m,
      raw,
      cumulative,
      logged,
      count,
      total,
      avgPerMonth,
      dailyAvg,
      projected,
      goal,
      goalPct,
      projGoalPct,
      best,
      worst,
      cv,
      consistencyScore,
      latestMomPct,
      latestMomDiff,
      slope,
      trendLabel,
      trendTone,
      biggestJump,
    });
  }

  const standings = [...perMember].sort((a, b) => b.total - a.total);
  const monthlyGroupAvg = monthlyGroupTotals.map((t, mo) =>
    monthlyLoggedCounts[mo] > 0 ? t / monthlyLoggedCounts[mo] : null
  );
  const groupTotal = standings.reduce((s, x) => s + x.total, 0);
  const totalLoggedCells = standings.reduce((s, x) => s + x.count, 0);
  const possibleCells = members.length * 12;
  const avgPerLoggedEntry = totalLoggedCells > 0 ? groupTotal / totalLoggedCells : 0;

  let peakMonth: AnalyticsSummary["peakMonth"] = null;
  for (let mo = 0; mo < 12; mo++) {
    if (monthlyLoggedCounts[mo] > 0) {
      if (!peakMonth || monthlyGroupTotals[mo] > peakMonth.total) {
        peakMonth = {
          m: mo,
          total: monthlyGroupTotals[mo],
          avg: monthlyGroupAvg[mo] ?? 0,
          count: monthlyLoggedCounts[mo],
        };
      }
    }
  }

  const consistentCandidates = standings.filter((x) => x.count >= 3 && x.cv !== null);
  const mostConsistent =
    consistentCandidates.length > 0
      ? consistentCandidates.reduce((best, x) => ((x.cv ?? 99) < (best.cv ?? 99) ? x : best))
      : null;

  let biggestSurge: JumpHighlight | null = null;
  for (const x of standings) {
    if (x.biggestJump && (!biggestSurge || x.biggestJump.diff > biggestSurge.diff)) {
      biggestSurge = x.biggestJump;
    }
  }

  let bestSingleMonth: AnalyticsSummary["bestSingleMonth"] = null;
  for (const x of standings) {
    if (x.best && (!bestSingleMonth || x.best.v > bestSingleMonth.v)) {
      bestSingleMonth = {
        memberName: x.member.name,
        colorIndex: x.member.colorIndex,
        m: x.best.m,
        v: x.best.v,
        daily: x.best.daily,
      };
    }
  }

  const activeStandings = standings.filter((x) => x.total > 0);
  let tightestRace: AnalyticsSummary["tightestRace"] = null;
  for (let i = 0; i < activeStandings.length - 1; i++) {
    const gap = activeStandings[i].total - activeStandings[i + 1].total;
    if (!tightestRace || gap < tightestRace.gap) {
      tightestRace = { a: activeStandings[i], b: activeStandings[i + 1], gap };
    }
  }

  const momentumCandidates = standings.filter((x) => x.slope !== null);
  const hottestStreak =
    momentumCandidates.length > 0
      ? momentumCandidates.reduce((best, x) => ((x.slope ?? 0) > (best.slope ?? 0) ? x : best))
      : null;

  const quarters: QuarterStat[] = [
    { label: "Q1 (Jan–Mar)", months: [0, 1, 2] },
    { label: "Q2 (Apr–Jun)", months: [3, 4, 5] },
    { label: "Q3 (Jul–Sep)", months: [6, 7, 8] },
    { label: "Q4 (Oct–Dec)", months: [9, 10, 11] },
  ].map((q) => {
    let sum = 0;
    let entries = 0;
    for (const mo of q.months) {
      sum += monthlyGroupTotals[mo];
      entries += monthlyLoggedCounts[mo];
    }
    return {
      ...q,
      total: sum,
      entries,
      avgPerPersonMonth: entries > 0 ? sum / entries : 0,
    };
  });

  return {
    year,
    perMember,
    standings,
    monthlyGroupTotals,
    monthlyLoggedCounts,
    monthlyGroupAvg,
    groupTotal,
    totalLoggedCells,
    possibleCells,
    avgPerLoggedEntry,
    peakMonth,
    mostConsistent,
    biggestSurge,
    bestSingleMonth,
    tightestRace,
    hottestStreak,
    quarters,
  };
}
