"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Plus, Settings2, Trophy } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { SearchInput } from "@/components/shared/search-input";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { usePermissions } from "@/hooks/use-permissions";
import { PERMISSIONS } from "@/lib/permission-names";
import { readJsonOrThrow } from "@/lib/api-error";
import { cardValue, POSITION_ABBR, type FifaPosition } from "@/lib/fifa";
import { getInitials } from "@/lib/utils";

interface FifaPlayerRow {
  id: string;
  fullName: string;
  photo: string | null;
  category: string | null;
  station: { id: string; name: string } | null;
  latest: { overall: number; position: FifaPosition; evaluatedAt: string } | null;
  evaluations: number;
}

/** Académie → Évolution des cartes FIFA: the players this coach evaluates, with their latest card. */
export default function FifaPlayersPage() {
  const { t } = useTranslation("common");
  const { can } = usePermissions();
  const [q, setQ] = useState("");
  const { data: players = [], isLoading } = useQuery<FifaPlayerRow[]>({
    queryKey: ["fifa-players", q],
    queryFn: () => fetch(`/api/fifa/players?${new URLSearchParams(q ? { q } : {})}`).then(readJsonOrThrow<FifaPlayerRow[]>),
  });

  return (
    <div className="space-y-5">
      <PageHeader title={t("bo.fifa.title")} description={t("bo.fifa.subtitle")}>
        {can(PERMISSIONS.FIFA_MANAGE) && (
          <Button variant="outline" asChild><Link href="/dashboard/fifa/tests"><Settings2 className="me-2 h-4 w-4" />{t("bo.fifa.tests")}</Link></Button>
        )}
        {can(PERMISSIONS.FIFA_EVALUATE) && (
          <Button asChild><Link href="/dashboard/fifa/new"><Plus className="me-2 h-4 w-4" />{t("bo.fifa.new")}</Link></Button>
        )}
      </PageHeader>

      <SearchInput value={q} onChange={setQ} placeholder={t("bo.fifa.search_ph")} className="w-full max-w-xs" />

      {isLoading ? (
        <div className="flex justify-center py-16"><div className="h-8 w-8 animate-spin rounded-full border-2 border-[var(--ob-primary)] border-t-transparent" /></div>
      ) : players.length === 0 ? (
        <EmptyState icon={Trophy} title={t("bo.fifa.no_players")} description={t("bo.fifa.no_players_body")} />
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {players.map((p) => (
            <Link key={p.id} href={`/dashboard/fifa/${p.id}`} className="block rounded-[var(--ob-radius-card,12px)] focus-visible:outline-2 focus-visible:outline-[var(--ob-primary)]">
              <Card className="transition-colors hover:bg-[var(--ob-surface-high)]">
                <CardContent className="flex items-center gap-3 p-4">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--ob-surface-high)] text-sm font-semibold">
                    {p.photo ? (
                      // eslint-disable-next-line @next/next/no-img-element -- uploaded photos come from arbitrary blob URLs
                      <img src={p.photo} alt="" className="h-full w-full object-cover" />
                    ) : getInitials(p.fullName)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{p.fullName}</p>
                    <p className="truncate text-xs text-[var(--ob-text-muted)]">
                      {[p.category ?? t("bo.fifa.no_category"), p.station?.name].filter(Boolean).join(" · ")}
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--ob-text-muted)]">
                      {p.latest ? t("bo.fifa.evaluations_count", { count: p.evaluations }) : t("bo.fifa.never_evaluated")}
                    </p>
                  </div>
                  {p.latest && (
                    <div className="text-end leading-none">
                      <p className="text-2xl font-black tabular-nums">{cardValue(p.latest.overall)}</p>
                      <p className="mt-1 text-xs font-semibold text-[var(--ob-text-muted)]">{POSITION_ABBR[p.latest.position]}</p>
                    </div>
                  )}
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
