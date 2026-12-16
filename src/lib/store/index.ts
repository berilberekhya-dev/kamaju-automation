import type { Store } from "./types";
import { gasStore } from "./gas";
import { localStore } from "./local";

/** Production uses Google (GAS_URL set). Without it the app falls back to ./.data on disk,
 *  which is for local development only - Vercel's filesystem is not persistent. */
export function getStore(): Store {
  if (process.env.GAS_URL) return gasStore;
  if (process.env.VERCEL) throw new Error("GAS_URL is not set. See README: Google setup.");
  return localStore;
}
export type { Store } from "./types";
