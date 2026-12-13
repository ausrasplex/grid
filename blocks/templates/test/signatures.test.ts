import { test } from "node:test";
import assert from "node:assert/strict";
import {
  SIGNATURE_TOKEN,
  asksForSignature,
  designToUse,
  designsFor,
  insertSignature,
  insertSignatureText,
  markTypedSignature,
  personValues,
  pngFromDataUrl,
  pngSize,
  type AssignmentRow,
} from "../signature-rules.ts";

const jamie = { userId: "user-jamie", roleId: "role-employee", departmentIds: [] as string[] };

test("a person's Default: their own beats their role's, which beats everyone's", () => {
  const rows: AssignmentRow[] = [
    { templateId: "standard", target: "everyone", targetId: "", use: "default" },
    { templateId: "crew", target: "role", targetId: "role-employee", use: "default" },
    { templateId: "short", target: "everyone", targetId: "", use: "allowed" },
  ];
  assert.deepEqual(designsFor(rows, jamie), { allowed: ["crew", "standard", "short"], defaultId: "crew" });
  const ownRows = [...rows, { templateId: "jamie", target: "member", targetId: "user-jamie", use: "default" }];
  assert.equal(designsFor(ownRows, jamie).defaultId, "jamie");
  // Someone in another role just gets everyone's.
  assert.equal(designsFor(rows, { ...jamie, roleId: "role-foreman" }).defaultId, "standard");
});

test("deleted designs drop out, and nothing set up means no signature", () => {
  const rows: AssignmentRow[] = [{ templateId: "gone", target: "everyone", targetId: "", use: "default" }];
  assert.deepEqual(designsFor(rows, jamie, [], new Set(["other"])), { allowed: [], defaultId: null });
  assert.equal(designToUse(designsFor([], jamie), {}), null);
});

test("two departments with different Defaults: the business's order decides, else the first joined", () => {
  const rows: AssignmentRow[] = [
    { templateId: "office", target: "department", targetId: "dept-office", use: "default" },
    { templateId: "field", target: "department", targetId: "dept-field", use: "default" },
  ];
  const both = { ...jamie, departmentIds: ["dept-field", "dept-office"] };
  assert.equal(designsFor(rows, both).defaultId, "field");
  assert.equal(designsFor(rows, both, ["dept-office", "dept-field"]).defaultId, "office");
});

test("the design used: picked for this email, else chosen in Profile, else the Default; only ones they're allowed", () => {
  const designs = { allowed: ["standard", "short"], defaultId: "standard" };
  assert.equal(designToUse(designs, { picked: "short" }), "short");
  assert.equal(designToUse(designs, { chosen: "short" }), "short");
  assert.equal(designToUse(designs, { picked: "someone-elses", chosen: "taken-away" }), "standard");
});

test("the signature replaces its paragraph, splitting words around it", () => {
  const signature = '<div class="grid-signature"><table><tr><td>Jamie</td></tr></table></div>';
  assert.equal(insertSignature(`<p style="margin:0">${SIGNATURE_TOKEN}</p>`, signature), signature);
  assert.equal(insertSignature(`<p>Thanks,<br/>${SIGNATURE_TOKEN}<br/>PS see you Monday</p>`, signature), `<p>Thanks,</p>${signature}<p>PS see you Monday</p>`);
  assert.equal(insertSignature(`<div>${SIGNATURE_TOKEN}</div>`, signature), `<div>${signature}</div>`);
  // No signature: the stand-in just goes.
  assert.equal(insertSignature(`<p>Hi</p><div>${SIGNATURE_TOKEN}</div>`, null), "<p>Hi</p><div></div>");
  assert.equal(insertSignature("<p>Nothing here</p>", signature), "<p>Nothing here</p>");
});

test("{signature} typed in a message: the stand-in when there's a signature, else its fallback", () => {
  assert.deepEqual(markTypedSignature({ message: "Thanks!\n{signature}", total: "$10" }, true), { message: `Thanks!\n${SIGNATURE_TOKEN}`, total: "$10" });
  assert.deepEqual(markTypedSignature({ message: "Thanks!\n{signature|Jamie}" }, false), { message: "Thanks!\nJamie" });
  assert.ok(asksForSignature("See you {signature}"));
  assert.ok(asksForSignature("{signature|Jamie}"));
  assert.ok(!asksForSignature("no {signatures} here"));
});

test("plain emails get the signature's words", () => {
  assert.equal(insertSignatureText("Thanks,\n{signature}", "Jamie Spark\nElectrician"), "Thanks,\nJamie Spark\nElectrician");
  assert.equal(insertSignatureText("Thanks,\n{signature|Jamie}", null), "Thanks,\nJamie");
});

test("a person's placeholder values: empty ones stay empty, departments joined", () => {
  const values = personValues({ name: "Jamie Spark", email: "jamie@sparks.com.au", jobTitle: " ", role: "Owner", departments: ["Office", "Field"], mobile: "0412 345 678" });
  assert.equal(values.person_first_name, "Jamie");
  assert.equal(values.person_job_title, null);
  assert.equal(values.person_department, "Office · Field");
  assert.deepEqual(Object.values(personValues(null)).filter(Boolean), []);
});

test("a drawn signature must be a real PNG", () => {
  // A 2×3 PNG header (signature, IHDR length and type, width, height) and a little more.
  const header = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]), Buffer.from("IHDR"), Buffer.from([0, 0, 0, 2, 0, 0, 0, 3, 8, 6, 0, 0, 0])]);
  const png = pngFromDataUrl(`data:image/png;base64,${header.toString("base64")}`);
  assert.ok(png);
  assert.deepEqual(pngSize(png), { width: 2, height: 3 });
  assert.equal(pngFromDataUrl(`data:image/png;base64,${Buffer.from("<svg onload=alert(1)>").toString("base64")}`), null);
  assert.equal(pngFromDataUrl("data:image/jpeg;base64,AAAA"), null);
});
