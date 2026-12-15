import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  getUnlockedGroupIds,
  grantGroupAccess,
  hashPasscode,
  slugifyGroupName,
} from "@/lib/auth";

const createGroupSchema = z.object({
  name: z.string().trim().min(2, "Group name must be at least 2 characters").max(48),
  slug: z.string().trim().max(40).optional(),
  passcode: z.string().trim().min(4, "Passcode must be at least 4 characters").max(64),
  yearlyGoal: z.number().int().min(10_000).max(50_000_000).optional(),
  unit: z.enum(["mi", "km"]).optional(),
  initialMembers: z.array(z.string().trim().min(1).max(28)).max(20).optional(),
});

export async function GET() {
  const unlockedIds = await getUnlockedGroupIds();
  if (unlockedIds.length === 0) {
    return NextResponse.json({ groups: [] });
  }

  const groups = await prisma.group.findMany({
    where: { id: { in: unlockedIds } },
    select: {
      id: true,
      slug: true,
      name: true,
      yearlyGoal: true,
      unit: true,
      _count: { select: { members: true } },
    },
  });

  // Preserve most-recently-accessed order from cookie
  const byId = new Map(groups.map((g) => [g.id, g]));
  const ordered = unlockedIds
    .map((id) => byId.get(id))
    .filter((g): g is NonNullable<typeof g> => Boolean(g))
    .map((g) => ({
      id: g.id,
      slug: g.slug,
      name: g.name,
      yearlyGoal: g.yearlyGoal,
      unit: g.unit,
      memberCount: g._count.members,
    }));

  return NextResponse.json({ groups: ordered });
}

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = createGroupSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input" },
      { status: 400 }
    );
  }

  const { name, passcode, yearlyGoal, unit, initialMembers } = parsed.data;
  const customSlug = parsed.data.slug ? slugifyGroupName(parsed.data.slug) : "";
  let slug = customSlug || slugifyGroupName(name);

  if (slug.length < 2) {
    slug = "crew-" + Math.random().toString(36).slice(2, 7);
  }

  const existing = await prisma.group.findUnique({ where: { slug } });
  if (existing) {
    if (customSlug) {
      return NextResponse.json(
        { error: `Invite code "${slug}" is already taken. Try another one.` },
        { status: 409 }
      );
    }
    slug = `${slug.slice(0, 30)}-${Math.random().toString(36).slice(2, 6)}`;
  }

  const uniqueMemberNames = Array.from(
    new Map(
      (initialMembers ?? [])
        .map((m) => m.trim())
        .filter(Boolean)
        .map((m) => [m.toLowerCase(), m])
    ).values()
  );

  const group = await prisma.group.create({
    data: {
      slug,
      name,
      passcodeHash: hashPasscode(passcode),
      yearlyGoal: yearlyGoal ?? 3_200_000,
      unit: unit ?? "mi",
      members: {
        create: uniqueMemberNames.map((memberName, idx) => ({
          name: memberName,
          colorIndex: idx % 6,
        })),
      },
    },
    select: {
      id: true,
      slug: true,
      name: true,
      yearlyGoal: true,
      unit: true,
    },
  });

  await grantGroupAccess(group.id);

  return NextResponse.json({ group }, { status: 201 });
}
