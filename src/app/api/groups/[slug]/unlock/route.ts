import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { grantGroupAccess, revokeGroupAccess, verifyPasscode } from "@/lib/auth";
import { loadGroupDTOBySlug } from "@/lib/group-loader";

const unlockSchema = z.object({
  passcode: z.string().min(1, "Enter the group passcode"),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const normalized = slug.toLowerCase();

  const group = await prisma.group.findUnique({
    where: { slug: normalized },
    select: { id: true, slug: true, passcodeHash: true },
  });

  if (!group) {
    return NextResponse.json({ error: "Group not found" }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = unlockSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Passcode required" },
      { status: 400 }
    );
  }

  if (!verifyPasscode(parsed.data.passcode, group.passcodeHash)) {
    return NextResponse.json(
      { error: "Incorrect passcode. Please try again." },
      { status: 401 }
    );
  }

  await grantGroupAccess(group.id);
  const full = await loadGroupDTOBySlug(group.slug);
  return NextResponse.json({ unlocked: true, group: full });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const group = await prisma.group.findUnique({
    where: { slug: slug.toLowerCase() },
    select: { id: true },
  });

  if (group) {
    await revokeGroupAccess(group.id);
  }
  return NextResponse.json({ ok: true });
}
