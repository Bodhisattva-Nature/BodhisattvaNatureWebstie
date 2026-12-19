/**
 * Build-time switches for the account and online registration pages.
 *
 * PUBLIC_API_BASE          the Allasone API, e.g. https://api.example.org
 * PUBLIC_GOOGLE_CLIENT_ID  optional; shows "Sign in with Google" when set
 * PUBLIC_ORG_ID            optional; lists only this organisation's events
 *
 * With no API address the pages still build, explain that the feature is not
 * switched on, and the header carries no link to them.
 */
export const API_BASE: string = (import.meta.env.PUBLIC_API_BASE ?? "").replace(/\/$/, "");
export const GOOGLE_CLIENT_ID: string = import.meta.env.PUBLIC_GOOGLE_CLIENT_ID ?? "";
export const ORG_ID: string = import.meta.env.PUBLIC_ORG_ID ?? "";
export const APP_ENABLED = API_BASE !== "";
