import { supabase } from "@/integrations/supabase/client";

/** Sentinel id of the root ("first coach") workspace, seeded by migration. */
export const ROOT_WS_ID = "00000000-0000-0000-0000-000000000001";
export const ROOT_WS_SLUG = "root";

// Storage keys are scoped by URL so root (/admin) and each coach panel
// (/w/{slug}/admin) can be signed in simultaneously in the same browser
// without overwriting each other's session flag.
function adminScope(): string {
  if (typeof window === "undefined") return "";
  const m = window.location.pathname.match(/^\/w\/([^/]+)/);
  return m ? `::${m[1]}` : "";
}
const LS_WS_KEY = () => `current_workspace_id${adminScope()}`;
const LS_WS_SLUG = () => `current_workspace_slug${adminScope()}`;
const LS_ROOT = () => `is_root_admin${adminScope()}`;
export const adminOkKey = () => `admin_ok${adminScope()}`;
const SS_TRAINEE_WS = "trainee_workspace_id";
const SS_TRAINEE_SLUG = "trainee_workspace_slug";

export type WorkspaceRow = {
  id: string;
  owner_user_id: string | null;
  name: string;
  slug: string;
  is_root: boolean;
  disabled: boolean;
  created_at: string;
};

export type CoachProfileRow = {
  user_id: string;
  workspace_id: string;
  display_name: string;
  is_root_admin: boolean;
};

/** The active workspace id for the current view (trainee wins if set). */
export function getWsId(): string {
  if (typeof window === "undefined") return ROOT_WS_ID;
  const t = sessionStorage.getItem(SS_TRAINEE_WS);
  if (t) return t;
  return localStorage.getItem(LS_WS_KEY()) || ROOT_WS_ID;
}

export function getCurrentSlug(): string {
  if (typeof window === "undefined") return ROOT_WS_SLUG;
  return sessionStorage.getItem(SS_TRAINEE_SLUG)
    || localStorage.getItem(LS_WS_SLUG())
    || ROOT_WS_SLUG;
}

export function setCoachWs(id: string, slug: string) {
  localStorage.setItem(LS_WS_KEY(), id);
  localStorage.setItem(LS_WS_SLUG(), slug);
}

export function clearCoachWs() {
  localStorage.removeItem(LS_WS_KEY());
  localStorage.removeItem(LS_WS_SLUG());
  localStorage.removeItem(LS_ROOT());
}

export function setRootAdmin(v: boolean) {
  if (v) localStorage.setItem(LS_ROOT(), "1");
  else localStorage.removeItem(LS_ROOT());
}

export function isRootAdmin(): boolean {
  return typeof window !== "undefined" && localStorage.getItem(LS_ROOT()) === "1";
}

export function setTraineeWs(wsId: string, slug: string) {
  sessionStorage.setItem(SS_TRAINEE_WS, wsId);
  sessionStorage.setItem(SS_TRAINEE_SLUG, slug);
}

export function clearTraineeWs() {
  sessionStorage.removeItem(SS_TRAINEE_WS);
  sessionStorage.removeItem(SS_TRAINEE_SLUG);
}

export async function resolveWorkspaceBySlug(slug: string): Promise<WorkspaceRow | null> {
  const { data } = await supabase.from("workspaces").select("*").eq("slug", slug).maybeSingle();
  return (data as WorkspaceRow) || null;
}

export async function loadCoachProfile(userId: string): Promise<CoachProfileRow | null> {
  const { data } = await supabase
    .from("coach_profiles")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();
  return (data as CoachProfileRow) || null;
}

export function generateInviteCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let s = "";
  for (let i = 0; i < 8; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return `${s.slice(0, 4)}-${s.slice(4)}`;
}

function slugify(s: string): string {
  const base = s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32);
  return base || "workspace";
}

export async function slugifyUnique(name: string): Promise<string> {
  const base = slugify(name);
  let candidate = base;
  for (let i = 2; i < 100; i++) {
    const { data } = await supabase.from("workspaces").select("id").eq("slug", candidate).maybeSingle();
    if (!data) return candidate;
    candidate = `${base}-${i}`;
  }
  return `${base}-${Date.now()}`;
}

/** Signs out any auth user and clears coach workspace state. */
export async function coachSignOut() {
  clearCoachWs();
  // Note: intentionally NOT calling supabase.auth.signOut() here — that would
  // drop the shared Cloud Auth session and log the coach out of every tab.
  // The scoped admin_ok/workspace keys have already been cleared above.
}