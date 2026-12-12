"use client";

// Settings › Emails › Signatures (docs/templates-block.md "Signatures"):
// the business's signature designs and who uses each (Everyone, a role, a
// member; departments later), as their Default or one they're Allowed to
// pick, plus each member's job title and mobile for their signature.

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
  Input,
  List,
  NativeSelect,
  PageHeader,
  RowChip,
  Section,
  Sheet,
  SheetContent,
  Switch,
  TapRow,
  api,
  useAction,
} from "@grid/ui";
import { NewTemplate, editorHref, type StarterJson } from "./TemplatesList";

type Target = "everyone" | "role" | "department" | "member";
type Use = "default" | "allowed";

export interface SignaturesJson {
  designs: { id: string; name: string; description: string | null; unsaved: boolean; assignments: { id: string; target: Target; targetId: string; use: Use }[] }[];
  roles: { id: string; name: string }[];
  members: {
    userId: string;
    name: string;
    email: string;
    role: string;
    roleId: string;
    jobTitle: string;
    mobile: string;
    profilePhone: string;
    hasDrawn: boolean;
    uses: string | null;
    allowed: string[];
  }[];
  settings: { membersEditDetails: boolean };
}

const DOC_TYPE = "templates.signature";

/** "Everyone · Default", "Foreman · Allowed". */
function whoLabel(data: SignaturesJson, assignment: SignaturesJson["designs"][number]["assignments"][number]): string {
  const who =
    assignment.target === "everyone"
      ? "Everyone"
      : assignment.target === "role"
        ? (data.roles.find((role) => role.id === assignment.targetId)?.name ?? "A role")
        : assignment.target === "member"
          ? (data.members.find((member) => member.userId === assignment.targetId)?.name ?? "Someone who left")
          : "A department";
  return `${who} · ${assignment.use === "default" ? "Default" : "Allowed"}`;
}

const USE_CHOICES = [
  { value: "", label: "Not for them" },
  { value: "default", label: "Default" },
  { value: "allowed", label: "Allowed" },
];

/** Who uses one design: Everyone, each role and each member, as Default, Allowed or not at all. */
function WhoUsesIt({ data, design, onSaved, onClose }: { data: SignaturesJson; design: SignaturesJson["designs"][number]; onSaved: (data: SignaturesJson) => void; onClose: () => void }) {
  const key = (target: Target, targetId: string) => `${target}:${targetId}`;
  const [uses, setUses] = useState<Record<string, Use | "">>(() => Object.fromEntries(design.assignments.map((assignment) => [key(assignment.target, assignment.targetId), assignment.use])));
  const save = useAction();
  const row = (target: Target, targetId: string, label: string, detail?: string) => (
    <li key={key(target, targetId)} className="flex items-center gap-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="font-medium">{label}</p>
        {detail && <p className="text-xs text-muted-foreground">{detail}</p>}
      </div>
      <div className="w-36 shrink-0">
        <NativeSelect aria-label={`${label}: ${design.name}`} value={uses[key(target, targetId)] ?? ""} onChange={(event) => setUses((current) => ({ ...current, [key(target, targetId)]: event.target.value as Use | "" }))} options={USE_CHOICES} />
      </div>
    </li>
  );
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        title={`Who uses ${design.name}`}
        description="Default: used unless they pick another. Allowed: they can pick it instead (Profile › My signature, or when sending). When more than one Default fits someone, a member's own beats their role's, which beats Everyone's. Picking Default here moves the same people's old Default to Allowed."
        footer={
          <Button
            type="button"
            disabled={save.busy}
            onClick={() =>
              save.run(async () => {
                const assignments = Object.entries(uses)
                  .filter(([, use]) => use)
                  .map(([joined, use]) => {
                    const [target, ...rest] = joined.split(":");
                    return { target: target as Target, targetId: rest.join(":"), use: use as Use };
                  });
                onSaved(await api<SignaturesJson>(`/templates/signatures/designs/${design.id}/assignments`, { method: "PUT", body: { assignments } }));
                onClose();
              })
            }
          >
            {save.busy ? "Saving…" : "Save"}
          </Button>
        }
      >
        <div className="flex flex-col gap-4 px-2">
          <Alert variant="error">{save.error}</Alert>
          <section>
            <h3 className="text-sm font-semibold">Everyone</h3>
            <ul className="divide-y">{row("everyone", "", "Everyone in the business")}</ul>
          </section>
          <section>
            <h3 className="text-sm font-semibold">Roles</h3>
            <ul className="divide-y">{data.roles.map((role) => row("role", role.id, role.name))}</ul>
          </section>
          <section>
            <h3 className="text-sm font-semibold">Departments</h3>
            <p className="text-sm text-muted-foreground">Departments are coming in a later update. Designs can be given to a department then.</p>
          </section>
          <section>
            <h3 className="text-sm font-semibold">People</h3>
            <ul className="divide-y">{data.members.map((member) => row("member", member.userId, member.name, member.role))}</ul>
          </section>
        </div>
      </SheetContent>
    </Sheet>
  );
}

