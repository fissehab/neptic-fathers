// Continue positions for reading paths. Opening a path never alters the
// calendar cycle; this only remembers where the reader is in the path.

import { db } from "./db.js";

const STORE = "paths";

export async function getPosition(pathId) {
  const row = await (await db()).get(STORE, pathId);
  return row ? row.position : null;
}

export async function setPosition(pathId, position, updated = new Date().toISOString()) {
  if (!Number.isInteger(position) || position < 0) throw new TypeError("position must be a non-negative integer");
  const row = { path_id: pathId, position, updated };
  await (await db()).put(STORE, row);
  return row;
}

export async function list() {
  return (await db()).getAll(STORE);
}
