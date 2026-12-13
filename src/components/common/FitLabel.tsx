import { useLayoutEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";

/**
 * Libellé qui s'adapte à la place disponible : le nom complet s'il tient,
 * sinon un nom plus court (« Paramètres du projet » → « Paramètres »,
 * « Peuples, cultures et religions » → « Peuples »). Le dernier nom proposé
 * est coupé avec « … » s'il ne tient toujours pas.
 *
 * `labels` : du plus long au plus court ; les noms vides ou en double sont ignorés.
 */
export function FitLabel({ labels, className }: { labels: readonly (string | null | undefined)[]; className?: string }) {
  const candidates = labels.filter((label, index): label is string => !!label && labels.indexOf(label) === index);
  const key = candidates.join("\u0000");
  const box = useRef<HTMLSpanElement>(null);
  const measures = useRef<HTMLSpanElement>(null);
  const [chosen, setChosen] = useState(0);

  useLayoutEffect(() => {
    const element = box.current;
    const hidden = measures.current;
    if (!element || !hidden || candidates.length < 2) {
      setChosen(0);
      return;
    }
    const fit = () => {
      const available = element.clientWidth;
      const widths = Array.from(hidden.children, (child) => (child as HTMLElement).getBoundingClientRect().width);
      // Une marge d'un demi-pixel évite de basculer pour un arrondi.
      const index = widths.findIndex((width) => width <= available + 0.5);
      setChosen(index === -1 ? widths.length - 1 : index);
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    return () => observer.disconnect();
    // `key` résume `candidates` (nouveau tableau à chaque rendu).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const shown = candidates[Math.min(chosen, candidates.length - 1)] ?? "";

  return (
    <span ref={box} className={cn("relative min-w-0 truncate", className)} title={shown !== candidates[0] ? candidates[0] : undefined}>
      {shown}
      {/* Mesures : chaque nom sur une ligne, invisible, dans la même police. */}
      {candidates.length > 1 && (
        <span ref={measures} aria-hidden="true" className="pointer-events-none invisible absolute left-0 top-0 flex flex-col">
          {candidates.map((label) => (
            <span key={label} className="w-max whitespace-nowrap">
              {label}
            </span>
          ))}
        </span>
      )}
    </span>
  );
}
