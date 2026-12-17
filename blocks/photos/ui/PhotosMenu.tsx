"use client";

// The ⋯ on Photos & notes (Dec 2026, in place of a Report button): Report,
// Add note and Add photo, so the page heading has one button.
import { Camera, FileText, MoreHorizontal, StickyNote } from "lucide-react";
import { Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@grid/ui";

export function PhotosMenu({ reportHref, noteHref, photoHref }: { reportHref: string; noteHref: string; photoHref: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="icon" aria-label="More" title="More">
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem asChild>
          <a href={reportHref}>
            <FileText /> Report
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a href={noteHref}>
            <StickyNote /> Add note
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a href={photoHref}>
            <Camera /> Add photo
          </a>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
