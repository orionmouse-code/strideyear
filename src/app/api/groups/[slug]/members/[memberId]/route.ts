import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { isGroupUnlocked } from "@/lib/auth";
import { loadGroupDTOBySlug } from "@/lib/group-loader";
import { extractActorLabel, recordEditLog } from "@/lib/audit";
import { fmtCompact } from "@/lib/analytics";

const patchMemberSchema = z.object({
  name: z.string().trim().min(1).max(28).optional(),
  yearlyGoal: z.number().int().min(10_000).max(50_000_000).nullable().optional(),
  colorIndex: z.number().int().min(0).max(5).optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ slug: string; memberId: string }> }
) {
  const { slug, memberId } = await context.params;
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

  const existing = await prisma.member.findFirst({
    where: { id: memberId, groupId: group.id },
  });
  if (!existing) {
    return NextResponse.json({ error: "Member not found" }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = patchMemberSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid member update" },
      { status: 400 }
    );
  }

  try {
    await prisma.member.update({
      where: { id: existing.id },
      data: {
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.yearlyGoal !== undefined ? { yearlyGoal: parsed.data.yearlyGoal } : {}),
        ...(parsed.data.colorIndex !== undefined ? { colorIndex: parsed.data.colorIndex } : {}),
      },
    });
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code === "P2002") {
      return NextResponse.json(
        { error: "Another member already uses that name." },
        { status: 409 }
      );
    }
    throw err;
  }

  const changes: string[] = [];
  if (parsed.data.name !== undefined && parsed.data.name !== existing.name) {
    changes.push(`Renamed "${existing.name}" → "${parsed.data.name}"`);
  }
  if (parsed.data.yearlyGoal !== undefined && parsed.data.yearlyGoal !== existing.yearlyGoal) {
    const target = parsed.data.name ?? existing.name;
    changes.push(
      parsed.data.yearlyGoal
        ? `Set ${target}'s yearly goal to ${fmtCompact(parsed.data.yearlyGoal)}`
        : `Reset ${target}'s goal to group default`
    );
  }

  if (changes.length > 0) {
    await recordEditLog({
      groupId: group.id,
      action: "member_update",
      memberId: existing.id,
      targetName: parsed.data.name ?? existing.name,
      summary: changes.join(" · "),
      actorLabel: extractActorLabel(req),
    });
  }

  const full = await loadGroupDTOBySlug(group.slug);
  return NextResponse.json({ group: full });
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ slug: string; memberId: string }> }
) {
  const { slug, memberId } = await context.params;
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

  const existing = await prisma.member.findFirst({
    where: { id: memberId, groupId: group.id },
    include: { _count: { select: { entries: true } } },
  });
  if (!existing) {
    return NextResponse.json({ error: "Member not found" }, { status: 404 });
  }

  await prisma.member.delete({ where: { id: existing.id } });

  const entryNote =
    existing._count.entries > 0
      ? ` (${existing._count.entries} logged month${existing._count.entries === 1 ? "" : "s"})`
      : "";
  await recordEditLog({
    groupId: group.id,
    action: "member_remove",
    memberId: null,
    targetName: existing.name,
    summary: `Removed friend "${existing.name}"${entryNote}`,
    actorLabel: extractActorLabel(req),
  });

  const full = await loadGroupDTOBySlug(group.slug);
  return NextResponse.json({ group: full });
}
