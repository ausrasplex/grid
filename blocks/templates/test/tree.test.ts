import { test } from "node:test";
import assert from "node:assert/strict";
import { cloneNode, findNode, flatten, insertNode, locate, moveNode, removeNode, resizeSlots } from "../ui/tree.ts";
import type { ElementNode } from "../types.ts";

const node = (id: string, children?: ElementNode[][]): ElementNode => ({ id, type: children ? "columns" : "text", options: {}, style: {}, ...(children ? { children } : {}) });
const body = () => [node("a"), node("cols", [[node("left")], []]), node("b")];

test("elements move between the page and columns", () => {
  let tree = moveNode(body(), "b", "cols:1", 0);
  assert.deepEqual(flatten(tree).map((entry) => `${entry.node.id}@${entry.listId}`), ["a@root", "cols@root", "left@cols:0", "b@cols:1"]);
  tree = moveNode(tree, "left", "root", 0);
  assert.deepEqual(locate(tree, "left"), { listId: "root", index: 0 });
  // Never into itself.
  assert.deepEqual(moveNode(tree, "cols", "cols:0", 0), tree);
  tree = insertNode(tree, "cols:0", 0, node("new"));
  assert.equal(findNode(tree, "new")?.id, "new");
  tree = removeNode(tree, "new");
  assert.equal(findNode(tree, "new"), null);
});

test("copies get new ids, and three columns become two without losing anything", () => {
  let next = 0;
  const copy = cloneNode(body()[1]!, () => `copy${next++}`);
  assert.deepEqual(flatten([copy]).map((entry) => entry.node.id), ["copy0", "copy1"]);
  const three = node("cols", [[node("x")], [node("y")], [node("z")]]);
  assert.deepEqual(resizeSlots(three, 2).children!.map((slot) => slot.map((child) => child.id)), [["x"], ["y", "z"]]);
  assert.deepEqual(resizeSlots(node("cols", [[], []]), 3).children!.length, 3);
});
