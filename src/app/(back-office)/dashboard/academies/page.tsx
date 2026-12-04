"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Pencil, Plus, Trophy } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { readJsonOrThrow, apiErrorMessage } from "@/lib/api-error";

interface AcademyRow { id: string; slug: string; name: string; isDefault: boolean; isActive: boolean; members: number; players: number; leads: number }

const selectCls = "w-full rounded-md border border-[var(--ob-line-strong)] bg-[var(--ob-surface)] px-3 py-2 text-sm";

/** "football-skills" from "Football Skills", for the identifier field. */
const slugify = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30);

/**
 * Système → Académies (Super Admin): the academy spaces on the platform. This
 * is where Futsal Skills Academy is launched — with Football's configuration
 * copied in, none of its data.
 */
export default function AcademiesPage() {
  const { t } = useTranslation("common");
  const qc = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [renaming, setRenaming] = useState<AcademyRow | null>(null);
  const { data: academies = [] } = useQuery<AcademyRow[]>({
    queryKey: ["academies-manage"],
    queryFn: () => fetch("/api/academies/manage").then(readJsonOrThrow<AcademyRow[]>),
  });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["academies-manage"] });
    qc.invalidateQueries({ queryKey: ["academies"] }); // the top-bar switcher
  };

  return (
    <div className="space-y-5">
      <PageHeader title={t("bo.academies.title")} description={t("bo.academies.subtitle")}>
        <Button onClick={() => setCreateOpen(true)}><Plus className="me-2 h-4 w-4" />{t("bo.academies.create")}</Button>
      </PageHeader>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {academies.map((a) => (
          <Card key={a.id}>
            <CardContent className="space-y-3 p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <Trophy className="h-6 w-6 text-[var(--ob-accent)]" aria-hidden="true" />
                  <div>
                    <p className="font-semibold">{a.name}</p>
                    <p className="ob-mono text-xs text-[var(--ob-text-muted)]">{a.slug}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {a.isDefault && <Badge variant="secondary">{t("bo.academies.default")}</Badge>}
                  <Button variant="ghost" size="icon" aria-label={t("bo.academies.rename")} onClick={() => setRenaming(a)}><Pencil className="h-4 w-4" /></Button>
                </div>
              </div>
              <p className="text-sm text-[var(--ob-text-muted)]">
                {t("bo.academies.counts", { members: a.members, players: a.players, leads: a.leads })}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>

      {createOpen && <CreateDialog academies={academies} onClose={() => setCreateOpen(false)} onDone={refresh} />}
      {renaming && <RenameDialog academy={renaming} onClose={() => setRenaming(null)} onDone={refresh} />}
    </div>
  );
}

function CreateDialog({ academies, onClose, onDone }: { academies: AcademyRow[]; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation("common");
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [copyFrom, setCopyFrom] = useState(academies.find((a) => a.isDefault)?.slug ?? "");
  const create = useMutation({
    mutationFn: () =>
      fetch("/api/academies/manage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, slug: slugTouched ? slug : slugify(name), copyFrom: copyFrom || null }),
      }).then(readJsonOrThrow<{ copied: { stages: number; chargeCategories: number; plans: number; fifaTests: number } | null }>),
    onSuccess: (r) => {
      toast.success(r.copied ? t("bo.academies.created_copied", r.copied) : t("bo.academies.created"));
      onDone();
      onClose();
    },
    onError: (e) => toast.error(apiErrorMessage(e, t, t("toast.save_failed"))),
  });
  const effectiveSlug = slugTouched ? slug : slugify(name);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{t("bo.academies.create")}</DialogTitle></DialogHeader>
        <DialogBody className="space-y-4">
          <div className="space-y-1">
            <Label htmlFor="ac-name">{t("bo.academies.name")}</Label>
            <Input id="ac-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Futsal Skills Academy" maxLength={80} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="ac-slug">{t("bo.academies.slug")}</Label>
            <Input id="ac-slug" value={effectiveSlug} onChange={(e) => { setSlugTouched(true); setSlug(e.target.value.toLowerCase()); }} placeholder="futsal" maxLength={30} />
            <p className="text-xs text-[var(--ob-text-muted)]">{t("bo.academies.slug_hint")}</p>
          </div>
          <div className="space-y-1">
            <Label htmlFor="ac-copy">{t("bo.academies.copy_from")}</Label>
            <select id="ac-copy" className={selectCls} value={copyFrom} onChange={(e) => setCopyFrom(e.target.value)}>
              <option value="">{t("bo.academies.copy_none")}</option>
              {academies.map((a) => <option key={a.slug} value={a.slug}>{a.name}</option>)}
            </select>
            <p className="text-xs text-[var(--ob-text-muted)]">{t("bo.academies.copy_hint")}</p>
          </div>
          <p className="rounded-md bg-[var(--ob-surface-high)] p-3 text-xs text-[var(--ob-text-muted)]">{t("bo.academies.after_create")}</p>
          <Button className="w-full" disabled={name.trim().length < 2 || !effectiveSlug} loading={create.isPending} onClick={() => create.mutate()}>
            {t("bo.academies.create")}
          </Button>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}

function RenameDialog({ academy, onClose, onDone }: { academy: AcademyRow; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation("common");
  const [name, setName] = useState(academy.name);
  const save = useMutation({
    mutationFn: () =>
      fetch(`/api/academies/manage/${academy.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) }).then(readJsonOrThrow),
    onSuccess: () => { toast.success(t("bo.academies.renamed")); onDone(); onClose(); },
    onError: (e) => toast.error(apiErrorMessage(e, t, t("toast.save_failed"))),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{t("bo.academies.rename")}</DialogTitle></DialogHeader>
        <DialogBody className="space-y-4">
          <Input aria-label={t("bo.academies.name")} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
          <Button className="w-full" disabled={name.trim().length < 2} loading={save.isPending} onClick={() => save.mutate()}>{t("bo.save_changes")}</Button>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
