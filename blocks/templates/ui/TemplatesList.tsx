"use client";

// Settings › Document templates: every template, grouped by the document
// it's for (Quote…). New from a starter, a copy or blank; set the default;
// duplicate; delete. Opening one goes to the editor.

import { useState } from "react";
import { MoreHorizontal, Plus } from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Field,
  List,
  PageHeader,
  RowChip,
  Section,
  Sheet,
  SheetContent,
  TapRow,
  api,
  cn,
  useAction,
} from "@grid/ui";

export interface TemplateGroupJson {
  id: string;
  name: string;
  templates: { id: string; name: string; description: string | null; isDefault: boolean; version: number; savedAt: string; unsaved: boolean }[];
}

export interface StarterJson {
  key: string;
  name: string;
  description: string;
}

const day = (date: string) => new Date(date).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });

function NewTemplate({ group, starters, open, onOpenChange }: { group: TemplateGroupJson; starters: StarterJson[]; open: boolean; onOpenChange: (open: boolean) => void }) {
  const [name, setName] = useState("");
  const [from, setFrom] = useState(starters[0] ? `starter:${starters[0].key}` : "blank");
  const create = useAction();
  const choices = [
    ...starters.map((starter) => ({ value: `starter:${starter.key}`, label: `Starter: ${starter.name}`, detail: starter.description })),
    ...group.templates.map((template) => ({ value: `copy:${template.id}`, label: `A copy of ${template.name}`, detail: template.unsaved ? "With its unsaved changes" : `Version ${template.version}` })),
    { value: "blank", label: "Blank", detail: "An empty page to build up yourself" },
  ];
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        title={`New ${group.name.toLowerCase()} template`}
        footer={
          <Button
            type="button"
            disabled={create.busy || !name.trim()}
            onClick={() =>
              create.run(async () => {
                const [kind, value] = from.split(":");
                const result = await api<{ id: string }>("/templates/documents", {
                  method: "POST",
                  body: { docType: group.id, name: name.trim(), starterKey: kind === "starter" ? value : null, copyOf: kind === "copy" ? value : null },
                });
                window.location.href = `/templates/documents/${result.id}`;
              })
            }
          >
            {create.busy ? "Making…" : "Make it"}
          </Button>
        }
      >
        <div className="flex flex-col gap-4 px-2">
          <Field label="Name" value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Strata quote" autoFocus />
          <fieldset className="flex flex-col gap-1">
            <legend className="mb-2 text-sm font-medium">Start from</legend>
            {choices.map((choice) => (
              <label key={choice.value} className={cn("flex min-h-touch cursor-pointer items-start gap-3 rounded-lg border p-3", from === choice.value && "border-primary bg-primary/10")}>
                <input type="radio" name="from" value={choice.value} checked={from === choice.value} onChange={() => setFrom(choice.value)} className="mt-1 size-4 accent-[var(--color-primary)]" />
                <span>
                  <span className="block font-medium">{choice.label}</span>
                  <span className="block text-sm text-muted-foreground">{choice.detail}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <Alert variant="error">{create.error}</Alert>
        </div>
      </SheetContent>
    </Sheet>
  );
}

export function TemplatesList({ initial, starters, canManage }: { initial: TemplateGroupJson[]; starters: Record<string, StarterJson[]>; canManage: boolean }) {
  const [groups, setGroups] = useState(initial);
  const [making, setMaking] = useState<string | null>(null);
  const action = useAction();
  const reload = async () => setGroups(await api<TemplateGroupJson[]>("/templates/documents"));

  return (
    <>
      <PageHeader title="Document templates" subtitle="How your PDFs look. The Default one is used unless you pick another (quotes can pick their own)." />
      <Alert variant="error">{action.error}</Alert>
      {!groups.length && <Alert>No document types with templates are switched on. Turn on Quotes in the Store to design quote templates.</Alert>}
      <div className="flex flex-col gap-6">
        {groups.map((group) => (
          <Section
            key={group.id}
            title={`${group.name} templates`}
            actions={
              canManage ? (
                <Button type="button" size="sm" onClick={() => setMaking(group.id)}>
                  <Plus /> New
                </Button>
              ) : undefined
            }
            flush
          >
            <List>
              {group.templates.map((template) => (
                <TapRow
                  key={template.id}
                  title={template.name}
                  badges={template.isDefault ? <Badge>Default</Badge> : undefined}
                  meta={template.description ?? undefined}
                  chips={
                    <>
                      <RowChip>
                        Version {template.version} · {day(template.savedAt)}
                      </RowChip>
                      {template.unsaved && <RowChip className="text-warning">Unsaved changes</RowChip>}
                    </>
                  }
                  onClick={() => (window.location.href = `/templates/documents/${template.id}`)}
                  menu={
                    canManage ? (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button type="button" variant="ghost" size="icon" aria-label={`More for ${template.name}`}>
                            <MoreHorizontal />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent>
                          <DropdownMenuItem onSelect={() => (window.location.href = `/templates/documents/${template.id}`)}>Open</DropdownMenuItem>
                          {!template.isDefault && (
                            <DropdownMenuItem onSelect={() => action.run(async () => (await api(`/templates/documents/${template.id}`, { method: "PATCH", body: { isDefault: true } }), await reload()))}>
                              Make it the default
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuItem
                            onSelect={() =>
                              action.run(async () => {
                                const result = await api<{ id: string }>("/templates/documents", { method: "POST", body: { docType: group.id, name: `${template.name} (copy)`, copyOf: template.id } });
                                window.location.href = `/templates/documents/${result.id}`;
                              })
                            }
                          >
                            Duplicate
                          </DropdownMenuItem>
                          {!template.isDefault && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                variant="destructive"
                                onSelect={() =>
                                  action.run(async () => {
                                    if (!window.confirm(`Delete ${template.name}? Quotes already sent with it keep their look.`)) return;
                                    await api(`/templates/documents/${template.id}`, { method: "DELETE" });
                                    await reload();
                                  })
                                }
                              >
                                Delete
                              </DropdownMenuItem>
                            </>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    ) : undefined
                  }
                />
              ))}
            </List>
            {making === group.id && <NewTemplate group={group} starters={starters[group.id] ?? []} open onOpenChange={(open) => !open && setMaking(null)} />}
          </Section>
        ))}
      </div>
    </>
  );
}
