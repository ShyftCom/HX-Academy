"use client";

import Link from "next/link";
import { use } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Plus, Trash2, Trophy } from "lucide-react";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from "recharts";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FifaCard } from "@/components/fifa/fifa-card";
import { usePermissions } from "@/hooks/use-permissions";
import { useBrandPrimary } from "@/hooks/use-brand-color";
import { PERMISSIONS } from "@/lib/permission-names";
import { readJsonOrThrow, apiErrorMessage } from "@/lib/api-error";
import { cardValue, POSITION_ABBR, type FifaPosition, type FifaScore } from "@/lib/fifa";

interface Evaluation {
  id: string;
  position: FifaPosition;
  category: string | null;
  scores: FifaScore[];
  overall: number;
  notes: string | null;
  evaluatedByName: string;
  evaluatedAt: string;
}
interface PlayerDetail {
  player: { id: string; fullName: string; photo: string | null; category: string | null; station: { name: string } | null };
  evaluations: Evaluation[];
}

// Fixed, distinguishable series colours for the six characteristics. No blue:
// the overall line uses the brand colour, which is blue by default.
const SERIES = ["#22c55e", "#ef4444", "#ec4899", "#f59e0b", "#a855f7", "#14b8a6"];

function Delta({ now, before }: { now: number; before?: number }) {
  if (before === undefined) return null;
  const d = cardValue(now) - cardValue(before);
  if (d === 0) return <span className="ms-1 text-xs text-[var(--ob-text-muted)]">=</span>;
  return <span className={`ms-1 text-xs font-semibold ${d > 0 ? "text-green-600" : "text-red-500"}`}>{d > 0 ? `+${d}` : d}</span>;
}

