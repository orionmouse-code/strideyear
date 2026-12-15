import { prisma } from "@/lib/prisma";
import { getUnlockedGroupIds } from "@/lib/auth";
import { HomeClient, type UnlockedGroupSummary } from "@/components/HomeClient";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const unlockedIds = await getUnlockedGroupIds();

  let initialGroups: UnlockedGroupSummary[] = [];
  if (unlockedIds.length > 0) {
    const found = await prisma.group.findMany({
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
    const byId = new Map(found.map((g) => [g.id, g]));
    initialGroups = unlockedIds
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
  }

  const demoExists = await prisma.group.findUnique({
    where: { slug: "demo-crew" },
    select: { id: true },
  });

  return <HomeClient initialGroups={initialGroups} hasDemoGroup={Boolean(demoExists)} />;
}
