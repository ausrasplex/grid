"use client";

// The Make box, as Docket's Brand box: type a make, and matching ones are
// offered underneath as chips while the box has focus. Your own makes
// (from your tools and parts) come first, then common tool brands. A new
// one is fine: it's offered next time.
import { useEffect, useId, useState } from "react";
import { Input, Label, api } from "@grid/ui";

/** The makes, fetched once per page and shared by every Make box on it. */
let makesOnce: Promise<string[]> | null = null;
const loadMakes = () => (makesOnce ??= api<string[]>("/workerassets/makes").catch(() => ((makesOnce = null), [])));

export function MakeField({ value, onChange, label = "Make", placeholder = "e.g. Makita" }: { value: string; onChange: (value: string) => void; label?: string; placeholder?: string }) {
  const id = useId();
  const [makes, setMakes] = useState<string[]>([]);
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    void loadMakes().then(setMakes);
  }, []);
  const typed = value.trim().toLowerCase();
  const matches = makes.filter((make) => make.toLowerCase().includes(typed) && make.toLowerCase() !== typed).slice(0, 6);
  const known = makes.some((make) => make.toLowerCase() === typed);
  return (
    <div className="flex flex-col gap-2 lg:max-w-2xl">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        value={value}
        placeholder={placeholder}
        autoComplete="off"
        onChange={(event) => onChange(event.target.value)}
        onFocus={() => setFocused(true)}
        // A tap on a chip lands before the box loses focus.
        onBlur={() => setTimeout(() => setFocused(false), 150)}
      />
      {focused && matches.length > 0 && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Suggested makes">
          {matches.map((make) => (
            <button
              key={make}
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onChange(make)}
              className="min-h-touch rounded-full bg-muted px-3.5 text-sm font-semibold transition-colors hover:bg-primary hover:text-primary-foreground"
            >
              {make}
            </button>
          ))}
        </div>
      )}
      {typed && !known && matches.length === 0 && <p className="text-sm text-muted-foreground">&ldquo;{value.trim()}&rdquo; is a new make. It&apos;ll be offered next time.</p>}
    </div>
  );
}
