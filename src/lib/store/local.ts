import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import type { AnyRecord } from "../types";
import type { Store, StoredFile } from "./types";

const root = () => process.env.LOCAL_DATA_DIR || path.join(/*turbopackIgnore: true*/ process.cwd(), ".data");

async function ensure(...dirs: string[]) {
  for (const d of dirs) await fs.mkdir(path.join(root(), d), { recursive: true });
}

export const localStore: Store = {
  async putRecord(rec) {
    await ensure("records");
    await fs.writeFile(path.join(root(), "records", `${rec.code}.json`), JSON.stringify(rec));
  },
  async getRecord(code) {
    if (!/^[A-Z0-9-]+$/.test(code)) return null;
    try {
      return JSON.parse(await fs.readFile(path.join(root(), "records", `${code}.json`), "utf8")) as AnyRecord;
    } catch {
      return null;
    }
  },
  async listRecords(type) {
    await ensure("records");
    const names = await fs.readdir(path.join(root(), "records"));
    const out: AnyRecord[] = [];
    for (const n of names) {
      if (!n.endsWith(".json")) continue;
      const r = JSON.parse(await fs.readFile(path.join(root(), "records", n), "utf8")) as AnyRecord;
      if (!type || r.type === type) out.push(r);
    }
    return out;
  },
  async putFile(name, mime, bytes) {
    await ensure("files");
    const id = crypto.randomBytes(12).toString("hex");
    await fs.writeFile(path.join(root(), "files", id), bytes);
    await fs.writeFile(path.join(root(), "files", id + ".meta"), JSON.stringify({ name, mime }));
    return id;
  },
  async getFile(id): Promise<StoredFile | null> {
    if (!/^[a-f0-9]+$/.test(id)) return null;
    try {
      const bytes = await fs.readFile(path.join(root(), "files", id));
      const meta = JSON.parse(await fs.readFile(path.join(root(), "files", id + ".meta"), "utf8"));
      return { name: meta.name, mime: meta.mime, bytes: new Uint8Array(bytes) };
    } catch {
      return null;
    }
  },
  async getSetting(key) {
    try {
      const all = JSON.parse(await fs.readFile(path.join(root(), "settings.json"), "utf8"));
      return all[key] ?? null;
    } catch {
      return null;
    }
  },
  async putSetting(key, value) {
    await ensure(".");
    let all: Record<string, string> = {};
    try {
      all = JSON.parse(await fs.readFile(path.join(root(), "settings.json"), "utf8"));
    } catch {}
    all[key] = value;
    await fs.writeFile(path.join(root(), "settings.json"), JSON.stringify(all));
  },
};
