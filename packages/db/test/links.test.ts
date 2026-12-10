import { test } from "node:test";
import assert from "node:assert/strict";
import { addressOrigin, appUrl, checkHostname, hostOf, publicAddress, publicUrl, serverHost, verifyRecordName } from "../src/links.ts";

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

test("hosts are the name and port, lower case", () => {
  assert.equal(hostOf("https://App.SparkyCo.com.au/jobs"), "app.sparkyco.com.au");
  assert.equal(hostOf("192.168.1.20:3000"), "192.168.1.20:3000");
  assert.equal(hostOf(""), "");
  assert.equal(hostOf(null), "");
  withAddresses("http://192.168.1.20:3000/", undefined, () => assert.equal(serverHost(), "192.168.1.20:3000"));
});

test("a business's address is https unless the server itself is plain http", () => {
  withAddresses("https://grid.example.com.au", undefined, () => assert.equal(addressOrigin("app.sparkyco.com.au"), "https://app.sparkyco.com.au"));
  withAddresses("http://192.168.1.20:3000", undefined, () => assert.equal(addressOrigin("app.one.localhost:3000"), "http://app.one.localhost:3000"));
});

test("typed web addresses are tidied, and wrong ones explained", () => {
  withAddresses("https://grid.example.com.au", "https://jobs.example.com.au", () => {
    assert.deepEqual(checkHostname("  https://App.SparkyCo.com.au/ "), { hostname: "app.sparkyco.com.au" });
    assert.deepEqual(checkHostname("app.sparkyco.com.au"), { hostname: "app.sparkyco.com.au" });
    const problem = (typed: string) => ("problem" in checkHostname(typed) ? (checkHostname(typed) as { problem: string }).problem : null);
    assert.match(problem("")!, /Type the web address/);
    assert.match(problem("app sparky.com")!, /spaces/);
    assert.match(problem("app.sparkyco.com.au/jobs")!, /Just the address/);
    assert.match(problem("10.0.0.5")!, /not an IP address/);
    assert.match(problem("localhost")!, /doesn't look like a web address/);
    assert.match(problem("app.-bad.com")!, /doesn't look like a web address/);
    assert.match(problem("grid.example.com.au")!, /server's own address/);
    assert.match(problem("jobs.example.com.au")!, /server's own address/);
  });
});

test("the TXT record name leaves any port off", () => {
  assert.equal(verifyRecordName("app.sparkyco.com.au"), "_grid-verify.app.sparkyco.com.au");
  assert.equal(verifyRecordName("app.one.localhost:3000"), "_grid-verify.app.one.localhost");
});
