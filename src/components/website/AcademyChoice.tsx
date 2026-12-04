"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

export interface PublicAcademy { slug: string; name: string }

/** The academies a visitor may choose between; empty until loaded. */
export function usePublicAcademies(): PublicAcademy[] {
  const [academies, setAcademies] = useState<PublicAcademy[]>([]);
  useEffect(() => {
    fetch("/api/public/academies")
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => Array.isArray(d) && setAcademies(d))
      .catch(() => {});
  }, []);
  return academies;
}

/**
 * "Football ou Futsal ?" on the public forms: which academy the request goes
 * to. Renders nothing while there is a single academy, so the forms look as
 * they always have until a second one exists. `value` "" means the first
 * (default) academy, which is also what the server assumes.
 */
export function AcademyChoice({
  academies,
  value,
  onChange,
  className,
  labelClassName,
}: {
  academies: PublicAcademy[];
  value: string;
  onChange: (slug: string) => void;
  className?: string;
  /** The form's own label style, so the legend matches its other fields on light and dark cards. */
  labelClassName?: string;
}) {
  const t = useTranslations("common");
  if (academies.length < 2) return null;
  const selected = value || academies[0].slug;
  return (
    <fieldset className={cn("space-y-2", className)}>
      <legend className={cn("text-sm font-medium", labelClassName)}>{t("academyChoice")} <span className="text-red-500">*</span></legend>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="radiogroup">
        {academies.map((a) => (
          <button
            key={a.slug}
            type="button"
            role="radio"
            aria-checked={selected === a.slug}
            onClick={() => onChange(a.slug)}
            // Solid fill for the chosen one, outline for the other — reads the
            // same on the light contact/squads cards and the dark apply card.
            className={cn(
              "rounded-lg border-2 px-4 py-3 text-start text-sm font-semibold transition-colors",
              selected === a.slug
                ? "border-fsa-heading-blue bg-fsa-heading-blue text-white"
                // Inherits the card's own text colour: the public site's cards
                // do not all follow dark mode, so no dark: variants here.
                : "border-current/30 bg-transparent text-current hover:border-fsa-heading-blue",
            )}
          >
            {a.name}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
