import * as React from "react";
import { Input as InputPrimitive } from "@base-ui/react/input";
import { fieldClass } from "@/components/ui/field";

/** Champ texte, au style commun des champs (voir `field.ts`). */
function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={fieldClass(
        "md",
        `py-1 file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground${className ? ` ${className}` : ""}`,
      )}
      {...props}
    />
  );
}

export { Input };
