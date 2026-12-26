// The crisis line shown at the top of Help (redesign Phase 5). Kept here, not only in
// the `resources` table, so it can't disappear if that row is edited or removed.

export const CRISIS_LINE = {
  name: 'NCMH Crisis Hotline',
  /** Globe / TM mobile number, as written for people. */
  display: '0917-899-8727',
  /** What the phone dials. */
  dial: '09178998727',
  /** Toll-free Luzon landline (24/7). */
  landline: '1553',
  /** Smart / TNT mobile number (24/7). */
  smartDisplay: '0919-057-1553',
  smartDial: '09190571553',
} as const;
