import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hashPasscode, isGroupUnlocked } from "@/lib/auth";
import { loadGroupDTOBySlug } from "@/lib/group-loader";
import { extractActorLabel, recordEditLog } from "@/lib/audit";
import { fmtCompact } from "@/lib/analytics";

const patchGroupSchema = z.object({
  name: z.string().trim().min(2).max(48).optional(),
  yearlyGoal: z.number().int().min(10_000).max(50_000_000).optional(),
  unit: z.enum(["mi", "km"]).optional(),
  newPasscode: z.string().trim().min(4).max(64).optional(),
});

export async function GET(
  _req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const normalized = slug.toLowerCase();

  const meta = await prisma.group.findUnique({
    where: { slug: normalized },
    select: { id: true, slug: true, name: true },
  });

  if (!meta) {
    return NextResponse.json({ error: "Group not found" }, { status: 404 });
  }

  const unlocked = await isGroupUnlocked(meta.id);
  if (!unlocked) {
    return NextResponse.json({
      unlocked: false,
      group: { slug: meta.slug, name: meta.name },
    });
  }

  const full = await loadGroupDTOBySlug(normalized);
  return NextResponse.json({ unlocked: true, group: full });
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const group = await prisma.group.findUnique({
    where: { slug: slug.toLowerCase() },
    select: { id: true, slug: true, name: true, yearlyGoal: true, unit: true },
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

  const parsed = patchGroupSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input" },
      { status: 400 }
    );
  }

  const updateData: {
    name?: string;
    yearlyGoal?: number;
    unit?: string;
    passcodeHash?: string;
  } = {};

  const changes: string[] = [];
  if (parsed.data.name !== undefined && parsed.data.name !== group.name) {
    updateData.name = parsed.data.name;
    changes.push(`Renamed group to "${parsed.data.name}"`);
  }
  if (parsed.data.yearlyGoal !== undefined && parsed.data.yearlyGoal !== group.yearlyGoal) {
    updateData.yearlyGoal = parsed.data.yearlyGoal;
    changes.push(`Changed yearly goal: ${fmtCompact(group.yearlyGoal)} → ${fmtCompact(parsed.data.yearlyGoal)}`);
  }
  if (parsed.data.unit !== undefined && parsed.data.unit !== group.unit) {
    updateData.unit = parsed.data.unit;
    changes.push(`Switched distance unit to ${parsed.data.unit === "km" ? "kilometers" : "miles"}`);
  }
  if (parsed.data.newPasscode !== undefined) {
    updateData.passcodeHash = hashPasscode(parsed.data.newPasscode);
    changes.push("Updated group passcode");
  }

  if (Object.keys(updateData).length > 0) {
    await prisma.group.update({
      where: { id: group.id },
      data: updateData,
    });
  }

  if (changes.length > 0) {
    await recordEditLog({
      groupId: group.id,
      action: "group_update",
      targetName: parsed.data.name ?? group.name,
      summary: changes.join(" · "),
      actorLabel: extractActorLabel(req),
    });
  }

  const full = await loadGroupDTOBySlug(group.slug);
  return NextResponse.json({ group: full });
}
