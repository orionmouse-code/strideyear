import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { isGroupUnlocked } from "@/lib/auth";
import { loadGroupDTOBySlug } from "@/lib/group-loader";
import { extractActorLabel, recordEditLog } from "@/lib/audit";
import { MONTHS, fmtNum } from "@/lib/analytics";

const upsertStepSchema = z.object({
  memberId: z.string().min(1),
  year: z.number().int().min(2000).max(2100),
  month: z.number().int().min(0).max(11),
  steps: z.number().int().min(0).max(50_000_000).nullable(),
  isRevert: z.boolean().optional(),
});

export async function PUT(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const group = await prisma.group.findUnique({
    where: { slug: slug.toLowerCase() },
    select: { id: true, slug: true },
  });

  if (!group) {
    return NextResponse.json({ error: "Group not found" }, { status: 404 });
  }
  if (!(await isGroupUnlocked(group.id))) {
    return NextResponse.json({ error: "Passcode required" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = upsertStepSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid step entry" },
      { status: 400 }
    );
  }

  const { memberId, year, month, steps, isRevert } = parsed.data;
  const member = await prisma.member.findFirst({
    where: { id: memberId, groupId: group.id },
    select: { id: true, name: true },
  });

  if (!member) {
    return NextResponse.json({ error: "Member not found in this group" }, { status: 404 });
  }

  const existing = await prisma.stepEntry.findUnique({
    where: { memberId_year_month: { memberId, year, month } },
    select: { steps: true },
  });
  const previousValue = existing?.steps ?? null;

  if (steps === null) {
    await prisma.stepEntry.deleteMany({
      where: { memberId, year, month },
    });
  } else {
    await prisma.stepEntry.upsert({
      where: {
        memberId_year_month: { memberId, year, month },
      },
      create: { memberId, year, month, steps },
      update: { steps },
    });
  }

  if (previousValue !== steps) {
    const monthLabel = `${MONTHS[month]} ${year}`;
    const prefix = isRevert ? "Reverted " : "";
    let summary: string;
    if (steps === null) {
      summary = `${prefix}Cleared ${member.name} · ${monthLabel} (was ${fmtNum(previousValue)})`;
    } else if (previousValue === null) {
      summary = `${prefix}Logged ${member.name} · ${monthLabel}: ${fmtNum(steps)}`;
    } else {
      summary = `${prefix}Updated ${member.name} · ${monthLabel}: ${fmtNum(previousValue)} → ${fmtNum(steps)}`;
    }

    await recordEditLog({
      groupId: group.id,
      action: steps === null ? "step_clear" : "step_set",
      memberId: member.id,
      targetName: member.name,
      year,
      month,
      previousValue,
      newValue: steps,
      summary,
      actorLabel: extractActorLabel(req),
    });
  }

  const full = await loadGroupDTOBySlug(group.slug);
  return NextResponse.json({ group: full });
}
