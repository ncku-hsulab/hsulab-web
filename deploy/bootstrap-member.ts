import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { z } from "zod";
import { memberSlugBase } from "../src/lib/public-slug";
import { newId } from "../src/server/ids.server";

// Host operator only: use the subject read from Portal, never infer it from email.
const [issuer, subject, displayName] = z
  .tuple([z.url(), z.uuid(), z.string().trim().min(1).max(120)])
  .parse(process.argv.slice(2));
const origin = new URL(issuer);
if (origin.href !== origin.origin + "/" || origin.origin !== process.env.WEBSITE_OIDC_ISSUER)
  throw new Error("Issuer must match this website's configured OIDC origin");
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: z.url().parse(process.env.DATABASE_URL) }),
});
try {
  const createdId = newId();
  const member = await db.$transaction(async (tx) => {
    const existing = await tx.member.findUnique({
      where: {
        centralIssuer_centralSubject: { centralIssuer: origin.origin, centralSubject: subject },
      },
    });
    if (existing) {
      if (existing.displayName !== displayName)
        throw new Error("Subject is already linked to another name");
      return existing;
    }
    // A readable address from a Latin name, else member-<id>; numbered if taken.
    const base = memberSlugBase(displayName, createdId);
    let slug = base;
    for (let n = 2; await tx.member.findUnique({ where: { slug } }); n++) slug = `${base}-${n}`;
    const created = await tx.member.create({
      data: {
        id: createdId,
        slug,
        displayName,
        centralIssuer: origin.origin,
        centralSubject: subject,
        isListed: false,
      },
    });
    await tx.contentAudit.create({
      data: {
        kind: "member",
        contentId: created.id,
        action: "operator-create",
        actorIssuer: "urn:hsulab:host-operator",
        actorSubject: "bootstrap-member",
        actorMemberId: "operator",
        version: created.version,
      },
    });
    return created;
  });
  process.stdout.write(JSON.stringify({ id: member.id, listed: member.isListed }) + "\n");
} finally {
  await db.$disconnect();
}
