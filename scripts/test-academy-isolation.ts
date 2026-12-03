#!/usr/bin/env tsx
/**
 * Cross-academy isolation test — the guarantees the Futsal plan rests on,
 * checked against a real database through the app's own scoped client.
 *
 * It creates two throwaway academies, works in each, and checks that neither
 * can read, change, delete or point at the other's records; that records
 * created inside other records are stamped too; that code with no academy is
 * refused; and that a write bypassing the client is refused by the database.
 * Everything it creates is removed at the end, pass or fail.
 *
 * Local databases only — it refuses to run against production.
 *
 *   npm run test:academy-isolation
 */
import dotenv from "dotenv";

dotenv.config();

/** Mirrors isLocalPostgresUrl() in src/lib/db.ts. */
function isLocalPostgresUrl(url: string): boolean {
  return /^postgres(ql)?:\/\/[^/@]*@?(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(url);
}

if (!isLocalPostgresUrl(process.env.DATABASE_URL ?? "")) {
  console.error("❌ Refusing to run: DATABASE_URL is not a local database. This test writes and deletes data.");
  process.exit(1);
}

const A = "isotest_academy_a";
const B = "isotest_academy_b";
let failures = 0;
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${what}`);
  if (!ok) failures++;
};
const refused = async (fn: () => Promise<unknown>, errorName?: string) => {
  try {
    await fn();
    return false;
  } catch (e) {
    return !errorName || (e as Error).name === errorName;
  }
};

async function main() {
  // Imported after dotenv: src/lib/db.ts reads DATABASE_URL at import time.
  const { db } = await import("@/lib/db");
  const { runWithAcademy, withoutAcademyScope, clearAcademyCache } = await import("@/lib/academy-scope");
  const inA = <T>(fn: () => Promise<T>) => runWithAcademy(A, fn);
  const inB = <T>(fn: () => Promise<T>) => runWithAcademy(B, fn);

  const cleanup = async () => {
    await withoutAcademyScope(async () => {
      await db.orderItem.deleteMany({ where: { academyId: { in: [A, B] } } });
      await db.order.deleteMany({ where: { academyId: { in: [A, B] } } });
      await db.lead.deleteMany({ where: { academyId: { in: [A, B] } } });
      await db.leadStatus.deleteMany({ where: { academyId: { in: [A, B] } } });
      await db.player.deleteMany({ where: { academyId: { in: [A, B] } } });
    });
    await db.user.deleteMany({ where: { email: { startsWith: "isotest-" } } });
    await db.product.deleteMany({ where: { name: "isotest product" } });
    await db.academy.deleteMany({ where: { id: { in: [A, B] } } });
    clearAcademyCache();
  };

  await cleanup();
  try {
    await db.academy.createMany({
      data: [
        { id: A, slug: "isotest-a", name: "Isolation test A", sortOrder: 98 },
        { id: B, slug: "isotest-b", name: "Isolation test B", sortOrder: 99 },
      ],
    });

    console.log("\n— Reads and writes stay in their academy");
    const a1 = await inA(() => db.leadStatus.create({ data: { name: "isotest A1" } }));
    await inA(() => db.leadStatus.createMany({ data: [{ name: "isotest A2" }, { name: "isotest A3" }] }));
    await inB(() => db.leadStatus.create({ data: { name: "isotest B1" } }));
    check(a1.academyId === A, "create stamps the active academy");
    check((await inA(() => db.leadStatus.count({ where: { name: { startsWith: "isotest" } } }))) === 3, "count sees only its own rows");
    check((await inB(() => db.leadStatus.findMany({ where: { name: { startsWith: "isotest" } } }))).length === 1, "findMany sees only its own rows");
    check((await inB(() => db.leadStatus.findUnique({ where: { id: a1.id } }))) === null, "findUnique of the other academy's id → null");
    check(await refused(() => inB(() => db.leadStatus.update({ where: { id: a1.id }, data: { name: "x" } }))), "update of the other academy's row fails");
    check((await inB(() => db.leadStatus.updateMany({ where: { id: a1.id }, data: { name: "x" } }))).count === 0, "updateMany changes nothing in the other academy");
    check((await inB(() => db.leadStatus.deleteMany({ where: { id: a1.id } }))).count === 0, "deleteMany deletes nothing in the other academy");
    await inA(() => db.leadStatus.update({ where: { id: a1.id }, data: { name: "isotest A1b", academyId: B } as never }));
    check((await withoutAcademyScope(() => db.leadStatus.findUnique({ where: { id: a1.id } })))?.academyId === A, "an update cannot move a row to the other academy");
    const up = await inB(() => db.leadStatus.upsert({ where: { id: a1.id }, update: { name: "x" }, create: { name: "isotest B2" } }));
    check(up.id !== a1.id && up.academyId === B, "upsert on the other academy's id creates in its own");
    check((await inA(() => db.$transaction(async (tx) => tx.leadStatus.count({ where: { name: { startsWith: "isotest" } } })))) === 3, "interactive transactions are scoped");

    console.log("\n— References cannot cross academies");
    check(await refused(() => inB(() => db.lead.create({ data: { fullName: "isotest", statusId: a1.id } })), "AcademyReferenceError"), "a foreign key to the other academy's record is refused");
    check(await refused(() => inB(() => db.lead.create({ data: { fullName: "isotest", status: { connect: { id: a1.id } } } as never })), "AcademyReferenceError"), "connect to the other academy's record is refused");
    const ownLead = await inA(() => db.lead.create({ data: { fullName: "isotest lead", statusId: a1.id } }));
    check(!!ownLead.id, "a foreign key within the same academy is allowed");

    console.log("\n— Records created inside other records are stamped");
    const product = await db.product.create({ data: { name: "isotest product", price: 1, stock: 10 } });
    const order = await inA(() =>
      db.order.create({ data: { orderNumber: `ISOTEST-${Date.now()}`, totalAmount: 1, items: { create: [{ productId: product.id, quantity: 1, price: 1 }] } }, include: { items: true } }),
    );
    check(order.items.every((i) => i.academyId === A), "an order's nested items get the order's academy");
    const parent = await inB(() =>
      db.user.create({ data: { email: `isotest-parent-${Date.now()}@example.test`, name: "isotest", players: { create: [{ fullName: "isotest child" }] } }, include: { players: true } }),
    );
    check(parent.players.every((p) => p.academyId === B), "a player created under a shared user gets the academy");

    console.log("\n— Without an academy, nothing runs");
    check(await refused(() => db.leadStatus.findMany(), "AcademyContextError"), "a scoped query with no academy is refused");
    check((await db.wilaya.count()) > 0, "shared tables work without an academy");
    check((await withoutAcademyScope(() => db.leadStatus.count({ where: { name: { startsWith: "isotest" } } }))) === 5, "withoutAcademyScope deliberately sees both academies");
    check(await refused(() => db.$executeRawUnsafe(`INSERT INTO lead_statuses (id, name, "updatedAt") VALUES ('isotest_raw', 'raw', now())`)), "a write bypassing the client is refused by the database");
  } finally {
    await cleanup();
  }

  console.log(failures ? `\n❌ ${failures} isolation check(s) failed` : "\n✅ All isolation checks passed");
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error("❌ Isolation test crashed:", e);
  process.exit(1);
});
