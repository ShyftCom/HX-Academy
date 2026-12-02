"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { readJsonOrThrow, apiErrorMessage } from "@/lib/api-error";
import { useRouter } from "next/navigation";
import { usePermissions } from "@/hooks/use-permissions";
import { PERMISSIONS } from "@/lib/permission-names";
import { attributesFor, FIFA_POSITIONS, type FifaPosition } from "@/lib/fifa";

type TestInfo = { name: string; protocol: string | null; isDefault: boolean };
type TestNames = Record<FifaPosition, Record<string, [TestInfo, TestInfo]>>;
type Draft = Record<string, { name: string; protocol: string }>;
const key = (p: string, a: string, s: number) => `${p}|${a}|${s}`;

/**
 * The academy's own names and protocols for the twelve tests of each position,
 * as its technical staff define them (the spec leaves them to the academy).
 * A blank name restores the built-in default.
 */
export default function FifaTestsPage() {
  const { t } = useTranslation("common");
  const qc = useQueryClient();
  const router = useRouter();
  // The route under /dashboard/fifa only needs fifa:view; editing tests needs fifa:manage.
  const { can, isLoading: permsLoading } = usePermissions();
  const allowed = permsLoading || can(PERMISSIONS.FIFA_MANAGE);
  useEffect(() => { if (!allowed) router.replace("/dashboard/fifa"); }, [allowed, router]);
  const [position, setPosition] = useState<FifaPosition>("attacker");
  // Only what the user has changed; everything else is read from the saved tests.
  const [edits, setEdits] = useState<Draft>({});
  const { data } = useQuery<TestNames>({ queryKey: ["fifa-tests"], queryFn: () => fetch("/api/fifa/tests").then(readJsonOrThrow<TestNames>) });
  const current = (p: FifaPosition, a: string, s: 1 | 2) => {
    const k = key(p, a, s);
    if (edits[k]) return edits[k];
    const info = data?.[p]?.[a]?.[s - 1];
    return { name: info?.name ?? "", protocol: info?.protocol ?? "" };
  };

  const save = useMutation({
    mutationFn: () => {
      // Every edited test, on every position's tab — not only the one on screen.
      const rows = Object.entries(edits).map(([k, v]) => {
        const [p, a, slot] = k.split("|");
        return { position: p, attribute: a, slot: Number(slot), ...v };
      });
      return fetch("/api/fifa/tests", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(rows) }).then(readJsonOrThrow);
    },
    onSuccess: async () => { await qc.invalidateQueries({ queryKey: ["fifa-tests"] }); setEdits({}); toast.success(t("bo.fifa.tests_saved")); },
    onError: (e) => toast.error(apiErrorMessage(e, t, t("toast.save_failed"))),
  });

  const set = (p: FifaPosition, a: string, s: 1 | 2, field: "name" | "protocol", v: string) =>
    setEdits((d) => ({ ...d, [key(p, a, s)]: { ...current(p, a, s), [field]: v } }));

  if (!allowed) return null;
  return (
    <div className="space-y-5">
      <PageHeader
        title={t("bo.fifa.tests_page_title")}
        description={t("bo.fifa.tests_page_body")}
        breadcrumbs={[{ label: t("bo.fifa.title"), href: "/dashboard/fifa" }, { label: t("bo.fifa.tests") }]}
      />
      <div className="flex flex-wrap gap-2" role="tablist">
        {FIFA_POSITIONS.map((p) => (
          <Button key={p} role="tab" aria-selected={p === position} variant={p === position ? "default" : "outline"} size="sm" onClick={() => setPosition(p)}>
            {t(`bo.fifa.positions.${p}`)}
          </Button>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {attributesFor(position).map((a) => (
          <Card key={a}>
            <CardHeader><CardTitle className="text-base">{t(`bo.fifa.attributes.${a}`)} ({a})</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              {([1, 2] as const).map((s) => {
                const value = current(position, a, s);
                return (
                  <div key={s} className="space-y-1.5">
                    <Input aria-label={t("bo.fifa.test_n", { n: s })} placeholder={t("bo.fifa.test_n", { n: s })} value={value.name} onChange={(e) => set(position, a, s, "name", e.target.value)} maxLength={120} />
                    <Input aria-label={t("bo.fifa.protocol")} placeholder={t("bo.fifa.protocol")} value={value.protocol} onChange={(e) => set(position, a, s, "protocol", e.target.value)} className="text-xs" />
                  </div>
                );
              })}
            </CardContent>
          </Card>
        ))}
      </div>
      <Button loading={save.isPending} disabled={!Object.keys(edits).length} onClick={() => save.mutate()}>{t("bo.save_changes")}</Button>
    </div>
  );
}
