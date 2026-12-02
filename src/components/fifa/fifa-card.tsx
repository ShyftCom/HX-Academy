"use client";

import { useTranslation } from "react-i18next";
import { cn, getInitials } from "@/lib/utils";
import { cardValue, POSITION_ABBR, type FifaPosition, type FifaScore } from "@/lib/fifa";

export interface FifaCardData {
  fullName: string;
  photo?: string | null;
  category?: string | null;
  position: FifaPosition;
  overall: number;
  scores: Pick<FifaScore, "code" | "value">[];
}

/**
 * A player's card, in the style of a FIFA card but in the academy's own
 * colours (the back office's brand primary): overall score and position on the
 * left, photo, name and category, then the six characteristics.
 *
 * Its own palette in both themes — it reads as an object, like a printed card.
 */
export function FifaCard({ data, size = "md", className }: { data: FifaCardData; size?: "sm" | "md"; className?: string }) {
  const { t } = useTranslation("common");
  const small = size === "sm";
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-[18px] text-white shadow-lg ring-1 ring-black/10",
        small ? "w-[180px] p-3" : "w-[250px] p-4",
        className,
      )}
      style={{ background: "linear-gradient(160deg, var(--ob-primary, #1d4ed8) 0%, #0b1220 92%)" }}
      aria-label={t("bo.fifa.card_label", { name: data.fullName, overall: cardValue(data.overall) })}
    >
      <div className="pointer-events-none absolute -end-10 -top-10 h-32 w-32 rounded-full bg-white/10" aria-hidden="true" />
      <div className="flex items-start justify-between">
        <div className="leading-none">
          <p className={cn("font-black tabular-nums", small ? "text-3xl" : "text-5xl")}>{cardValue(data.overall)}</p>
          <p className={cn("mt-1 font-bold tracking-wider text-white/85", small ? "text-xs" : "text-sm")}>{POSITION_ABBR[data.position]}</p>
          {data.category && <p className={cn("mt-1 font-semibold text-white/70", small ? "text-[10px]" : "text-xs")}>{data.category}</p>}
        </div>
        <div className={cn("overflow-hidden rounded-full bg-white/15 ring-2 ring-white/30", small ? "h-14 w-14" : "h-20 w-20")}>
          {data.photo ? (
            // eslint-disable-next-line @next/next/no-img-element -- uploaded photos come from arbitrary blob URLs
            <img src={data.photo} alt="" className="h-full w-full object-cover" />
          ) : (
            <span className={cn("flex h-full w-full items-center justify-center font-bold", small ? "text-lg" : "text-2xl")}>{getInitials(data.fullName)}</span>
          )}
        </div>
      </div>
      <p className={cn("mt-3 truncate border-b border-white/25 pb-2 text-center font-bold uppercase tracking-wide", small ? "text-sm" : "text-base")}>
        {data.fullName}
      </p>
      <dl className={cn("mt-2 grid grid-cols-2 gap-x-4", small ? "gap-y-0.5 text-xs" : "gap-y-1 text-sm")}>
        {data.scores.map((s) => (
          <div key={s.code} className="flex items-baseline justify-between gap-2">
            <dd className="font-black tabular-nums">{cardValue(s.value)}</dd>
            <dt className="font-semibold text-white/80" title={t(`bo.fifa.attributes.${s.code}`)}>{s.code}</dt>
          </div>
        ))}
      </dl>
    </div>
  );
}
