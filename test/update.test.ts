import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { checkForUpdate } from "../src/update";
import { fetchRouter, jsonResponse } from "./helpers";

const dirs: string[] = [];

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "pain2prd-update-"));
  dirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("checkForUpdate", () => {
  it("reports a newer version", async () => {
    const { fetchImpl } = fetchRouter([
      ["registry.npmjs.org", () => jsonResponse({ version: "0.2.0" })],
    ]);
    const info = await checkForUpdate({
      currentVersion: "0.1.0",
      cacheDir: tempDir(),
      fetchImpl,
      env: {},
    });
    expect(info).toEqual({ current: "0.1.0", latest: "0.2.0" });
  });

  it("returns null when up to date and caches the result for a day", async () => {
    const { fetchImpl, requests } = fetchRouter([
      ["registry.npmjs.org", () => jsonResponse({ version: "0.1.0" })],
    ]);
    const cacheDir = tempDir();
    const options = { currentVersion: "0.1.0", cacheDir, fetchImpl, env: {} };
    expect(await checkForUpdate(options)).toBeNull();
    expect(await checkForUpdate(options)).toBeNull();
    expect(requests).toHaveLength(1);
  });

  it("is disabled via PAIN2PRD_NO_UPDATE_CHECK", async () => {
    const { fetchImpl, requests } = fetchRouter([
      ["registry.npmjs.org", () => jsonResponse({ version: "9.9.9" })],
    ]);
    const info = await checkForUpdate({
      currentVersion: "0.1.0",
      cacheDir: tempDir(),
      fetchImpl,
      env: { PAIN2PRD_NO_UPDATE_CHECK: "1" },
    });
    expect(info).toBeNull();
    expect(requests).toHaveLength(0);
  });

  it("never throws on network failure", async () => {
    const failingFetch = (async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    const info = await checkForUpdate({
      currentVersion: "0.1.0",
      cacheDir: tempDir(),
      fetchImpl: failingFetch,
      env: {},
    });
    expect(info).toBeNull();
  });
});
