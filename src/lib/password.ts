export const MIN_PASSWORD_LENGTH = 12;

/**
 * Length first, then the handful of passwords that actually get tried.
 * Deliberately not a composition rule ("one capital, one symbol") — those push
 * people towards Password1! and NIST stopped recommending them years ago.
 */
const COMMON = [
  "password",
  "changeme",
  "letmein",
  "welcome",
  "qwerty",
  "123456",
  "admin",
  "iloveyou",
];

/** Null when the password is acceptable, otherwise the reason it isn't. */
export function passwordProblem(password: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters`;
  }
  const lower = password.toLowerCase();
  if (COMMON.some((c) => lower.includes(c))) {
    return "Please choose a less predictable password";
  }
  if (new Set(password).size < 5) {
    return "Please choose a password with more variety";
  }
  return null;
}
