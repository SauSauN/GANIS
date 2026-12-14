import type { ComponentProps } from "react";
import { textareaClass } from "@/components/ui/field";

/** Zone de texte, au style commun des champs (voir `field.ts`). */
export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea data-slot="textarea" className={textareaClass(className)} {...props} />;
}
