import { test } from "node:test";
import assert from "node:assert/strict";
import { fromHeader, serverSenderHeaders } from "../src/mail.ts";

const server = { fromName: "Grid", fromAddress: "grid@server.example" };

test("email from Grid itself uses the server's own From", () => {
  assert.deepEqual(serverSenderHeaders(server, null), { from: '"Grid" <grid@server.example>', replyTo: undefined });
  assert.deepEqual(serverSenderHeaders(server, null, "someone@example.com"), { from: '"Grid" <grid@server.example>', replyTo: "someone@example.com" });
});

test("a business sending through the server's email is 'via Grid', replies to the business", () => {
  const business = { name: "Sparky Co", email: "office@sparkyco.com.au" };
  assert.deepEqual(serverSenderHeaders(server, business), { from: '"Sparky Co via Grid" <grid@server.example>', replyTo: "office@sparkyco.com.au" });
});

test("the email's own Reply-To (the person who sent the quote) wins over the business's", () => {
  const business = { name: "Sparky Co", email: "office@sparkyco.com.au" };
  assert.equal(serverSenderHeaders(server, business, "dave@sparkyco.com.au").replyTo, "dave@sparkyco.com.au");
});

test("no business email and no Reply-To leaves replies alone", () => {
  assert.equal(serverSenderHeaders(server, { name: "Sparky Co", email: null }).replyTo, undefined);
});

test("the server's own name is used in 'via', or Grid when it has none", () => {
  const named = { fromName: "Rasplex Jobs", fromAddress: "jobs@rasplex.example" };
  assert.equal(serverSenderHeaders(named, { name: "Sparky Co", email: null }).from, '"Sparky Co via Rasplex Jobs" <jobs@rasplex.example>');
  const unnamed = { fromName: "", fromAddress: "jobs@rasplex.example" };
  assert.equal(serverSenderHeaders(unnamed, { name: "Sparky Co", email: null }).from, '"Sparky Co via Grid" <jobs@rasplex.example>');
});

test("quotes and line breaks in a name can't break the header", () => {
  assert.equal(fromHeader('Dave "The Sparky"\r\nBcc: x@y.z', "a@b.c"), '"Dave The SparkyBcc: x@y.z" <a@b.c>');
  assert.equal(fromHeader("", "a@b.c"), "a@b.c");
});
