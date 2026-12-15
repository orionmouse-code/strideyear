import { prisma } from "./prisma";
import type { DistanceUnit, GroupDTO } from "./analytics";

export async function loadGroupDTOBySlug(slug: string): Promise<GroupDTO | null> {
  const group = await prisma.group.findUnique({
    where: { slug: slug.toLowerCase() },
    include: {
      members: {
        orderBy: { createdAt: "asc" },
        include: {
          entries: {
            orderBy: [{ year: "asc" }, { month: "asc" }],
          },
        },
      },
    },
  });

  if (!group) return null;

  return {
    id: group.id,
    slug: group.slug,
    name: group.name,
    yearlyGoal: group.yearlyGoal,
    unit: (group.unit === "km" ? "km" : "mi") as DistanceUnit,
    members: group.members.map((m) => ({
      id: m.id,
      name: m.name,
      colorIndex: m.colorIndex,
      yearlyGoal: m.yearlyGoal,
      entries: m.entries.map((e) => ({
        year: e.year,
        month: e.month,
        steps: e.steps,
      })),
    })),
  };
}
