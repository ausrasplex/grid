"use client";

// Labelled form fields. Labels sit above inputs (easier to read on narrow
// screens than side-by-side), hints and errors sit below.
import { useId, type InputHTMLAttributes } from "react";
import { Input } from "./components/input";
import { Label } from "./components/label";
import { NativeSelect, type NativeSelectProps } from "./components/native-select";
import { InfoTip } from "./components/info-tip";
import { isLongDescription } from "./lib/info-tip-length";

interface FieldExtras {
  label: string;
  hint?: string;
  error?: string | null;
}

function Help({ id, hint, error }: { id: string; hint?: string; error?: string | null }) {
  if (error) return <p id={id} className="text-sm font-medium text-destructive">{error}</p>;
  // A long hint is behind the ? by the label; kept here for screen readers only.
  if (hint) return <p id={id} className={isLongDescription(hint) ? "sr-only" : "text-sm text-muted-foreground"}>{hint}</p>;
  return null;
}

/** The label, with a ? beside it when the hint is long (decided Dec 2026). */
function FieldLabel({ htmlFor, label, hint }: { htmlFor: string; label: string; hint?: string }) {
  if (!isLongDescription(hint)) return <Label htmlFor={htmlFor}>{label}</Label>;
  return (
    <div className="flex items-center gap-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      <InfoTip label={`About ${label}`}>{hint}</InfoTip>
    </div>
  );
}

export function Field({ label, hint, error, id, ...props }: InputHTMLAttributes<HTMLInputElement> & FieldExtras) {
  const auto = useId();
  const inputId = id ?? auto;
  const helpId = `${inputId}-help`;
  return (
    <div className="flex flex-col gap-2 lg:max-w-2xl">
      <FieldLabel htmlFor={inputId} label={label} hint={hint} />
      <Input id={inputId} aria-invalid={!!error || undefined} aria-describedby={hint || error ? helpId : undefined} {...props} />
      <Help id={helpId} hint={hint} error={error} />
    </div>
  );
}

export function SelectField({
  label,
  hint,
  error,
  id,
  options,
  ...props
}: Omit<NativeSelectProps, "aria-describedby"> & FieldExtras) {
  const auto = useId();
  const selectId = id ?? auto;
  const helpId = `${selectId}-help`;
  return (
    <div className="flex flex-col gap-2 lg:max-w-2xl">
      <FieldLabel htmlFor={selectId} label={label} hint={hint} />
      <NativeSelect id={selectId} options={options} aria-describedby={hint || error ? helpId : undefined} aria-invalid={!!error || undefined} {...props} />
      <Help id={helpId} hint={hint} error={error} />
    </div>
  );
}
