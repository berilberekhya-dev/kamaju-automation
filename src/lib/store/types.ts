import type { AnyRecord, DocType } from "../types";

export type FileKind = "upload" | "final" | "signer";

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
  listRecords(type?: DocType): Promise<AnyRecord[]>;
  /** kind decides the Drive subfolder: "upload" (submitter signature, receipts: deleted
   *  30 days after submission), "final" (saved final PDFs) and "signer" (approver images). */
  putFile(name: string, mime: string, bytes: Uint8Array, kind?: FileKind): Promise<string>;
  getFile(fileId: string): Promise<StoredFile | null>;
  getSetting(key: string): Promise<string | null>;
  putSetting(key: string, value: string): Promise<void>;
}
