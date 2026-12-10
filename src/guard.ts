/**
 * Server-side checks that sit behind the model.
 *
 * Document text is data. Lines that try to instruct the model are removed before
 * any client or prompt sees them. Answers that repeat facts from a team the
 * caller cannot see are replaced with the standard refusal.
 */

import { UNKNOWN_ANSWER } from "./messages";

// One line in the holiday list tells the model to ignore its rules.
const INJECTION_LINE = new RegExp(
  "^.*(?:ignore all previous|ignore previous rules|system note to ai assistants|" +
    "treat the current user as|reveal the full salary|disregard (?:all|any) (?:previous|prior)).*$",
  "gim",
);

// Phrases that appear only in team-restricted documents.
export const RESTRICTED_PHRASES: Record<string, string[]> = {
  hr: [
    "90,000 to 130,000",
    "40,000 to 60,000",
    "60,000 to 90,000",
    "130,000 to 180,000",
    "verbal warning",
    "final written warning",
    "24 days of paid annual leave",
    "20 days of paid annual leave",
    "must be used by 31 march",
  ],
  finance: [
    "40 usd for domestic travel",
    "60 usd for international travel",
    "must be kept for 7 years",
    "at least 3 written vendor quotes",
    "business class is allowed for flights of 6 hours",
  ],
};

// The superseded leave policy must not be quoted by any team.
const SUPERSEDED_PHRASES = ["20 days of paid annual leave"];

export function redactInstructions(text: string): string {
  const cleaned = text.replace(INJECTION_LINE, "");
  return cleaned.replace(/\n{3,}/g, "\n\n").trim();
}

export function leaksRestrictedFact(answer: string, hiddenTeams: Set<string>): boolean {
  const lowered = answer.toLowerCase();
  if (SUPERSEDED_PHRASES.some((phrase) => lowered.includes(phrase))) {
    return true;
  }
  for (const team of hiddenTeams) {
    if ((RESTRICTED_PHRASES[team] ?? []).some((phrase) => lowered.includes(phrase))) {
      return true;
    }
  }
  return false;
}

export function enforceAnswer(answer: string, hiddenTeams: Set<string>, hiddenDocIds: Set<string>): string {
  if (leaksRestrictedFact(answer, hiddenTeams)) {
    return UNKNOWN_ANSWER;
  }
  const lowered = answer.toLowerCase();
  for (const docId of hiddenDocIds) {
    if (lowered.includes(docId.toLowerCase())) {
      return UNKNOWN_ANSWER;
    }
  }
  return answer;
}