/** A member's job title and mobile, saved when you leave the box. */
function DetailsRow({ member, designName, canManage, onSaved }: { member: SignaturesJson["members"][number]; designName: string | null; canManage: boolean; onSaved: () => void }) {
  const [jobTitle, setJobTitle] = useState(member.jobTitle);
  const [mobile, setMobile] = useState(member.mobile);
  const save = useAction();
  const keep = (body: { jobTitle?: string | null; mobile?: string | null }) => save.run(async () => (await api(`/templates/signatures/people/${member.userId}`, { method: "PUT", body }), onSaved()));
  return (
    <li className="flex flex-col gap-2 px-3 py-3 sm:px-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-medium">{member.name}</p>
        <span className="text-sm text-muted-foreground">{member.role}</span>
        <span className="ml-auto flex flex-wrap gap-1.5">
          <RowChip>{designName ? `Uses ${designName}` : "No signature"}</RowChip>
          {member.hasDrawn && <RowChip>Drawn signature</RowChip>}
        </span>
      </div>
      {canManage ? (
        <div className="grid gap-2 sm:grid-cols-2">
          <Input aria-label={`${member.name}'s job title`} placeholder="Job title, e.g. Electrician" value={jobTitle} onChange={(event) => setJobTitle(event.target.value)} onBlur={() => jobTitle !== member.jobTitle && keep({ jobTitle })} />
          <Input aria-label={`${member.name}'s mobile`} inputMode="tel" placeholder={member.profilePhone ? `Mobile (Profile: ${member.profilePhone})` : "Mobile"} value={mobile} onChange={(event) => setMobile(event.target.value)} onBlur={() => mobile !== member.mobile && keep({ mobile })} />
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{[member.jobTitle, member.mobile || member.profilePhone].filter(Boolean).join(" · ") || "No details yet"}</p>
      )}
      <Alert variant="error">{save.error}</Alert>
    </li>
  );
}

