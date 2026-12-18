/** The visitor's confirmation that their company allows this AI for this data
 *  (2026-12-18). Asked once per browser before a key or a connection code is
 *  given out; kept in this browser only, with the date it was given. */

const CONSENT_STORE = 'heattransplan.aiConsent';

export function hasAiConsent(): boolean {
  try {
    return Boolean(localStorage.getItem(CONSENT_STORE));
  } catch {
    return false;
  }
}

export function setAiConsent(given: boolean): void {
  try {
    if (given) localStorage.setItem(CONSENT_STORE, new Date().toISOString());
    else localStorage.removeItem(CONSENT_STORE);
  } catch {
    /* blocked storage: asked again next time */
  }
}
