"use client";

import { useEffect, useMemo, useState } from "react";
import { usePermissions } from "@/hooks/use-permissions";
import { PERMISSIONS } from "@/lib/permission-names";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { FifaCard } from "@/components/fifa/fifa-card";
import { readJsonOrThrow, apiErrorMessage } from "@/lib/api-error";
import { attributesFor, computeEvaluation, FIFA_POSITIONS, isTestScore, type FifaPosition } from "@/lib/fifa";

interface PlayerOption { id: string; fullName: string; photo: string | null; category: string | null; position: string | null }
type TestNames = Record<FifaPosition, Record<string, [{ name: string; protocol: string | null }, { name: string; protocol: string | null }]>>;

const selectCls = "w-full rounded-md border border-[var(--ob-line-strong)] bg-[var(--ob-surface)] px-3 py-2 text-sm";

/** The player's own position, when it maps onto one of the four. */
function positionFromRecord(raw: string | null): FifaPosition | "" {
  const v = (raw ?? "").toLowerCase();
  if (/gard|goal|gk/.test(v)) return "goalkeeper";
  if (/d[ée]f/.test(v)) return "defender";
  if (/mil|mid/.test(v)) return "midfielder";
  if (/att|for|str|ail|wing/.test(v)) return "attacker";
  return "";
}

/**
 * New evaluation: player (category comes from their record), position (which
 * decides the six characteristics), then two tests per characteristic. The
 * card updates as the scores are typed; the server recomputes everything.
 */