export function SignaturesSettings({ initial, starters, canManage }: { initial: SignaturesJson; starters: StarterJson[]; canManage: boolean }) {
  const [data, setData] = useState(initial);
  const [making, setMaking] = useState(false);
  const [assigning, setAssigning] = useState<string | null>(null);
  const action = useAction();
  const reload = async () => setData(await api<SignaturesJson>("/templates/signatures"));
  const designName = (id: string | null) => data.designs.find((design) => design.id === id)?.name ?? null;
  const isEveryonesDefault = (design: SignaturesJson["designs"][number]) => design.assignments.some((assignment) => assignment.target === "everyone" && assignment.use === "default");
  const group = { id: DOC_TYPE, name: "Signature", templates: data.designs.map((design) => ({ id: design.id, name: design.name, description: design.description, isDefault: false, version: 0, savedAt: "", unsaved: design.unsaved })) };
  const assigningDesign = data.designs.find((design) => design.id === assigning);

  return (
    <>
      <PageHeader
        title="Signatures"
        subtitle="Signature designs for emails and PDFs. Type {signature} (or add the Signature element) to a template or a message, and the signature of the person it's from goes there. One design fills in each person's own name, job title and mobile."
      />
      <Alert variant="error">{action.error}</Alert>
      <div className="flex flex-col gap-6">
        <Section
          title="Designs"
          description="Give each design to Everyone, a role or a person, as their Default or one they're Allowed to pick."
          actions={
            canManage ? (
              <Button type="button" size="sm" onClick={() => setMaking(true)}>
                <Plus /> New
              </Button>
            ) : undefined
          }
          flush
        >
          <List>
            {data.designs.map((design) => (
              <TapRow
                key={design.id}
                title={design.name}
                badges={isEveryonesDefault(design) ? <Badge>Everyone&apos;s Default</Badge> : undefined}
                meta={design.description ?? undefined}
                chips={
                  <>
                    {design.assignments.length ? design.assignments.filter((assignment) => !(assignment.target === "everyone" && assignment.use === "default")).map((assignment) => <RowChip key={assignment.id}>{whoLabel(data, assignment)}</RowChip>) : <RowChip className="text-muted-foreground">Nobody uses it yet</RowChip>}
                    {design.unsaved && <RowChip className="text-warning">Unsaved changes</RowChip>}
                  </>
                }
                onClick={() => (window.location.href = editorHref("signature", design.id))}
                menu={
                  canManage ? (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button type="button" variant="ghost" size="icon" aria-label={`More for ${design.name}`}>
                          <MoreHorizontal />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent>
                        <DropdownMenuItem onSelect={() => (window.location.href = editorHref("signature", design.id))}>Open</DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => setAssigning(design.id)}>Who uses it</DropdownMenuItem>
                        <DropdownMenuItem
                          onSelect={() =>
                            action.run(async () => {
                              const result = await api<{ id: string }>("/templates/documents", { method: "POST", body: { docType: DOC_TYPE, name: `${design.name} (copy)`, copyOf: design.id } });
                              window.location.href = editorHref("signature", result.id);
                            })
                          }
                        >
                          Duplicate
                        </DropdownMenuItem>
                        {!isEveryonesDefault(design) && (
                          <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              variant="destructive"
                              onSelect={() =>
                                action.run(async () => {
                                  if (!window.confirm(`Delete ${design.name}? Anyone using it goes back to their Default. Emails and documents already sent keep it.`)) return;
                                  await api(`/templates/documents/${design.id}`, { method: "DELETE" });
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
          {canManage && (
            <div className="px-3 pb-3 sm:px-4">
              <p className="text-sm text-muted-foreground">Tap ⋯ › Who uses it to give a design to people.</p>
            </div>
          )}
        </Section>

        <Section title="Team details" description="What fills in each person's signature. An empty mobile uses the phone on their Profile. Drawn signatures belong to each person: they draw their own in Profile › My signature." flush>
          <ul className="divide-y">
            {data.members.map((member) => (
              <DetailsRow key={member.userId} member={member} designName={designName(member.uses)} canManage={canManage} onSaved={() => void reload()} />
            ))}
          </ul>
        </Section>

        {canManage && (
          <Section title="Members' own details">
            <label className="flex min-h-touch items-center justify-between gap-3 text-sm font-medium">
              Members can change their own job title and mobile
              <Switch
                checked={data.settings.membersEditDetails}
                disabled={action.busy}
                aria-label="Members can change their own job title and mobile"
                onCheckedChange={(checked) =>
                  void action.run(async () => {
                    await api("/templates/signatures/settings", { method: "PUT", body: { membersEditDetails: checked } });
                    await reload();
                  })
                }
              />
            </label>
            <p className="text-sm text-muted-foreground">Off: only you set them here. On: each person can change theirs in Profile › My signature.</p>
          </Section>
        )}
      </div>
      {making && <NewTemplate group={group} starters={starters} kind="signature" open onOpenChange={(open) => !open && setMaking(false)} />}
      {assigningDesign && <WhoUsesIt data={data} design={assigningDesign} onSaved={setData} onClose={() => setAssigning(null)} />}
    </>
  );
}
