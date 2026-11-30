import { test } from "node:test";
import assert from "node:assert/strict";
import { appUrl, publicAddress, publicUrl } from "../src/links.ts";

function withAddresses(app: string | undefined, publicBase: string | undefined, check: () => void) {
  const before = { app: process.env.BETTER_AUTH_URL, publicBase: process.env.PUBLIC_LINK_BASE };
  const put = (name: string, value: string | undefined) => (value === undefined ? delete process.env[name] : (process.env[name] = value));
  put("BETTER_AUTH_URL", app);
  put("PUBLIC_LINK_BASE", publicBase);
  try {
    check();
  } finally {
    put("BETTER_AUTH_URL", before.app);
    put("PUBLIC_LINK_BASE", before.publicBase);
  }
}

test("public links use PUBLIC_LINK_BASE, app links use the app address", () => {
  withAddresses("https://grid.local:3000/", "https://jobs.example.com.au/", () => {
    assert.equal(publicUrl("/q/abc"), "https://jobs.example.com.au/q/abc");
    assert.equal(appUrl("/wallet"), "https://grid.local:3000/wallet");
  });
});

test("without PUBLIC_LINK_BASE, public links fall back to the app address", () => {
  withAddresses("https://grid.local:3000", "", () => {
    assert.equal(publicAddress(), "https://grid.local:3000");
    assert.equal(publicUrl("/verify/X"), "https://grid.local:3000/verify/X");
  });
});

test("with neither set, links stay relative instead of breaking", () => {
  withAddresses(undefined, undefined, () => {
    assert.equal(publicUrl("/go/ABCD-EFGH"), "/go/ABCD-EFGH");
  });
});
