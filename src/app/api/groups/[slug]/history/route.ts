import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isGroupUnlocked } from "@/lib/auth";
import { loadGroupDTOBySlug } from "@/lib/group-loader";

export async function GET(
  _req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const normalized = slug.toLowerCase();

  const group = await prisma.group.findUnique({
    where: { slug: normalized },
    select: { id: true, slug: true },
  });

  if (!group) {
    return NextResponse.json({ error: "Group not found" }, { status: 404 });
  }
  if (!(await isGroupUnlocked(group.id))) {
    return NextResponse.json({ error: "Passcode required" }, { status: 401 });
  }

  const full = await loadGroupDTOBySlug(group.slug);
  return NextResponse.json({ group: full, editLogs: full?.editLogs ?? [] });
}
