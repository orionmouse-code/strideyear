import { prisma } from "./prisma";
import type { EditLogAction } from "./analytics";

export function extractActorLabel(req: Request, bodyActor?: string | null): string | null {
  const raw = bodyActor ?? req.headers.get("x-stride-actor") ?? "";
  const cleaned = raw.trim().slice(0, 28);
  return cleaned.length > 0 ? cleaned : null;
}

export async function recordEditLog(input: {
  groupId: string;
  action: EditLogAction;
  memberId?: string | null;
  targetName: string;
  year?: number | null;
  month?: number | null;
  previousValue?: number | null;
  newValue?: number | null;
  summary: string;
  actorLabel?: string | null;
}): Promise<void> {
  await prisma.editLog.create({
    data: {
      groupId: input.groupId,
      action: input.action,
      memberId: input.memberId ?? null,
      targetName: input.targetName,
      year: input.year ?? null,
      month: input.month ?? null,
      previousValue: input.previousValue ?? null,
      newValue: input.newValue ?? null,
      summary: input.summary,
      actorLabel: input.actorLabel ?? null,
    },
  });
}
