"use client";

// My Assets › Tag settings: what someone else sees when they scan one of
// your tags ("This belongs to…"), so a tool left on site can find its way
// back. Your name, a phone number and a message are each your choice.
import { useState } from "react";
import { ChevronLeft } from "lucide-react";
import { Alert, Button, Field, FormActions, Section, Stack, api, useAction } from "@grid/ui";
import { TextArea, Tick } from "./shared";

export interface TagSettingsJson {
  showName: boolean;
  contactPhone: string | null;
  message: string | null;
  stickerLayout: string;
}

export function TagSettings({ initial, name }: { initial: TagSettingsJson; name: string }) {
  const [showName, setShowName] = useState(initial.showName);
  const [contactPhone, setContactPhone] = useState(initial.contactPhone ?? "");
  const [message, setMessage] = useState(initial.message ?? "");
  const [saved, setSaved] = useState(false);
  const action = useAction();

  return (
    <>
      <div className="mb-4 flex items-center gap-3 sm:mb-6">
        <a href="/my-assets" aria-label="Back to My Assets" className="flex size-touch shrink-0 items-center justify-center rounded-full bg-card hover:bg-muted">
          <ChevronLeft className="size-5" />
        </a>
        <h1 className="min-w-0 flex-1 truncate text-2xl font-bold tracking-tight sm:text-3xl">Tag settings</h1>
      </div>
      <Stack>
        <Section title="When someone else scans a tag" description="They see the tool's name and number, and what you pick here. Nothing else about you or your tools.">
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              setSaved(false);
              void action.run(async () => {
                await api("/workerassets/settings", { method: "PUT", body: { showName, contactPhone, message } });
                setSaved(true);
              });
            }}
          >
            <Tick checked={showName} onChange={setShowName}>
              Show my name ({name})
            </Tick>
            <Field label="Phone to ring (optional)" type="tel" inputMode="tel" placeholder="e.g. 0412 345 678" value={contactPhone} onChange={(event) => setContactPhone(event.target.value)} />
            <TextArea id="worker-tag-message" label="Message (optional)" rows={2} value={message} onChange={setMessage} placeholder="e.g. Found this? Please leave it at the site office." />
            <div className="rounded-xl bg-muted/40 p-4">
              <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">They see</p>
              <p className="mt-1 text-lg font-bold">This belongs to {showName ? name : "a Grid user"}</p>
              {contactPhone.trim() && <p>Ring {contactPhone.trim()}</p>}
              {message.trim() && <p className="whitespace-pre-line">{message.trim()}</p>}
            </div>
            <Alert variant="error">{action.error}</Alert>
            {saved && <Alert>Saved.</Alert>}
            <FormActions>
              <Button type="submit" size="lg" disabled={action.busy}>
                {action.busy ? "Saving…" : "Save"}
              </Button>
            </FormActions>
          </form>
        </Section>
      </Stack>
    </>
  );
}
