// Where the authenticator-app step takes someone. Pure rules, so they can be tested on their own.
// The pages only guide; FastAPI refuses officer permissions without the second step regardless.
export const CODE_SHAPE = /^\d{6}$/;
export const MAX_AUTHENTICATORS = 3;

export const codeUrl = (next: string) => `/auth/verify-code?next=${encodeURIComponent(next)}`;
export const enrolUrl = (next: string) => `/auth/enrol?next=${encodeURIComponent(next)}`;

// `required` is FastAPI's answer: the person holds an officer role.
export function nextStep(state: { hasAuthenticator: boolean; passed: boolean; required: boolean; next: string }): string {
  if (state.hasAuthenticator && !state.passed) return codeUrl(state.next);
  if (!state.hasAuthenticator && state.required) return enrolUrl(state.next);
  return state.next;
}
