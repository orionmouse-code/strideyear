import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { isGroupUnlocked } from "@/lib/auth";
import { loadGroupDTOBySlug } from "@/lib/group-loader";
import { extractActorLabel, recordEditLog } from "@/lib/audit";

const addMemberSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(28),
  yearlyGoal: z.number().int().min(10_000).max(50_000_000).nullable().optional(),
  colorIndex: z.number().int().min(0).max(5).optional(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const group = await prisma.group.findUnique({
    where: { slug: slug.toLowerCase() },
    include: { _count: { select: { members: true } } },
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

  const parsed = addMemberSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid member data" },
      { status: 400 }
    );
  }

  let createdMemberId: string;
  try {
    const created = await prisma.member.create({
      data: {
        groupId: group.id,
        name: parsed.data.name,
        yearlyGoal: parsed.data.yearlyGoal ?? null,
        colorIndex: parsed.data.colorIndex ?? group._count.members % 6,
      },
      select: { id: true },
    });
    createdMemberId = created.id;
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code === "P2002") {
      return NextResponse.json(
        { error: `"${parsed.data.name}" is already in this group.` },
        { status: 409 }
      );
    }
    throw err;
  }

  await recordEditLog({
    groupId: group.id,
    action: "member_add",
    memberId: createdMemberId,
    targetName: parsed.data.name,
    summary: `Added friend "${parsed.data.name}" to the group`,
    actorLabel: extractActorLabel(req),
  });

  const full = await loadGroupDTOBySlug(group.slug);
  return NextResponse.json({ group: full }, { status: 201 });
}
