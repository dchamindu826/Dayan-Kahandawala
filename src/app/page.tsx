import type { Metadata } from "next";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import Landing from "@/components/site/Landing";

export const metadata: Metadata = {
  title: { absolute: "Dayan Kahandawala Academy of Dance" },
  description: "Kandyan, Low Country and modern dance classes, and the Dayan Kahandawala costume studio. Where tradition meets passion, since 1995.",
  robots: { index: true, follow: true },
  openGraph: { title: "Dayan Kahandawala Academy of Dance", description: "Where tradition meets passion, since 1995.", images: ["/landing/dance-poster.jpg"] },
};

// Read the branch list on each visit (not at build time, when there may be no database)
export const dynamic = "force-dynamic";

export default async function Home() {
  const branches = await db
    .select({ id: schema.branches.id, name: schema.branches.name, address: schema.branches.address, phone: schema.branches.phone })
    .from(schema.branches)
    .where(eq(schema.branches.hasClasses, true))
    .orderBy(asc(schema.branches.name))
    .catch(() => []);
  return <Landing branches={branches} loginHref="/login" />;
}
