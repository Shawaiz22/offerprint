import type { ComponentProps } from "react";

export type FormErrorInfo = { message: string; field?: string };

const INPUT_CLASS =
  "mt-1.5 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 text-[14px] text-ink";

function inputClass(type: string | undefined, mono: boolean | undefined): string {
  if (mono) {
    return `${INPUT_CLASS} font-mono text-[16px]`;
  }
  return type === "number" || type === "date" ? `${INPUT_CLASS} tabular-nums` : INPUT_CLASS;
}

type TextFieldProps = Omit<ComponentProps<"input">, "id" | "name" | "className"> & {
  id: string;
  name: string;
  label: string;
  error?: FormErrorInfo | null;
  errorId?: string;
  mono?: boolean;
  wrapperClassName?: string;
};

/** Labelled input that points at the form error and flags itself invalid when the error names it. */
export function TextField({ id, name, label, error, errorId, mono, wrapperClassName, ...rest }: TextFieldProps) {
  const invalid = Boolean(error && errorId && error.field === name);
  return (
    <div className={wrapperClassName}>
      <label htmlFor={id} className="block text-[14px] font-medium text-ink">
        {label}
      </label>
      <input
        {...rest}
        id={id}
        name={name}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? errorId : undefined}
        className={inputClass(rest.type, mono)}
      />
    </div>
  );
}

/** Form-level error box announced to screen readers; fields reference it by id. */
export function FormError({ id, error }: { id: string; error?: FormErrorInfo | null }) {
  if (!error) {
    return null;
  }
  return (
    <div id={id} role="alert" className="rounded-[4px] border border-rejected bg-sheet p-3 text-[14px] text-rejected">
      {error.message}
    </div>
  );
}
