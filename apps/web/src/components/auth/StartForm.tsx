"use client";

// Starting your own business from the server admin's link. New to Grid:
// your name and a password. Already use Grid: sign in, then one tap. Either
// way you land on Set up your business.

import { useState } from "react";
import { Alert, Button, Field, api, useAction } from "@grid/ui";
import { authClient } from "@/lib/auth-client";

interface Props {
  token: string;
  invite: { email: string; name: string; invitedBy: string | null };
  /** Who's signed in on this device, if anyone. */
  signedIn: { email: string; isInvitee: boolean } | null;
  /** Grid already knows them (a password, or a business): they sign in first. */
  mustSignIn: boolean;
}

export function StartForm({ token, invite, signedIn, mustSignIn }: Props) {
  const [name, setName] = useState(invite.name);
  const [password, setPassword] = useState("");
  const action = useAction();
  const start = async (body: Record<string, string>) => {
    const result = await action.run(() => api<{ next: string }>("/session/start", { body: { token, ...body } }));
    if (result) window.location.href = result.next;
  };

  const heading = (
    <div className="flex flex-col gap-1">
      <h1 className="text-2xl font-bold">Start your business on Grid</h1>
      <p className="text-muted-foreground">
        {invite.invitedBy ? `${invite.invitedBy} set this up for you` : "You've been invited"}, using {invite.email}. Next you&apos;ll name your business and pick your trade.
      </p>
    </div>
  );

  if (signedIn && !signedIn.isInvitee) {
    return (
      <div className="flex flex-col gap-4">
        {heading}
        <Alert>
          You&apos;re signed in as {signedIn.email}. This link is for {invite.email}. Sign out, then open the link again.
        </Alert>
        <Button
          size="lg"
          variant="outline"
          onClick={async () => {
            await authClient.signOut();
            window.location.reload();
          }}
        >
          Sign out
        </Button>
      </div>
    );
  }

  if (signedIn) {
    return (
      <div className="flex flex-col gap-4">
        {heading}
        <Alert variant="error">{action.error}</Alert>
        <Button size="lg" disabled={action.busy} onClick={() => void start({})}>
          {action.busy ? "One moment…" : "Set up my business"}
        </Button>
      </div>
    );
  }

  if (mustSignIn) {
    return (
      <div className="flex flex-col gap-4">
        {heading}
        <p>You already have a Grid account. Sign in, and you&apos;ll come straight back here.</p>
        <Button asChild size="lg">
          <a href={`/sign-in?next=${encodeURIComponent(`/start/${token}`)}`}>Sign in</a>
        </Button>
      </div>
    );
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void start({ name, password });
      }}
    >
      {heading}
      <Field label="Your name" autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} required autoFocus />
      <Field label="Email" value={invite.email} disabled hint="You'll sign in with this." />
      <Field
        label="Choose a password"
        type="password"
        autoComplete="new-password"
        minLength={8}
        hint="At least 8 characters."
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        required
      />
      <Alert variant="error">{action.error}</Alert>
      <Button type="submit" size="lg" disabled={action.busy || !name.trim() || password.length < 8}>
        {action.busy ? "Making your account…" : "Make my account"}
      </Button>
    </form>
  );
}
