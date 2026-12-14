import type { ComponentProps } from "react";
import { fieldClass, type FieldSize } from "@/components/ui/field";

/** Liste déroulante native, au style commun des champs (voir `field.ts`). */
export function Select({ fieldSize = "md", className, ...props }: ComponentProps<"select"> & { fieldSize?: FieldSize }) {
  return <select data-slot="select" className={fieldClass(fieldSize, className)} {...props} />;
}
