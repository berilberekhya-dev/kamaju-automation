import { getStore } from "./store";
import { DEFAULT_SIGNERS, LEGACY_SLOTS, SIGNER_ROLES, SignatureKey, Signer, SignerRole, Signers } from "./types";

/** The people who sign (admin/checker, SPV, Dept Head) live in one store setting, as JSON:
 *  names + file ids of their images. Every new image is a new file, so documents that were
 *  stamped earlier still point at the image that was used then. */
const KEY = "signers";

export async function getSigners(): Promise<Signers> {
  const store = getStore();
  const raw = await store.getSetting(KEY);
  if (raw) {
    try {
      const saved = JSON.parse(raw) as Partial<Signers>;
      return {
        checker: { ...DEFAULT_SIGNERS.checker, ...saved.checker },
        spv: { ...DEFAULT_SIGNERS.spv, ...saved.spv },
        head: { ...DEFAULT_SIGNERS.head, ...saved.head },
      };
    } catch {
      /* fall through to the defaults */
    }
  }
  // Nothing saved yet: default names + the images of the old fixed slots (sig:<key>), if any.
  const out: Signers = structuredClone(DEFAULT_SIGNERS);
  for (const [key, { role, kind }] of Object.entries(LEGACY_SLOTS)) {
    const id = await store.getSetting(`sig:${key}`);
    if (id) out[role][kind === "paraf" ? "parafFileId" : "signatureFileId"] = id;
  }
  return out;
}

async function saveSigners(all: Signers) {
  await getStore().putSetting(KEY, JSON.stringify(all));
}

export interface SignerUpdate {
  name?: string;
  signature?: Uint8Array;
  paraf?: Uint8Array;
  phone?: string;
}

/** Save one role as a package: name and/or new images. Returns the updated role. */
export async function updateSigner(role: SignerRole, u: SignerUpdate): Promise<Signer> {
  const store = getStore();
  const all = await getSigners();
  const cur = { ...all[role] };
  const slug = role === "checker" ? "admin" : role;
  const stamp = new Date().toISOString();
  if (u.phone !== undefined) cur.phone = u.phone;
  if (u.name !== undefined) cur.name = u.name.trim().replace(/\s+/g, " ");
  if (u.signature) cur.signatureFileId = await store.putFile(`ttd-${slug}-${stamp.slice(0, 10)}.png`, "image/png", u.signature, "signer");
  if (u.paraf) cur.parafFileId = await store.putFile(`paraf-${slug}-${stamp.slice(0, 10)}.png`, "image/png", u.paraf, "signer");
  cur.updatedAt = stamp;
  all[role] = cur;
  await saveSigners(all);
  return cur;
}

export function fileIdOf(s: Signer, kind: "signature" | "paraf"): string | undefined {
  return kind === "paraf" ? s.parafFileId : s.signatureFileId;
}

export async function getSignerImage(role: SignerRole, kind: "signature" | "paraf"): Promise<Uint8Array | undefined> {
  const id = fileIdOf((await getSigners())[role], kind);
  return id ? (await getStore().getFile(id))?.bytes : undefined;
}

/** Old API (/api/admin/signatures/<key>) maps onto the roles. */
export async function getLegacySignature(key: SignatureKey) {
  const { role, kind } = LEGACY_SLOTS[key];
  return getSignerImage(role, kind);
}
export async function putLegacySignature(key: SignatureKey, png: Uint8Array) {
  const { role, kind } = LEGACY_SLOTS[key];
  await updateSigner(role, kind === "paraf" ? { paraf: png } : { signature: png });
}

export class UnknownRole extends Error {}
/** Parse a role from a URL; throws UnknownRole (the routes turn it into a 404). */
export function roleOf(raw: string): SignerRole {
  const r = SIGNER_ROLES.find((x) => x.role === raw);
  if (!r) throw new UnknownRole("Peran tidak dikenal");
  return r.role;
}
