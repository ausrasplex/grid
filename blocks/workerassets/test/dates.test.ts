import { test } from "node:test";
import assert from "node:assert/strict";
import { addMonths, loanText, nextServiceDue, routineDue, serviceChip, tagColourFor, warrantyState } from "../dates.ts";

const testAndTag = { id: "tag", everyMonths: 3, mustPass: true };
const service = { id: "service", everyMonths: 12, mustPass: false };

test("months on keep to the end of a short month", () => {
  assert.equal(addMonths("2026-01-31", 1), "2026-02-28");
  assert.equal(addMonths("2026-11-30", 3), "2027-02-28");
  assert.equal(addMonths("2026-05-15", 12), "2027-05-15");
});

test("a routine is due from its last check, and only a pass counts for test & tag", () => {
  assert.deepEqual(routineDue(testAndTag, [], "2026-11-30"), { tone: "soon", text: "Not done yet", dueOn: null });
  const checks = [
    { date: "2026-09-01", routineIds: ["tag"], result: "PASS" as const },
    { date: "2026-11-20", routineIds: ["tag"], result: "FAIL" as const },
  ];
  // The fail doesn't restart the countdown: due 3 months after the pass.
  assert.deepEqual(routineDue(testAndTag, checks, "2026-11-30"), { tone: "soon", text: "Due in 1 day", dueOn: "2026-12-01" });
  assert.equal(routineDue(testAndTag, checks, "2026-12-05").tone, "overdue");
  assert.equal(routineDue(testAndTag, checks, "2026-12-05").text, "Overdue · 4 days late");
  // Any check counts for a routine that doesn't have to be passed.
  assert.equal(routineDue(service, [{ date: "2026-11-20", routineIds: ["service"], result: "FAIL" }], "2026-11-30").tone, "ok");
  assert.equal(routineDue({ id: "none", everyMonths: null, mustPass: false }, [], "2026-11-30").tone, "none");
});

test("the kept due date is the soonest passed must-pass routine", () => {
  const checks = [
    { date: "2026-09-01", routineIds: ["tag", "service"], result: "PASS" as const },
  ];
  assert.equal(nextServiceDue([testAndTag, service], checks), "2026-12-01");
  assert.equal(nextServiceDue([testAndTag], []), null);
});

test("the list card only shows a chip when a test is close or late", () => {
  assert.equal(serviceChip(null, "2026-11-30"), null);
  assert.equal(serviceChip("2027-03-01", "2026-11-30"), null);
  assert.equal(serviceChip("2026-12-10", "2026-11-30")?.text, "Test due in 10 days");
  assert.equal(serviceChip("2026-11-30", "2026-11-30")?.text, "Test due today");
  assert.equal(serviceChip("2026-11-29", "2026-11-30")?.tone, "overdue");
});

test("test & tag colours follow the seasons", () => {
  assert.equal(tagColourFor("2026-12-01"), "RED");
  assert.equal(tagColourFor("2027-02-28"), "RED");
  assert.equal(tagColourFor("2027-03-01"), "GREEN");
  assert.equal(tagColourFor("2027-07-15"), "BLUE");
  assert.equal(tagColourFor("2026-11-30"), "YELLOW");
});

test("warranties and loans read plainly", () => {
  assert.equal(warrantyState(null, "2026-11-30").tone, "none");
  assert.equal(warrantyState("2026-12-30", "2026-11-30").text, "Warranty ends in 30 days");
  assert.equal(warrantyState("2026-11-01", "2026-11-30").tone, "expired");
  assert.equal(warrantyState("2029-11-30", "2026-11-30").tone, "ok");
  assert.deepEqual(loanText("Dave", null, "2026-11-30"), { text: "Lent to Dave", late: false });
  assert.deepEqual(loanText("Dave", "2026-11-27", "2026-11-30"), { text: "Lent to Dave · 3 days late back", late: true });
  assert.equal(loanText("Dave", "2026-11-30", "2026-11-30").text, "Lent to Dave · due back today");
});