export default function NewFifaEvaluationPage() {
  const { t } = useTranslation("common");
  const router = useRouter();
  const preselected = useSearchParams().get("playerId") ?? "";
  // The route under /dashboard/fifa only needs fifa:view; recording needs fifa:evaluate.
  const { can, isLoading: permsLoading } = usePermissions();
  const allowed = permsLoading || can(PERMISSIONS.FIFA_EVALUATE);
  useEffect(() => { if (!allowed) router.replace("/dashboard/fifa"); }, [allowed, router]);
  const [playerId, setPlayerId] = useState(preselected);
  const [position, setPosition] = useState<FifaPosition | "">("");
  const [tests, setTests] = useState<Record<string, [string, string]>>({});
  const [notes, setNotes] = useState("");

  const { data: players = [] } = useQuery<PlayerOption[]>({
    queryKey: ["fifa-players", ""],
    queryFn: () => fetch("/api/fifa/players").then(readJsonOrThrow<PlayerOption[]>),
  });
  const { data: testNames } = useQuery<TestNames>({
    queryKey: ["fifa-tests"],
    queryFn: () => fetch("/api/fifa/tests").then(readJsonOrThrow<TestNames>),
  });

  const player = players.find((p) => p.id === playerId) ?? null;
  const effectivePosition: FifaPosition | "" = position || positionFromRecord(player?.position ?? null);

  const numeric = useMemo(
    () => Object.fromEntries(Object.entries(tests).map(([k, [a, b]]) => [k, [a === "" ? NaN : Number(a), b === "" ? NaN : Number(b)]])) as Record<string, [number, number]>,
    [tests],
  );
  const result = effectivePosition ? computeEvaluation(effectivePosition, numeric) : null;
  const complete = !!result && !("error" in result);

  const save = useMutation({
    mutationFn: () =>
      fetch("/api/fifa/evaluations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playerId, position: effectivePosition, tests: numeric, notes }),
      }).then(readJsonOrThrow),
    onSuccess: () => { toast.success(t("bo.fifa.saved")); router.push(`/dashboard/fifa/${playerId}`); },
    onError: (e) => toast.error(apiErrorMessage(e, t, t("toast.save_failed"))),
  });

  const setTest = (code: string, i: 0 | 1, v: string) =>
    setTests((prev) => {
      const pair: [string, string] = [...(prev[code] ?? ["", ""])] as [string, string];
      pair[i] = v;
      return { ...prev, [code]: pair };
    });

  if (!allowed) return null;
  return (
    <div className="space-y-5">
      <PageHeader
        title={t("bo.fifa.new")}
        breadcrumbs={[{ label: t("bo.fifa.title"), href: "/dashboard/fifa" }, { label: t("bo.fifa.new") }]}
      />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_auto]">
        <div className="space-y-5">
          <Card>
            <CardContent className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-3">
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="fifa-player">{t("bo.fifa.player")}</Label>
                <select id="fifa-player" className={selectCls} value={playerId} onChange={(e) => { setPlayerId(e.target.value); setPosition(""); }}>
                  <option value="">{t("bo.fifa.choose_player")}</option>
                  {players.map((p) => <option key={p.id} value={p.id}>{p.fullName}</option>)}
                </select>
              </div>
              <div className="space-y-1">
                <Label>{t("bo.fifa.category")}</Label>
                <p className="flex h-[38px] items-center text-sm">
                  {player ? (player.category ?? <span className="text-[var(--ob-text-muted)]">{t("bo.fifa.no_category")}</span>) : "—"}
                </p>
              </div>
              <div className="space-y-1 sm:col-span-3">
                <Label htmlFor="fifa-position">{t("bo.fifa.position")}</Label>
                <select id="fifa-position" className={selectCls} value={effectivePosition} onChange={(e) => setPosition(e.target.value as FifaPosition)} disabled={!player}>
                  <option value="">{t("bo.fifa.choose_position")}</option>
                  {FIFA_POSITIONS.map((p) => <option key={p} value={p}>{t(`bo.fifa.positions.${p}`)}</option>)}
                </select>
              </div>
            </CardContent>
          </Card>

          {player && effectivePosition && (
            <Card>
              <CardHeader><CardTitle>{t("bo.fifa.tests_title")}</CardTitle></CardHeader>
              <CardContent className="space-y-4">
                <p className="text-sm text-[var(--ob-text-muted)]">{t("bo.fifa.tests_hint")}</p>
                {attributesFor(effectivePosition).map((code) => {
                  const names = testNames?.[effectivePosition]?.[code];
                  // Shown as soon as this characteristic's two tests are in, not only once all twelve are.
                  const [a, b] = numeric[code] ?? [NaN, NaN];
                  const value = isTestScore(a) && isTestScore(b) ? (a + b) / 2 : null;
                  return (
                    <fieldset key={code} className="rounded-lg border border-[var(--ob-line)] p-3">
                      <legend className="px-1 text-sm font-semibold">{t(`bo.fifa.attributes.${code}`)} ({code})</legend>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                        {([0, 1] as const).map((i) => {
                          const raw = tests[code]?.[i] ?? "";
                          const bad = raw !== "" && !isTestScore(Number(raw));
                          return (
                            <div key={i} className="space-y-1">
                              <Label htmlFor={`t-${code}-${i}`} title={names?.[i]?.protocol ?? undefined}>{names?.[i]?.name ?? t("bo.fifa.test_n", { n: i + 1 })}</Label>
                              <Input id={`t-${code}-${i}`} type="number" inputMode="decimal" min={0} max={100} step="any" value={raw} onChange={(e) => setTest(code, i, e.target.value)} aria-invalid={bad || undefined} className={bad ? "border-red-500" : undefined} />
                            </div>
                          );
                        })}
                        <p className="pb-2 text-end text-sm text-[var(--ob-text-muted)] sm:w-24">
                          = <span className="text-lg font-bold text-[var(--ob-text)] tabular-nums">{value != null ? Math.round(value) : "—"}</span>
                        </p>
                      </div>
                    </fieldset>
                  );
                })}
                <div className="space-y-1">
                  <Label htmlFor="fifa-notes">{t("ui.notes")}</Label>
                  <Textarea id="fifa-notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
                </div>
                {!complete && <p className="text-sm text-[var(--ob-text-muted)]">{t("bo.fifa.incomplete")}</p>}
                <Button className="w-full" disabled={!complete || save.isPending} loading={save.isPending} onClick={() => save.mutate()}>{t("bo.fifa.save")}</Button>
              </CardContent>
            </Card>
          )}
        </div>

        {player && effectivePosition && (
          <div className="lg:sticky lg:top-4 lg:self-start">
            <FifaCard
              data={{
                fullName: player.fullName,
                photo: player.photo,
                category: player.category,
                position: effectivePosition,
                overall: complete ? result.overall : 0,
                scores: attributesFor(effectivePosition).map((code) => ({
                  code,
                  value: complete ? result.scores.find((s) => s.code === code)!.value : (() => {
                    const [a, b] = numeric[code] ?? [NaN, NaN];
                    return isTestScore(a) && isTestScore(b) ? (a + b) / 2 : 0;
                  })(),
                })),
              }}
            />
            <p className="mt-2 max-w-[250px] text-xs text-[var(--ob-text-muted)]">{t("bo.fifa.preview_hint")}</p>
          </div>
        )}
      </div>
    </div>
  );
}
