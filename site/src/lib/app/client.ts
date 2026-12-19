/**
 * Browser client for the Allasone API: the same backend the mobile app uses.
 *
 * The site is static, so everything here runs in the visitor's browser. The
 * API address is fixed at build time by PUBLIC_API_BASE; when it is unset the
 * account and registration pages say so and make no requests.
 */
import type { Dict } from "../../i18n";
import { API_BASE } from "./config";

export type Membership = { organizationId: string; organizationName: string; role: string };
export type Person = {
  email?: string | null;
  profile?: { nickname?: string | null; dharmaName?: string | null } | null;
};
export type User = Person & { id: string; memberships?: Membership[] };
export type Session = { accessToken: string; refreshToken: string; user: User };

export type ApiEvent = {
  id: string;
  title: string;
  description?: string | null;
  startTime: string;
  endTime: string;
  isOnline: boolean;
  locationText?: string | null;
  capacity?: number | null;
  status: string;
  organizationId?: string | null;
  organization?: { id: string; name: string } | null;
  coverUrl?: string | null;
  registeredCount?: number;
  myRegistrationStatus?: string | null;
  registrationFormJson?: { enabled?: boolean } | null;
};

export type Registration = {
  id: string;
  eventId: string;
  status: string;
  createdAt: string;
  event?: Pick<ApiEvent, "id" | "title" | "startTime" | "endTime" | "status" | "locationText" | "isOnline">;
  user?: Person;
};

export type Page<T> = { items: T[]; meta: { total: number } };

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

const KEY = "bn.session";

export function getSession(): Session | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}

function setSession(session: Session | null) {
  if (session) localStorage.setItem(KEY, JSON.stringify(session));
  else localStorage.removeItem(KEY);
}

type Options = { method?: string; body?: unknown; headers?: Record<string, string> };

function send(path: string, options: Options, token?: string): Promise<Response> {
  return fetch(API_BASE + path, {
    method: options.method ?? "GET",
    headers: {
      ...(options.body === undefined ? {} : { "Content-Type": "application/json" }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
}

/** One refresh at a time: several requests failing together share its result. */
let refreshing: Promise<Session | null> | null = null;

function refresh(session: Session): Promise<Session | null> {
  refreshing ??= (async () => {
    try {
      const res = await send("/auth/refresh", { method: "POST", body: { refreshToken: session.refreshToken } });
      if (!res.ok) return null;
      const data = (await res.json()).data as Partial<Session>;
      if (!data.accessToken) return null;
      const next = { ...session, ...data } as Session;
      setSession(next);
      return next;
    } catch {
      return null;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

export async function api<T>(path: string, options: Options = {}): Promise<T> {
  let session = getSession();
  let res = await send(path, options, session?.accessToken);

  if (res.status === 401 && session) {
    session = await refresh(session);
    if (session) res = await send(path, options, session.accessToken);
    else setSession(null);
  }

  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const message = json?.error?.message ?? json?.message;
    throw new ApiError(Array.isArray(message) ? message.join("; ") : (message ?? res.statusText), res.status);
  }
  return (json?.data ?? json) as T;
}

async function signIn(path: string, body: unknown): Promise<Session> {
  const session = await api<Session>(path, { method: "POST", body });
  setSession(session);
  return session;
}

export const login = (email: string, password: string) => signIn("/auth/login", { email, password });

export const register = (email: string, password: string, nickname: string) =>
  signIn("/auth/register", { email, password, nickname });

/** `token` is the ID token Google's sign-in button hands back. */
export const loginWithGoogle = (token: string) => signIn("/auth/social", { provider: "GOOGLE", token });

export async function logout() {
  try {
    await api("/auth/logout", { method: "POST" });
  } catch {
    // The local session is what matters; a failed call must not keep it alive.
  }
  setSession(null);
}

/** Roles the API lets publish and edit an organisation's events. */
const EVENT_ROLES = new Set(["ORG_ADMIN", "ORG_CONTENT_ADMIN"]);

export function managedOrgs(user: User | undefined): Membership[] {
  return (user?.memberships ?? []).filter((m) => EVENT_ROLES.has(m.role));
}

export function displayName(person: Person | undefined): string {
  return person?.profile?.dharmaName || person?.profile?.nickname || person?.email || "";
}

/* ---------- small helpers shared by the pages ---------- */

/** The interface strings a script was handed: a slice of the dictionary's `app` section. */
export type Strings<K extends keyof Dict["app"]> = Pick<Dict["app"], K>;

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/** Everything from the API is untrusted text: escape it before it meets innerHTML. */
export function esc(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ESCAPES[c]);
}

/** Replace {name} placeholders in an interface string. */
export function fill(text: string, values: Record<string, unknown>): string {
  return text.replace(/\{(\w+)\}/g, (_, key) => String(values[key] ?? ""));
}

export function formatWhen(startIso: string, endIso: string, locale: string): string {
  const start = new Date(startIso);
  const end = new Date(endIso);
  const day = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });
  const time = new Intl.DateTimeFormat(locale, { timeStyle: "short" });
  return start.toDateString() === end.toDateString()
    ? `${day.format(start)} · ${time.format(start)} – ${time.format(end)}`
    : `${day.format(start)} ${time.format(start)} – ${day.format(end)} ${time.format(end)}`;
}

export function hasEnded(event: Pick<ApiEvent, "endTime">): boolean {
  return new Date(event.endTime).getTime() < Date.now();
}

/** Value for <input type="datetime-local"> in the visitor's own time zone. */
export function toLocalInput(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function errorText(error: unknown, fallback: string): string {
  return error instanceof ApiError && error.message ? error.message : fallback;
}

/** A script's root element, its strings and its locale, read from data attributes. */
export function mount<T>(
  selector = "[data-app]"
): { root: HTMLElement; t: T; locale: string; links: Record<string, string> } | null {
  const root = document.querySelector<HTMLElement>(selector);
  if (!root) return null;
  return {
    root,
    t: JSON.parse(root.dataset.t ?? "{}") as T,
    locale: root.dataset.locale ?? "en-US",
    links: JSON.parse(root.dataset.links ?? "{}"),
  };
}
