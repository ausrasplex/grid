"use client";

// Lent to on a tool's page (a simple version of Docket's Moves and Loans):
// who has it now and when it's due back, Lend and Given back, and the last
// few times it was lent.
import { useState } from "react";
import { HandCoins, Undo2 } from "lucide-react";
import { Alert, Button, Field, Section, Sheet, SheetContent, api, useAction } from "@grid/ui";
import { dayText } from "./format";
import { TextArea, todayHere, type AssetJson } from "./shared";

export interface LoanJson {
  id: string;
  person: string;
  lentOn: string;
  dueBack: string | null;
  returnedOn: string | null;
  notes: string | null;
}

export function LoanCard({ asset, loans }: { asset: AssetJson; loans: LoanJson[] }) {
  const [lending, setLending] = useState(false);
  const action = useAction();
  const past = loans.filter((loan) => loan.returnedOn);
  return (
    <Section title="Lent to" description="Lending it to a mate? Note who has it and when it's due back.">
      <div className="flex flex-col gap-3">
        {asset.loan ? (
          <div className={asset.loan.late ? "rounded-xl bg-destructive/15 p-3" : "rounded-xl bg-warning/15 p-3"}>
            <p className="font-semibold">{asset.loan.text}</p>
            <p className="text-sm text-muted-foreground">Since {dayText(asset.lentOn)}</p>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">It&apos;s with you.</p>
        )}
        <div className="flex flex-wrap gap-2">
          {asset.loan ? (
            <Button disabled={action.busy} onClick={() => void action.run(async () => (await api(`/workerassets/${asset.id}/given-back`, { body: { returnedOn: todayHere() } }), window.location.reload()))}>
              <Undo2 /> Given back
            </Button>
          ) : null}
          <Button variant={asset.loan ? "outline" : "default"} onClick={() => setLending(true)}>
            <HandCoins /> {asset.loan ? "Lent to someone else" : "Lend it"}
          </Button>
        </div>
        {past.length > 0 && (
          <div className="flex flex-col">
            <h3 className="pt-1 text-sm font-semibold text-muted-foreground">Before</h3>
            {past.slice(0, 5).map((loan) => (
              <p key={loan.id} className="border-t py-2 text-sm first:border-t-0">
                <span className="font-semibold">{loan.person}</span>, {dayText(loan.lentOn)} to {dayText(loan.returnedOn)}
                {loan.notes ? ` · ${loan.notes}` : ""}
              </p>
            ))}
          </div>
        )}
        <Alert variant="error">{action.error}</Alert>
      </div>
      {lending && <LendSheet assetId={asset.id} onClose={() => setLending(false)} />}
    </Section>
  );
}

function LendSheet({ assetId, onClose }: { assetId: string; onClose: () => void }) {
  const [person, setPerson] = useState("");
  const [lentOn, setLentOn] = useState(todayHere());
  const [dueBack, setDueBack] = useState("");
  const [notes, setNotes] = useState("");
  const action = useAction();
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        title="Lend it"
        footer={
          <>
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button
              disabled={action.busy || !person.trim()}
              onClick={() => void action.run(async () => (await api(`/workerassets/${assetId}/lend`, { body: { person, lentOn, dueBack: dueBack || null, notes } }), window.location.reload()))}
            >
              <HandCoins /> Lend
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4 px-2">
          <Field label="Who's got it?" placeholder="e.g. Dave" value={person} onChange={(event) => setPerson(event.target.value)} autoFocus />
          <div className="grid grid-cols-2 gap-3">
            <Field label="Lent on" type="date" value={lentOn} onChange={(event) => setLentOn(event.target.value)} />
            <Field label="Due back (optional)" type="date" value={dueBack} onChange={(event) => setDueBack(event.target.value)} />
          </div>
          <TextArea id="worker-loan-notes" label="Notes (optional)" rows={2} value={notes} onChange={setNotes} placeholder="e.g. With the spare battery" />
          <Alert variant="error">{action.error}</Alert>
        </div>
      </SheetContent>
    </Sheet>
  );
}
