import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { isGroupUnlocked } from "@/lib/auth";
import { loadGroupDTOBySlug } from "@/lib/group-loader";
import { PasscodeGate } from "@/components/PasscodeGate";
import { GroupWorkspace } from "@/components/GroupWorkspace";

export const dynamic = "force-dynamic";

export default async function GroupPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const normalized = slug.toLowerCase();

  const meta = await prisma.group.findUnique({
    where: { slug: normalized },
    select: { id: true, slug: true, name: true },
  });

  if (!meta) {
    return (
      <main className="container" style={{ maxWidth: 480, paddingTop: 64 }}>
        <div className="card stack-md" style={{ textAlign: "center" }}>
          <h1 className="h1" style={{ fontSize: 22 }}>
            Group not found
          </h1>
          <p className="text-sm muted" style={{ margin: 0 }}>
            We couldn’t find a step group at <span className="mono">/g/{normalized}</span>. Double-check your invite link or create a new group.
          </p>
          <div>
            <Link href="/" className="btn btn-primary">
              Back to StrideYear Home
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const unlocked = await isGroupUnlocked(meta.id);
  if (!unlocked) {
    return <PasscodeGate slug={meta.slug} groupName={meta.name} />;
  }

  const fullGroup = await loadGroupDTOBySlug(meta.slug);
  if (!fullGroup) {
    return <PasscodeGate slug={meta.slug} groupName={meta.name} />;
  }

  return <GroupWorkspace initialGroup={fullGroup} />;
}
