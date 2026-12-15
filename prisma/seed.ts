import { PrismaClient } from "@prisma/client";
import crypto from "crypto";

const prisma = new PrismaClient();

function hashPasscode(passcode: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(passcode.trim(), salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

async function main() {
  const slug = "demo-crew";
  const existing = await prisma.group.findUnique({ where: { slug } });
  if (existing) {
    console.log(`Demo group "${slug}" already exists — skipping seed.`);
    return;
  }

  const group = await prisma.group.create({
    data: {
      slug,
      name: "Trail Crew (Demo)",
      passcodeHash: hashPasscode("steps2026"),
      yearlyGoal: 3_200_000,
      unit: "mi",
    },
  });

  const seedMembers: {
    name: string;
    colorIndex: number;
    yearlyGoal: number | null;
    steps2026: (number | null)[];
  }[] = [
    {
      name: "Maya",
      colorIndex: 0,
      yearlyGoal: null,
      steps2026: [292400, 274800, 305200, 298600, 314500, 309100, 318400, 312900, 301200, 308700, 294500, null],
    },
    {
      name: "Alex",
      colorIndex: 1,
      yearlyGoal: null,
      steps2026: [228500, 236200, 261400, 278900, 296400, 311800, 319200, 326500, 331400, 338900, 329600, null],
    },
    {
      name: "Devon",
      colorIndex: 2,
      yearlyGoal: 3_400_000,
      steps2026: [218000, 204500, 248300, 289200, 322400, 344100, 368500, 354200, 306800, 268400, 239100, null],
    },
    {
      name: "Priya",
      colorIndex: 3,
      yearlyGoal: null,
      steps2026: [264100, 252400, 268900, 261500, 271200, 265800, 273400, 269100, 262700, 270400, 259800, null],
    },
    {
      name: "Sam",
      colorIndex: 4,
      yearlyGoal: 2_800_000,
      steps2026: [178400, 184200, 206500, 219800, 238400, 249200, 264800, 278100, 286400, 298500, 291200, null],
    },
  ];

  for (const m of seedMembers) {
    const member = await prisma.member.create({
      data: {
        groupId: group.id,
        name: m.name,
        colorIndex: m.colorIndex,
        yearlyGoal: m.yearlyGoal,
      },
    });

    const entries = m.steps2026
      .map((steps, month) => (steps !== null ? { memberId: member.id, year: 2026, month, steps } : null))
      .filter((x): x is { memberId: string; year: number; month: number; steps: number } => x !== null);

    await prisma.stepEntry.createMany({ data: entries });
  }

  console.log(`Seeded demo group "${slug}" (passcode: steps2026) with 5 friends.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
