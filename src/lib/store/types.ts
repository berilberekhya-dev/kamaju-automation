import type { AnyRecord } from "../types";

export interface StoredFile {
  name: string;
  mime: string;
  bytes: Uint8Array;
}

/** Everything the app needs from persistence. Two implementations:
 *  - gas.ts   : Google Apps Script web app -> Google Sheets + Drive (production)
 *  - local.ts : JSON files in ./.data (development / demo without Google) */
export interface Store {
  putRecord(rec: AnyRecord): Promise<void>;
  getRecord(code: string): Promise<AnyRecord | null>;
  listRecords(type?: "st" | "deklarasi"): Promise<AnyRecord[]>;
  putFile(name: string, mime: string, bytes: Uint8Array): Promise<string>;
  getFile(fileId: string): Promise<StoredFile | null>;
  getSetting(key: string): Promise<string | null>;
  putSetting(key: string, value: string): Promise<void>;
}
