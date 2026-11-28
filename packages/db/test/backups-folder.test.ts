import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { BACKUPS_MARKER, findStrayFiles, isBackupsFolder } from "../src/files.ts";

// A Backups folder set up inside the files share must never be walked:
// the backup would copy itself into itself, and the sweep would delete it.
test("the Backups folder inside the files share is skipped", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "grid-files-"));
  const before = { files: process.env.FILES_ROOT, backups: process.env.BACKUPS_ROOT };
  try {
    process.env.FILES_ROOT = root;
    process.env.BACKUPS_ROOT = path.join(tmpdir(), "grid-somewhere-else"); // mapped in by another path
    const backups = path.join(root, "backups");
    await mkdir(path.join(backups, "2026-11-28_0300_8511c2e0"), { recursive: true });
    await writeFile(path.join(backups, BACKUPS_MARKER), "");
    await writeFile(path.join(backups, "2026-11-28_0300_8511c2e0", "database.dump"), "x");
    await writeFile(path.join(root, "stray.jpg"), "x");
    const old = new Date("2026-01-01");
    for (const file of [path.join(root, "stray.jpg"), path.join(backups, "2026-11-28_0300_8511c2e0", "database.dump")]) await utimes(file, old, old);

    assert.equal(await isBackupsFolder(backups), true);
    assert.equal(await isBackupsFolder(root), false);
    const strays = await findStrayFiles(new Set(), new Date());
    assert.deepEqual(strays.map((stray) => stray.key), ["stray.jpg"]);

    // Same path as BACKUPS_ROOT counts too, marker or not.
    process.env.BACKUPS_ROOT = path.join(root, "other");
    await mkdir(path.join(root, "other"));
    assert.equal(await isBackupsFolder(path.join(root, "other")), true);
  } finally {
    process.env.FILES_ROOT = before.files;
    process.env.BACKUPS_ROOT = before.backups;
    if (before.files === undefined) delete process.env.FILES_ROOT;
    if (before.backups === undefined) delete process.env.BACKUPS_ROOT;
    await rm(root, { recursive: true, force: true });
  }
});