/** One player's latest card, the evolution of their scores, and every evaluation since the first. */
export default function FifaPlayerPage({ params }: { params: Promise<{ playerId: string }> }) {
  const { playerId } = use(params);
  const { t, i18n } = useTranslation("common");
  const { can } = usePermissions();
  const qc = useQueryClient();
  const brand = useBrandPrimary();
  const { data, isLoading } = useQuery<PlayerDetail>({
    queryKey: ["fifa-player", playerId],
    queryFn: () => fetch(`/api/fifa/players/${playerId}`).then(readJsonOrThrow<PlayerDetail>),
  });

  const remove = useMutation({
    mutationFn: (id: string) => fetch(`/api/fifa/evaluations/${id}`, { method: "DELETE" }).then(readJsonOrThrow),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["fifa-player", playerId] }); qc.invalidateQueries({ queryKey: ["fifa-players"] }); toast.success(t("bo.fifa.deleted")); },
    onError: (e) => toast.error(apiErrorMessage(e, t, t("toast.delete_failed"))),
  });

  if (isLoading) return <div className="flex justify-center py-16"><div className="h-8 w-8 animate-spin rounded-full border-2 border-[var(--ob-primary)] border-t-transparent" /></div>;
  if (!data) return <EmptyState icon={Trophy} title={t("bo.fifa.not_found")} />;

  const { player, evaluations } = data;
  const latest = evaluations[0];
  const fmtDate = (d: string) => new Date(d).toLocaleDateString(i18n.language === "ar" ? "ar-DZ" : "fr-DZ");
  // Oldest first for the chart; one line for the overall, one per characteristic
  // of the latest evaluation's position.
  const chart = [...evaluations].reverse().map((e) => ({
    date: fmtDate(e.evaluatedAt),
    overall: cardValue(e.overall),
    ...Object.fromEntries(e.scores.map((s) => [s.code, cardValue(s.value)])),
  }));

  return (
    <div className="space-y-5">
      <PageHeader
        title={player.fullName}
        description={[player.category ?? t("bo.fifa.no_category"), player.station?.name].filter(Boolean).join(" · ")}
        breadcrumbs={[{ label: t("bo.fifa.title"), href: "/dashboard/fifa" }, { label: player.fullName }]}
      >
        {can(PERMISSIONS.FIFA_EVALUATE) && (
          <Button asChild><Link href={`/dashboard/fifa/new?playerId=${player.id}`}><Plus className="me-2 h-4 w-4" />{t("bo.fifa.new")}</Link></Button>
        )}
      </PageHeader>

      {!latest ? (
        <EmptyState icon={Trophy} title={t("bo.fifa.never_evaluated")} description={t("bo.fifa.never_evaluated_body")} />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[auto_1fr]">
            <div>
              <FifaCard data={{ fullName: player.fullName, photo: player.photo, category: latest.category, position: latest.position, overall: latest.overall, scores: latest.scores }} />
              <p className="mt-2 text-xs text-[var(--ob-text-muted)]">{t("bo.fifa.last_eval", { date: fmtDate(latest.evaluatedAt), name: latest.evaluatedByName })}</p>
            </div>
            <Card>
              <CardHeader><CardTitle>{t("bo.fifa.evolution")}</CardTitle></CardHeader>
              <CardContent>
                {chart.length < 2 ? (
                  <p className="py-16 text-center text-sm text-[var(--ob-text-muted)]">{t("bo.fifa.evolution_needs_two")}</p>
                ) : (
                  <ResponsiveContainer width="100%" height={280}>
                    <LineChart data={chart}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(128,128,128,0.2)" />
                      <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} width={32} />
                      <Tooltip />
                      <Legend />
                      <Line type="monotone" dataKey="overall" name={t("bo.fifa.overall")} stroke={brand} strokeWidth={3} dot />
                      {latest.scores.map((s, i) => (
                        <Line key={s.code} type="monotone" dataKey={s.code} name={s.code} stroke={SERIES[i]} strokeWidth={1.5} dot={false} />
                      ))}
                    </LineChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader><CardTitle>{t("bo.fifa.history")}</CardTitle></CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-[var(--ob-text-muted)]">
                    <th className="py-2 pe-4 text-start">{t("ui.date")}</th>
                    <th className="py-2 pe-4 text-start">{t("bo.fifa.position")}</th>
                    <th className="py-2 pe-4 text-start">{t("bo.fifa.overall")}</th>
                    <th className="py-2 pe-4 text-start">{t("bo.fifa.characteristics")}</th>
                    <th className="py-2 pe-4 text-start">{t("bo.fifa.evaluator")}</th>
                    {can(PERMISSIONS.FIFA_MANAGE) && <th className="py-2" />}
                  </tr>
                </thead>
                <tbody>
                  {evaluations.map((e, i) => {
                    // "Before" is the previous evaluation at the same position, so
                    // the deltas compare like with like.
                    const prev = evaluations.slice(i + 1).find((x) => x.position === e.position);
                    return (
                      <tr key={e.id} className="border-b align-top last:border-0">
                        <td className="py-3 pe-4 whitespace-nowrap">{fmtDate(e.evaluatedAt)}</td>
                        <td className="py-3 pe-4">{POSITION_ABBR[e.position]}{e.category ? ` · ${e.category}` : ""}</td>
                        <td className="py-3 pe-4 whitespace-nowrap font-bold">{cardValue(e.overall)}<Delta now={e.overall} before={prev?.overall} /></td>
                        <td className="py-3 pe-4">
                          <div className="flex flex-wrap gap-x-4 gap-y-1">
                            {e.scores.map((s) => (
                              <span key={s.code} className="whitespace-nowrap" title={`${t(`bo.fifa.attributes.${s.code}`)}: ${s.test1} / ${s.test2}`}>
                                <span className="text-[var(--ob-text-muted)]">{s.code}</span> {cardValue(s.value)}
                                <Delta now={s.value} before={prev?.scores.find((x) => x.code === s.code)?.value} />
                              </span>
                            ))}
                          </div>
                          {e.notes && <p className="mt-1 whitespace-pre-wrap text-xs text-[var(--ob-text-muted)]">{e.notes}</p>}
                        </td>
                        <td className="py-3 pe-4">{e.evaluatedByName}</td>
                        {can(PERMISSIONS.FIFA_MANAGE) && (
                          <td className="py-3 text-end">
                            <Button variant="ghost" size="icon" aria-label={t("ui.delete")} onClick={() => { if (confirm(t("bo.fifa.delete_confirm"))) remove.mutate(e.id); }}>
                              <Trash2 className="h-4 w-4 text-red-400" />
                            </Button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
