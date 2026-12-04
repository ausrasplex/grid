"use client";

// Keeps sending photos saved on this phone, whichever page you're on
// (panel "shell.background", Dec 2026). Before this, only the Photos pages
// sent them, so after Save photo took you back to the job page they sat on
// the phone and looked stuck. Draws nothing: the Photos pages show progress.
import { useOutbox } from "./useOutbox";

export function OutboxRunner() {
  useOutbox();
  return null;
}
