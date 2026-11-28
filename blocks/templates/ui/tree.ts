// Changing a template's element tree in the editor: find, add, move,
// copy, remove. Every change returns a new tree (Undo keeps the old ones).
// A place in the tree is a "list": "root", or "<element id>:<slot>" for a
// column or a section's inside.

import type { ElementNode } from "../types";

export const ROOT = "root";

export function listOf(nodes: ElementNode[], listId: string): ElementNode[] | null {
  if (listId === ROOT) return nodes;
  const [ownerId, slotText] = listId.split(":");
  const owner = findNode(nodes, ownerId!);
  return owner?.children?.[Number(slotText)] ?? null;
}

export function findNode(nodes: ElementNode[], id: string): ElementNode | null {
  for (const node of nodes) {
    if (node.id === id) return node;
    for (const slot of node.children ?? []) {
      const found = findNode(slot, id);
      if (found) return found;
    }
  }
  return null;
}

/** Where an element sits: its list and position. */
export function locate(nodes: ElementNode[], id: string, listId = ROOT): { listId: string; index: number } | null {
  const index = nodes.findIndex((node) => node.id === id);
  if (index >= 0) return { listId, index };
  for (const node of nodes) {
    for (const [slot, children] of (node.children ?? []).entries()) {
      const found = locate(children, id, `${node.id}:${slot}`);
      if (found) return found;
    }
  }
  return null;
}

/** True when `id` is `ancestorId` or inside it (an element can't go inside itself). */
export function isInside(nodes: ElementNode[], id: string, ancestorId: string): boolean {
  if (id === ancestorId) return true;
  const ancestor = findNode(nodes, ancestorId);
  return !!ancestor && !!findNode((ancestor.children ?? []).flat(), id);
}

/** A copy of the tree with one list changed. */
function mapList(nodes: ElementNode[], listId: string, change: (list: ElementNode[]) => ElementNode[]): ElementNode[] {
  if (listId === ROOT) return change(nodes);
  const [ownerId, slotText] = listId.split(":");
  const slot = Number(slotText);
  return nodes.map((node) => {
    if (node.id === ownerId) return { ...node, children: (node.children ?? []).map((children, index) => (index === slot ? change(children) : children)) };
    if (!node.children) return node;
    return { ...node, children: node.children.map((children) => mapList(children, listId, change)) };
  });
}

export function updateNode(nodes: ElementNode[], id: string, change: (node: ElementNode) => ElementNode): ElementNode[] {
  return nodes.map((node) => {
    if (node.id === id) return change(node);
    if (!node.children) return node;
    return { ...node, children: node.children.map((children) => updateNode(children, id, change)) };
  });
}

export function insertNode(nodes: ElementNode[], listId: string, index: number, node: ElementNode): ElementNode[] {
  return mapList(nodes, listId, (list) => [...list.slice(0, index), node, ...list.slice(index)]);
}

export function removeNode(nodes: ElementNode[], id: string): ElementNode[] {
  const place = locate(nodes, id);
  if (!place) return nodes;
  return mapList(nodes, place.listId, (list) => list.filter((node) => node.id !== id));
}

/** Moves an element to a list and position (positions counted after taking it out). */
export function moveNode(nodes: ElementNode[], id: string, listId: string, index: number): ElementNode[] {
  const node = findNode(nodes, id);
  if (!node) return nodes;
  // Not into itself or its own columns.
  if (listId !== ROOT && isInside(nodes, listId.split(":")[0]!, id)) return nodes;
  return insertNode(removeNode(nodes, id), listId, index, node);
}

/** A copy with new ids all the way down. */
export function cloneNode(node: ElementNode, newId: () => string): ElementNode {
  return { ...node, id: newId(), options: structuredClone(node.options), style: { ...node.style }, children: node.children?.map((slot) => slot.map((child) => cloneNode(child, newId))) };
}

/** Columns changed from 3 to 2 (or back): the slot list fits the new count, the last column's elements moving into the one before. */
export function resizeSlots(node: ElementNode, count: number): ElementNode {
  const children = [...(node.children ?? [])];
  while (children.length < count) children.push([]);
  while (children.length > count) {
    const last = children.pop()!;
    children[children.length - 1] = [...children[children.length - 1]!, ...last];
  }
  return { ...node, children };
}

/** Every element with how deep it sits, in reading order (the outline). */
export function flatten(nodes: ElementNode[], depth = 0, listId = ROOT): { node: ElementNode; depth: number; listId: string }[] {
  return nodes.flatMap((node) => [{ node, depth, listId }, ...(node.children ?? []).flatMap((slot, index) => flatten(slot, depth + 1, `${node.id}:${index}`))]);
}
