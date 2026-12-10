/** Map an API key to a team. The question text is never consulted. */

import { createHash, timingSafeEqual } from "node:crypto";

import type { Settings } from "./config";
import type { Team } from "./service";

/** Missing, unknown, and revoked keys all raise this same error. */
export class AuthError extends Error {
  constructor() {
    super("Unauthorized");
  }
}

export interface Principal {
  team: Team;
  keyId: string;
}

function digest(value: string): Buffer {
  return createHash("sha256").update(value, "utf-8").digest();
}

/**
 * Compare the key with every configured key, including revoked ones.
 *
 * Invalid and revoked keys take the same path and raise AuthError. The raw key
 * is not returned and must not be logged.
 */
export function authenticate(rawKey: string | undefined, settings: Settings): Principal {
  const presented = digest(rawKey ?? "");
  const candidates: { key: string; principal: Principal | "revoked" }[] = [
    { key: settings.hrKey, principal: { team: "hr", keyId: "hr" } },
    { key: settings.financeKey, principal: { team: "finance", keyId: "finance" } },
    { key: settings.generalKey, principal: { team: "general", keyId: "general" } },
    { key: settings.revokedKey, principal: "revoked" },
  ];
  let matched: Principal | undefined;
  let revokedMatch = false;
  for (const { key, principal } of candidates) {
    if (!key) {
      continue;
    }
    if (timingSafeEqual(presented, digest(key))) {
      if (principal === "revoked") {
        revokedMatch = true;
      } else {
        matched = principal;
      }
    }
  }
  if (matched === undefined || revokedMatch) {
    throw new AuthError();
  }
  return matched;
}
