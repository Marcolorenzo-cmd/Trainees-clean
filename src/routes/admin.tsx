import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { StoredImage } from "@/components/StoredImage";
import * as React from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { ThemeSwitcher } from "@/components/ThemeSwitcher";
import {
  Check, Copy, LogOut, Plus, Trash2, Upload, UserCircle2, Edit3, X, Download,
  Save, Archive, Megaphone, Edit2, Lock, Unlock, ChevronRight, ChevronUp, ChevronDown, Package, GripVertical,
  Users, BarChart3, Settings as SettingsIcon, UserCog, ClipboardCheck,
  LayoutDashboard, CalendarClock, Link2, Video, ClipboardList, FileText, ListChecks, AlertTriangle,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { TablesUpdate } from "@/integrations/supabase/types";
import { getWsId, isRootAdmin, coachSignOut, setRootAdmin, setCoachWs, ROOT_WS_ID, ROOT_WS_SLUG, loadCoachProfile, getCurrentSlug, clearTraineeWs, adminOkKey } from "@/lib/workspace";
import { createCoachAccount, deleteCoachAccount, updateCoachAccount } from "@/lib/coaches.functions";
import { autoCorrectionTask, COUNTRIES, correctionsForDay, expandTaskColumns, EXCLUDED_SCORE_COLUMNS, tasksForDay, countryByCode, type Task } from "@/lib/tasks";
import { listBatches, loadBatch, archiveCurrentBatch, deleteBatch, renameBatch, nextBatchSeq, updateBatchSnapshot, type BatchArchive, type BatchSnapshot } from "@/lib/batches";
import { computeTrainingDay, dayDateString, nowInCountry, nowInCountryReal, weekdayName, localDateStringInTz, getCurrentSystemTime } from "@/lib/time";
import { useTimeSim as useTimeSimStore } from "@/stores/timeSim";
import { uploadImage } from "@/lib/uploads";
import { Lightbox } from "@/components/Lightbox";
import { createBackup, downloadBackup, restoreBackup } from "@/lib/backup";
import { useSetting, setSetting, getSetting } from "@/lib/settings";
import { withUndo } from "@/lib/undo";
import { UndoRedoButtons } from "@/components/UndoRedoButtons";
import {
  useHydrateManage,
  MANAGE_TASKS_KEY,
  MANAGE_CORRECTIONS_KEY,
  MANAGE_ANNOUNCEMENTS_KEY,
  type Announcement,
  type AnnBlock,
} from "@/lib/manage";
import { getDefaultTasksForDay, defaultCorrectionsForDay, instructionsForTitle, type TaskOverride } from "@/lib/tasks";
import { matchHeader } from "@/lib/csvHeaders";
import {
  PERSONAS,
  EMPTY_PERSONA_STATE,
  personaSettingKey,
  type PersonaState,
  MANAGE_ASSIGNMENTS_KEY,
  DEFAULT_ASSIGNMENTS,
  TU_PERSONA_ASSIGNMENT_ID,
  PRESET_ASSIGNMENT_IDS,
  presetIdForTitle,
  type AssignmentDef,
  assignmentsSettingKey,
  createAssignmentChoiceId,
  ensureAssignmentChoiceIds,
  getSlotPick,
  setSlotPick,
  migrateLegacyPersona,
  resolveAssignmentPickTitle,
  type AssignmentPicks,
  SHIFT_ASSIGNMENT_ID,
  TU1_PERSONA_ASSIGNMENT_ID,
  TU2_PERSONA_ASSIGNMENT_ID,
} from "@/lib/personas";
import { buildScoreSnapshot } from "@/lib/scoreSnapshot";
import { ScoreTable } from "@/components/ScoreTable";
import { ChatWidget } from "@/components/ChatWidget";
import { CoachChatWidget } from "@/components/CoachChatWidget";
import { DEFAULT_SCHEDULE, formatTime12, type ScheduleConfig } from "@/lib/schedule";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Search as SearchIcon } from "lucide-react";
import { ThemedDatePicker } from "@/components/ThemedDatePicker";
import { ArchiveContext, useArchive, ArchiveNotIncludedNote, type ArchiveCtx } from "@/lib/archiveContext";
import { DndContext, PointerSensor, TouchSensor, useSensor, useSensors, closestCenter, type DragEndEvent } from "@dnd-kit/core";
import { restrictToVerticalAxis, restrictToParentElement } from "@dnd-kit/modifiers";
import { SortableContext, useSortable, verticalListSortingStrategy, arrayMove } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  ATTENDANCE_WINDOWS_KEY,
  DEFAULT_WINDOWS,
  MEETING_LINKS_KEY,
  DAY_VIDEOS_KEY,
  formatCheckIn,
  updateAttendance,
  type AttendanceRow,
  type AttendanceStatus,
  type AttendanceWindows,
  type MeetingLinks,
  type DayVideos,
} from "@/lib/attendance";
import { VideoWatchParty } from "@/components/VideoWatchParty";
import { extractDriveFileId } from "@/lib/attendance";

const REPORT_MANUAL_REMOVAL_BUCKETS = ["QUIT", "LEFT THE GC", "REMOVED (Violation)", "REQUESTS TO REBATCH"] as const;
const REPORT_REMOVAL_SECTION_KEYS = [
  "REMOVED_2_ABSENT", "REMOVED_NO_ACT_YEST_ABS_TODAY", "REMOVED_2_LOW_ACT",
  "REMOVED_1_NO_1_ABS", "DAY1_NOT_ATTEND",
  ...REPORT_MANUAL_REMOVAL_BUCKETS,
] as const;

async function removeTraineeFromReportRemovalSettings(traineeId: string, dayNumber?: number | null) {
  const [manual, overrides] = await Promise.all([
    getSetting<Record<string, Record<string, string[]>>>("attendance_report_manual"),
    getSetting<Record<string, Record<string, { add: string[]; remove: string[] }>>>("attendance_report_overrides"),
  ]);

  const nextManual: Record<string, Record<string, string[]>> = { ...(manual || {}) };
  let manualChanged = false;
  for (const dayKey of Object.keys(nextManual)) {
    const per = { ...(nextManual[dayKey] || {}) };
    for (const key of REPORT_MANUAL_REMOVAL_BUCKETS) {
      const cur = per[key] || [];
      if (cur.includes(traineeId)) {
        per[key] = cur.filter((id) => id !== traineeId);
        manualChanged = true;
      }
    }
    nextManual[dayKey] = per;
  }

  const nextOverrides: Record<string, Record<string, { add: string[]; remove: string[] }>> = { ...(overrides || {}) };
  const dayKeys = new Set(Object.keys(nextOverrides));
  if (dayNumber) dayKeys.add(String(dayNumber));
  let overridesChanged = false;
  for (const dayKey of dayKeys) {
    const per = { ...(nextOverrides[dayKey] || {}) };
    for (const key of REPORT_REMOVAL_SECTION_KEYS) {
      const cur = per[key] || { add: [], remove: [] };
      const add = (cur.add || []).filter((id) => id !== traineeId);
      const remove = Array.from(new Set([...(cur.remove || []), traineeId]));
      if (add.length !== (cur.add || []).length || remove.length !== (cur.remove || []).length) {
        overridesChanged = true;
      }
      per[key] = { add, remove };
    }
    nextOverrides[dayKey] = per;
  }

  await Promise.all([
    manualChanged ? setSetting("attendance_report_manual", nextManual) : Promise.resolve(),
    overridesChanged ? setSetting("attendance_report_overrides", nextOverrides) : Promise.resolve(),
  ]);
}

// Detect the intent behind a URL the coach paste in the per-day field.
// Drive URLs → video mode; meet/zoom/teams etc. → meeting mode. When it
// doesn't match either, we don't force a change.
function detectLinkKind(url: string): "video" | "meeting" | null {
  const s = (url || "").trim();
  if (!s) return null;
  if (extractDriveFileId(s)) return "video";
  if (/\b(meet\.google\.com|zoom\.us|teams\.microsoft\.com|meet\.jit\.si|whereby\.com|webex\.com)\b/i.test(s)) {
    return "meeting";
  }
  return null;
}

function CountryPicker({ value, onChange }: { value: string; onChange: (code: string) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const selected = countryByCode(value);
  const ql = q.trim().toLowerCase();
  const list = ql
    ? COUNTRIES.filter((c) =>
        c.name.toLowerCase().includes(ql) ||
        c.tzLabel.toLowerCase().includes(ql) ||
        c.code.toLowerCase().includes(ql)
      )
    : COUNTRIES;
  return (
    <Popover open={open} onOpenChange={(o) => { setOpen(o); if (!o) setQ(""); }}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="mt-1 w-full inline-flex items-center justify-between rounded-lg glass-chip px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
        >
          <span className="truncate">
            {selected ? <>{selected.flag} {selected.name} <span className="text-muted-foreground">({selected.tzLabel})</span></> : "Select country"}
          </span>
          <span className="ml-2 text-muted-foreground">⇅</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="p-0 w-[var(--radix-popover-trigger-width)]">
        <div className="p-2 border-b">
          <div className="flex items-center gap-2 rounded border bg-background px-2 py-1.5">
            <SearchIcon className="h-4 w-4 text-muted-foreground" />
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search country or timezone…"
              className="w-full bg-transparent text-sm outline-none"
            />
          </div>
        </div>
        <div className="max-h-72 overflow-auto py-1">
          {list.map((c) => {
            const isSel = c.code === value;
            return (
              <button
                key={c.code}
                type="button"
                onClick={() => { onChange(c.code); setOpen(false); setQ(""); }}
                className={`w-full flex items-center gap-2 px-3 py-1.5 text-sm hover:bg-muted ${isSel ? "bg-muted/60" : ""}`}
              >
                <span className="w-4 flex-shrink-0">{isSel ? <Check className="h-4 w-4" /> : null}</span>
                <span className="flex-1 text-left truncate">{c.flag} {c.name}</span>
                <span className="font-mono text-xs text-muted-foreground">{c.tzLabel}</span>
              </button>
            );
          })}
          {list.length === 0 && (
            <div className="px-3 py-4 text-center text-sm text-muted-foreground">No matches</div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

export const Route = createFileRoute("/admin")({
  head: () => ({ meta: [{ title: "Admin Panel — CHECK LISTS" }] }),
  component: AdminGate,
});

export function AdminGate() {
  const [authed, setAuthed] = useState(false);
  const [loginError, setLoginError] = useState("");

  useEffect(() => {
    (async () => {
      // The admin panel must never inherit a trainee-scoped workspace from a prior tab visit.
      clearTraineeWs();
      if (localStorage.getItem(adminOkKey()) === "1") {
        // Legacy session (pre-workspaces): if no workspace/root flag is set,
        // assume the classic COACH123 root admin so the Coaches tab appears.
        if (!localStorage.getItem("current_workspace_id") && !window.location.pathname.startsWith("/w/")) {
          setCoachWs(ROOT_WS_ID, ROOT_WS_SLUG);
          setRootAdmin(true);
        }
        setAuthed(true);
        return;
      }
      // Fallback: if a Supabase auth session exists, hydrate coach workspace.
      const { data } = await supabase.auth.getSession();
      const uid = data.session?.user?.id;
      if (!uid) return;
      const { data: prof } = await supabase.from("coach_profiles").select("*").eq("user_id", uid).maybeSingle();
      if (prof) {
        const { data: ws } = await supabase.from("workspaces").select("slug,disabled").eq("id", (prof as any).workspace_id).maybeSingle();
        // If we're on a coach URL (/w/{slug}/admin), only auto-hydrate when the
        // session's coach owns THIS workspace — otherwise leave the login form.
        const urlMatch = window.location.pathname.match(/^\/w\/([^/]+)/);
        const urlSlug = urlMatch ? urlMatch[1] : null;
        // Root URL (/admin) is reserved for the root admin — a coach's session must not auto-hydrate here.
        const allowedForRootUrl = !urlSlug ? !!(prof as any).is_root_admin : urlSlug === (ws as any).slug;
        if (ws && !(ws as any).disabled && allowedForRootUrl) {
          setCoachWs((prof as any).workspace_id, (ws as any).slug);
          setRootAdmin((prof as any).is_root_admin);
          localStorage.setItem(adminOkKey(), "1");
          setAuthed(true);
        }
      }
    })();
  }, []);

  const [busy, setBusy] = useState(false);
  const [loginUsername, setLoginUsername] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const handleLogin = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const username = loginUsername.trim();
    const password = loginPassword;
    setLoginError("");
    const urlMatch = window.location.pathname.match(/^\/w\/([^/]+)/);
    const urlSlug = urlMatch ? urlMatch[1] : null;
    // All logins go through Supabase auth. No hardcoded backdoor.
    setBusy(true);
    try {
      const uname = username.toLowerCase();
      const email = `${uname}@coach.local`;
      // CRITICAL: sign out any lingering session first, so a previous coach's
      // Supabase token can't get attributed to the new login when writes are
      // logged by `getCurrentActor()`. This is what previously caused edits
      // made from /admin to show a different coach's name in the logs.
      await supabase.auth.signOut().catch(() => {});
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error || !data.user?.id) {
        // First-run bootstrap: if no root admin exists yet, promote this
        // login attempt into creating the root admin. Guarded server-side so
        // it becomes a no-op once any root admin exists.
        if (!urlSlug) {
          try {
            const { bootstrapRootAdmin } = await import("@/lib/rootAdmin.functions");
            const boot: any = await bootstrapRootAdmin({ data: { username: uname, password } });
            if (boot?.ok) {
              const retry = await supabase.auth.signInWithPassword({ email, password });
              if (!retry.error && retry.data.user?.id) {
                // fall through into the normal success path below
                const profile = await loadCoachProfile(retry.data.user.id);
                if (!profile) throw new Error("Bootstrap succeeded but profile missing.");
                const { data: ws } = await supabase
                  .from("workspaces").select("slug,disabled").eq("id", profile.workspace_id).maybeSingle();
                if (!ws) throw new Error("Workspace not found.");
                clearTraineeWs();
                setCoachWs(profile.workspace_id, (ws as any).slug);
                setRootAdmin(true);
                localStorage.setItem(adminOkKey(), "1");
                setAuthed(true);
                return;
              }
            }
          } catch { /* fall through to invalid credentials */ }
        }
        throw new Error("Invalid username or password.");
      }
      const profile = await loadCoachProfile(data.user.id);
      if (!profile) throw new Error("Account has no workspace. Contact your admin.");
      const { data: ws } = await supabase
        .from("workspaces").select("slug,disabled").eq("id", profile.workspace_id).maybeSingle();
      if (!ws) throw new Error("Workspace not found.");
      if ((ws as any).disabled) throw new Error("This workspace has been disabled.");
      if (urlSlug && urlSlug !== (ws as any).slug) throw new Error("This coach account does not own this workspace URL.");
      if (!urlSlug && !profile.is_root_admin) {
        await supabase.auth.signOut().catch(() => {});
        throw new Error("This is the developer's private login link, reach out to the developer to get your login link. Contact dev: MARCO");
      }
      clearTraineeWs();
      setCoachWs(profile.workspace_id, (ws as any).slug);
      setRootAdmin(profile.is_root_admin);
      localStorage.setItem(adminOkKey(), "1");
      setAuthed(true);
    } catch (e: any) {
      setLoginError(e.message || "Invalid username or password.");
    } finally {
      setBusy(false);
    }
  };

  if (!authed) {
    return (
      <div className="min-h-screen flex items-center justify-center app-bg p-4">
        <form onSubmit={handleLogin} method="post" action="#" className="w-full max-w-sm glass-panel p-6 space-y-3">
          <h1 className="text-xl font-bold tracking-tight">Admin Login</h1>
          <input autoComplete="username" placeholder="Username"
            value={loginUsername} onChange={(e) => setLoginUsername(e.target.value)}
            className="w-full rounded-lg glass-chip px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring" />
          <input autoComplete="current-password" type="password" placeholder="Password"
            value={loginPassword} onChange={(e) => setLoginPassword(e.target.value)}
            className="w-full rounded-lg glass-chip px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring" />
          {loginError && <p className="text-sm font-medium text-destructive">{loginError}</p>}
          <button type="submit" disabled={busy}
            className="w-full rounded-lg btn-glossy px-3 py-2 text-sm font-semibold disabled:opacity-50">
            {busy ? "Signing in…" : "Login"}
          </button>
          <Link to="/" className="block text-center text-xs text-muted-foreground underline">Back</Link>
        </form>
      </div>
    );
  }
  return <AdminPanel onLogout={async () => {
    try { const { clearUndoHistory } = await import("@/lib/undo"); clearUndoHistory(); } catch {}
    localStorage.removeItem(adminOkKey());
    await coachSignOut();
    setAuthed(false);
  }} />;
}

type Trainee = any;

function DashboardTab({ country, batchName, onGoToTrainees }: { country: string; batchName: string; onGoToTrainees: () => void }) {
  const [active, setActive] = useState<number | null>(null);
  const [removed, setRemoved] = useState<number | null>(null);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const ws = await getWsId();
      if (!ws) return;
      const [{ count: a }, { count: r }] = await Promise.all([
        supabase.from("trainees").select("id", { count: "exact", head: true }).eq("workspace_id", ws).is("removed_at", null),
        supabase.from("trainees").select("id", { count: "exact", head: true }).eq("workspace_id", ws).not("removed_at", "is", null),
      ]);
      if (cancelled) return;
      setActive(a ?? 0);
      setRemoved(r ?? 0);
    })();
    return () => { cancelled = true; };
  }, []);
  void country;
  return (
    <div className="space-y-5">
      <div className="glass-card p-5">
        <p className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">Current batch</p>
        <p className="mt-1 text-3xl font-bold tracking-tight text-foreground">{batchName || "— no active batch —"}</p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="glass-card p-5">
          <div className="flex items-center gap-2 text-muted-foreground">
            <Users className="h-4 w-4" />
            <p className="text-[11px] font-semibold uppercase tracking-widest">Active trainees</p>
          </div>
          <p className="mt-2 text-4xl font-bold tabular-nums text-emerald-600">{active ?? "—"}</p>
        </div>
        <div className="glass-card p-5">
          <div className="flex items-center gap-2 text-muted-foreground">
            <X className="h-4 w-4" />
            <p className="text-[11px] font-semibold uppercase tracking-widest">Removed trainees</p>
          </div>
          <p className="mt-2 text-4xl font-bold tabular-nums text-red-600">{removed ?? "—"}</p>
        </div>
      </div>
      <div className="glass-card p-5">
        <h2 className="text-lg font-bold inline-flex items-center gap-2"><Upload className="h-4 w-4" /> Import trainees CSV</h2>
        <p className="mt-1 text-sm text-muted-foreground">Trainee import lives on the <b>Trainees</b> tab. Open it to upload a CSV and manage the roster.</p>
        <button onClick={onGoToTrainees}
          className="mt-3 inline-flex items-center gap-1.5 rounded-lg btn-glossy px-3 py-1.5 text-xs font-semibold text-white">
          <Users className="h-3.5 w-3.5" /> Go to Trainees
        </button>
      </div>
    </div>
  );
}



function AdminPanel({ onLogout, embedded }: { onLogout: () => void; embedded?: React.ReactNode }) {
  useHydrateManage();
  const [tab, setTab] = useState<
    | "trainees"
    | "training"
    | "meeting"
    
    | "button-links"
    | "attendance-live"
    | "attendance-report"
    | "scores"
    | "mistakes"
    | "explanations"
    | "tasks"
    | "assignments"
    | "archived"
    | "coaches"
    | "settings-theme"
    | "settings-backup"
  >("trainees");
  const rootAdmin = isRootAdmin();
  const archive = useArchive();
  const inArchive = !!archive;
  const [coachIdentity, setCoachIdentity] = useState<{ key: string; name: string } | null>(null);
  useEffect(() => {
    if (inArchive) return; // no coach identity fetch inside the archive viewer
    (async () => {
      if (rootAdmin) {
        const { data: rootWs } = await supabase.from("workspaces").select("name").eq("is_root", true).maybeSingle();
        const nm = ((rootWs as any)?.name || "ROOT ADMIN").toString().toUpperCase();
        setCoachIdentity({ key: "root", name: nm });
        return;
      }
      const { data } = await supabase.auth.getSession();
      const uid = data.session?.user?.id;
      const stripCoach = (s: string) => s.toUpperCase().replace(/^COACH[\s_-]*/i, "").trim() || s.toUpperCase();
      if (!uid) { setCoachIdentity({ key: `coach-${getCurrentSlug()}`, name: stripCoach(getCurrentSlug()) }); return; }
      const prof = await loadCoachProfile(uid);
      setCoachIdentity({ key: uid, name: stripCoach(prof?.display_name || getCurrentSlug()) });
    })();
  }, [rootAdmin, inArchive]);
  const [country, setCountrySynced] = useSetting<string>("admin_country", "PH");
  const [day, setDaySynced] = useSetting<number>("admin_day", 1);
  const [schedule] = useSetting<ScheduleConfig>("schedule_config", DEFAULT_SCHEDULE);
  const [currentBatchName] = useSetting<string>("current_batch_name", "");
  const coachCountry = schedule.coach_country || country;
  const [recordNow, setRecordNow] = useState(() => nowInCountryReal(coachCountry));
  const restoreFileRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const [backupModal, setBackupModal] = useState<null | { mode: "save" } | { mode: "restore"; file: File }>(null);
  const isEvaluationResultTab = tab === "mistakes";

  useEffect(() => {
    const tick = () => setRecordNow(nowInCountryReal(coachCountry));
    tick();
    const i = setInterval(tick, 30 * 1000);
    return () => clearInterval(i);
  }, [coachCountry]);

  const handleDayChange = (next: number) => {
    if (next === day) return;
    setDaySynced(next);
  };
  void setCountrySynced; void handleDayChange;

  const openTraineePanel = () => {
    const slug = getCurrentSlug();
    const url = rootAdmin || !slug || slug === ROOT_WS_SLUG ? "/" : `/w/${slug}`;
    window.open(url, "_blank", "noopener");
  };

  type GroupItem = {
    id: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    external?: boolean;
    onClick?: () => void;
    children: { id: typeof tab; label: string }[];
  };
  const ALL_GROUPS: GroupItem[] = [
    { id: "checklists", label: "Checklists", icon: ClipboardCheck, external: true, onClick: openTraineePanel, children: [] },
    { id: "trainees", label: "Trainees", icon: Users, children: [
      { id: "trainees", label: "Roster" },
    ]},
    { id: "attendance", label: "Attendance", icon: ClipboardList, children: [
      { id: "attendance-live", label: "Live" },
      { id: "attendance-report", label: "Report" },
    ]},
    { id: "reports", label: "Reports", icon: BarChart3, children: [
      { id: "scores", label: "Scores" },
      { id: "mistakes", label: "Mistakes" },
      { id: "explanations", label: "Trainees explanation" },
    ]},
    { id: "tasks-group", label: "Tasks", icon: ListChecks, children: [
      { id: "tasks", label: "Tasks lists" },
      { id: "assignments", label: "Assignments" },
    ]},
    { id: "training", label: "Training", icon: CalendarClock, children: [
      { id: "training", label: "Schedule" },
      { id: "meeting", label: "Meeting link" },
      
      { id: "button-links", label: "Button links" },
    ]},
    { id: "archived", label: "Archived", icon: Package, children: [
      { id: "archived", label: "Batches" },
    ]},
    ...(rootAdmin ? [{ id: "coaches", label: "Coaches", icon: UserCog, children: [{ id: "coaches" as typeof tab, label: "Coaches" }] } as GroupItem] : []),
    { id: "settings", label: "Settings", icon: SettingsIcon, children: [
      { id: "settings-theme", label: "Appearance" },
      { id: "settings-backup", label: "Save & Restore" },
    ]},
  ];
  const GROUPS = (embedded || inArchive)
    ? ALL_GROUPS.filter((g) => ["trainees", "attendance", "reports"].includes(g.id))
    : ALL_GROUPS;
  const activeGroup = GROUPS.find((g) => g.children.some((c) => c.id === tab)) ?? GROUPS[0];
  const handleGroupClick = (g: GroupItem) => {
    if (g.external) { g.onClick?.(); return; }
    if (g.children[0]) setTab(g.children[0].id);
  };

  const SidebarNav = (
    <aside className="admin-sidebar hidden md:flex md:flex-col md:w-60 shrink-0 bg-card text-foreground border-r border-border/70 sticky top-0 h-screen">
      <div className="flex items-center gap-2.5 px-4 py-5 border-b border-border/60 shrink-0">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/15 ring-1 ring-primary/40">
          <ClipboardCheck className="h-5 w-5 text-primary" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-bold tracking-tight leading-tight">ADMIN PANEL</p>
          {currentBatchName && (
            <p className="text-[10px] uppercase tracking-widest text-muted-foreground leading-tight truncate">
              {currentBatchName}
            </p>
          )}
        </div>
      </div>
      <nav className="flex-1 min-h-0 overflow-y-auto p-2.5">
        {GROUPS.map((g) => {
          const isActive = !g.external && activeGroup.id === g.id;
          const Icon = g.icon;
          if (g.external) {
            return (
              <button key={g.id} onClick={() => handleGroupClick(g)}
                className="w-full flex items-center gap-2.5 px-4 py-2.5 my-2 text-sm font-bold rounded-full bg-primary text-primary-foreground shadow-lg ring-2 ring-primary/40 hover:brightness-110 hover:scale-[1.02] active:scale-95 transition">
                <Icon className="h-4 w-4 shrink-0" />
                <span>{g.label}</span>
              </button>
            );
          }
          return (
            <button key={g.id} onClick={() => handleGroupClick(g)}
              className={`relative w-full flex items-center gap-3 px-3 py-2.5 my-0.5 text-sm rounded-lg transition ${
                isActive
                  ? "bg-primary/10 text-primary font-semibold"
                  : "text-foreground/80 hover:bg-muted hover:text-foreground"
              }`}>
              {isActive && <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-primary" />}
              <Icon className="h-4 w-4 shrink-0" />
              <span>{g.label}</span>
            </button>
          );
        })}
      </nav>
      <div className="border-t border-border/60 p-2.5 shrink-0 space-y-2 bg-card">
        <button onClick={onLogout}
          className="w-full flex items-center gap-3 px-3 py-2.5 text-sm rounded-lg text-foreground/80 hover:bg-muted hover:text-foreground transition">
          <LogOut className="h-4 w-4" /> Log out
        </button>
        <UndoRedoButtons />
      </div>
    </aside>
  );

  const MobileNav = (
    <nav className="md:hidden flex flex-wrap gap-2 px-3 pt-3 pb-2 border-b border-border/60 bg-card/80 backdrop-blur-xl">
      {GROUPS.map((g) => {
        const Icon = g.icon;
        const isActive = !g.external && activeGroup.id === g.id;
        return (
          <button key={g.id} onClick={() => handleGroupClick(g)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide rounded-lg transition ${
              isActive
                ? "bg-primary text-primary-foreground shadow-md"
                : "bg-muted/60 text-foreground hover:bg-muted"
            }`}>
            <Icon className="h-3.5 w-3.5" />
            {g.label}
          </button>
        );
      })}
      <button onClick={onLogout}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide rounded-lg bg-muted/60 text-foreground hover:bg-muted transition">
        <LogOut className="h-3.5 w-3.5" /> Log out
      </button>
    </nav>
  );

  const SubTabs = activeGroup.children.length > 1 ? (
    <nav className="flex flex-wrap gap-2 px-6 py-3 border-b border-border/60 bg-card/40">
      {activeGroup.children.map((c) => {
        const isActive = tab === c.id;
        return (
          <button key={c.id} onClick={() => setTab(c.id)}
            className={`px-4 py-2 text-xs font-semibold uppercase tracking-wide whitespace-nowrap rounded-full border transition shadow-sm ${
              isActive
                ? "bg-primary text-primary-foreground border-primary shadow-md"
                : "bg-card text-foreground border-border hover:bg-muted hover:border-primary/40"
            }`}>
            {c.label}
          </button>
        );
      })}
    </nav>
  ) : null;


  return (
    <div className={inArchive ? "app-bg" : "min-h-screen app-bg"}>
      {embedded ? (
        <header className="sticky top-0 z-30 border-b border-border/60 bg-card/85 backdrop-blur-xl shadow-[0_10px_30px_-18px_rgba(15,23,42,0.35)]">
          {embedded}
        </header>
      ) : null}

      <input ref={restoreFileRef} type="file" accept=".lvbackup,.txt,text/plain" className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) setBackupModal({ mode: "restore", file: f });
          e.currentTarget.value = "";
        }} />

      <div className={embedded ? "flex" : "flex min-h-[calc(100vh-1px)]"}>
        {SidebarNav}
        <div className="flex-1 min-w-0 flex flex-col">
          {MobileNav}
          {SubTabs}
          <main className={inArchive ? "p-3 pb-40" : "mx-auto w-full max-w-7xl p-4 pb-40"}>
            {!inArchive && (
              <div className="mb-3 flex items-center gap-2">
                <div className="ml-auto rounded-lg glass-chip px-2 py-1 text-[11px] font-mono">
                  {recordNow.date} {recordNow.time} ({recordNow.tz})
                </div>
              </div>
            )}
            {!inArchive && (
              <EndOfBatchReminder
                endDate={schedule.end_date}
                today={recordNow.date}
                onArchive={() => setTab("archived")}
              />
            )}
            {tab === "trainees" && <TraineesTab country={coachCountry} day={day} setDay={setDaySynced} />}
            {tab === "scores" && <EvaluationScoreTab country={coachCountry} />}
            {tab === "attendance-live" && (inArchive ? <ArchiveNotIncludedNote what="Attendance" /> : <AttendanceTab />)}
            {tab === "mistakes" && <ReportsTab country={coachCountry} day={day} setDay={setDaySynced} mode="mistakes" />}
            {tab === "explanations" && <ReportsTab country={coachCountry} day={day} setDay={setDaySynced} mode="explanations" />}
            {tab === "attendance-report" && <AttendanceReportTab country={coachCountry} />}
            {tab === "training" && (inArchive ? <ArchiveNotIncludedNote what="Schedule" /> : <ScheduleTab stackInside />)}
            {tab === "meeting" && (inArchive ? <ArchiveNotIncludedNote what="Meeting" /> : <MeetingSetupTab />)}
            {tab === "tasks" && (inArchive ? <ArchiveNotIncludedNote what="Tasks" /> : <ManageTab view="tasks" />)}
            {tab === "assignments" && (inArchive ? <ArchiveNotIncludedNote what="Assignments" /> : <ManageTab view="assignments" />)}
            
            {tab === "button-links" && (inArchive ? <ArchiveNotIncludedNote what="Button links" /> : <ButtonLinksTab />)}
            {tab === "archived" && (inArchive ? <ArchiveNotIncludedNote what="Batches" /> : <BatchesTab country={coachCountry} />)}
            {tab === "coaches" && rootAdmin && (inArchive ? <ArchiveNotIncludedNote what="Coaches" /> : <CoachesTab />)}
            {tab === "settings-theme" && <AppearanceSettingsTab />}
            {tab === "settings-backup" && (inArchive ? <ArchiveNotIncludedNote what="Save & Restore" /> : (
              <BackupSettingsTab
                onSave={() => setBackupModal({ mode: "save" })}
                onPickRestore={() => restoreFileRef.current?.click()}
              />
            ))}
          </main>
        </div>
      </div>

      {!inArchive && backupModal && (
        <BackupModal
          mode={backupModal.mode}
          file={backupModal.mode === "restore" ? backupModal.file : null}
          onClose={() => setBackupModal(null)}
        />
      )}

      {!inArchive && <ChatWidget isAdmin />}
      {!inArchive && coachIdentity && (
        <CoachChatWidget
          senderKey={coachIdentity.key}
          senderName={coachIdentity.name}
          isRoot={rootAdmin}
        />
      )}
    </div>
  );
}

// -------------------- Meeting & Attendance setup --------------------

function MeetingSetupTab() {
  const [links, setLinks] = useSetting<MeetingLinks>(MEETING_LINKS_KEY, {});
  const [videos, setVideos] = useSetting<DayVideos>(DAY_VIDEOS_KEY, {});
  const [, setWindows] = useSetting<AttendanceWindows>(ATTENDANCE_WINDOWS_KEY, DEFAULT_WINDOWS);
  
  const [schedule] = useSetting<ScheduleConfig>("schedule_config", DEFAULT_SCHEDULE);
  const [draft, setDraft] = useState<MeetingLinks>(links || {});
  const [videoDraft, setVideoDraft] = useState<DayVideos>(videos || {});
  const [modeDraft, setModeDraft] = useState<Record<number, "meeting" | "video">>(() => {
    const out: Record<number, "meeting" | "video"> = {};
    Object.keys(videos || {}).forEach((k) => {
      if ((videos as any)[k]) out[Number(k)] = "video";
    });
    return out;
  });
  const [saved, setSaved] = useState(false);
  const [dayCount, setDayCount] = useState<number>(() => {
    const keys = Object.keys(links || {}).map(Number).filter((n) => !isNaN(n));
    return Math.max(6, ...(keys.length ? keys : [6]));
  });
  useEffect(() => { setDraft(links || {}); }, [links]);
  useEffect(() => {
    setVideoDraft(videos || {});
    setModeDraft((prev) => {
      const out = { ...prev };
      Object.keys(videos || {}).forEach((k) => {
        if ((videos as any)[k]) out[Number(k)] = "video";
      });
      return out;
    });
  }, [videos]);
  
  useEffect(() => {
    const keys = Object.keys(links || {}).map(Number).filter((n) => !isNaN(n));
    if (keys.length) setDayCount((prev) => Math.max(prev, ...keys));
  }, [links]);
  // Fixed policy: 1h on-time + 1h late. Force-persist so legacy 60/30 saves are
  // migrated the moment a coach opens this tab, keeping trainee + admin in sync.
  useEffect(() => {
    // Only write when different (avoids a re-render/write on every mount).
    // Note: setWindows already handles idempotency at the DB layer, but this
    // avoids the unnecessary round-trip.
    // We can't read the current cached value from useSetting's tuple here
    // without breaking the destructure, so we still call setWindows but with
    // a defensive comparison inside a guarded IIFE.
    (async () => {
      try {
        const { getSetting } = await import("@/lib/settings");
        const cur = await getSetting<AttendanceWindows>(ATTENDANCE_WINDOWS_KEY);
        if (!cur || cur.onTimeMin !== DEFAULT_WINDOWS.onTimeMin || cur.lateMin !== DEFAULT_WINDOWS.lateMin) {
          setWindows(DEFAULT_WINDOWS);
        }
      } catch { setWindows(DEFAULT_WINDOWS); }
    })();
  }, []);

  // Derive example on-time/late/absent windows from TODAY's trainee start
  // time (based on the schedule start date and trainee country timezone).
  // Falls back to Day 1 / earliest configured day before the batch starts.
  const { exampleDay, exampleStart } = (() => {
    const t = schedule?.trainee_times || {};
    const keys = Object.keys(t).map(Number).filter((n) => !isNaN(n)).sort((a, b) => a - b);
    const tz = countryByCode(schedule?.trainee_country || "PH")?.tz || null;
    const today = computeTrainingDay(schedule?.start_date || null, tz);
    const totalDays = schedule?.trainee_days || (keys.length ? Math.max(...keys) : 6);
    let day = 1;
    if (today && today >= 1 && today <= totalDays) day = today;
    else if (keys.length) day = keys[0];
    const start = t[day] || (keys.length ? t[keys[0]] : "09:00") || "09:00";
    return { exampleDay: day, exampleStart: start };
  })();
  const addMinutes = (hhmm: string, mins: number) => {
    const [h, m] = hhmm.split(":").map(Number);
    const total = ((h || 0) * 60 + (m || 0) + mins) % (24 * 60);
    const nh = Math.floor(total / 60);
    const nm = total % 60;
    return `${String(nh).padStart(2, "0")}:${String(nm).padStart(2, "0")}`;
  };
  const onTimeEnd = addMinutes(exampleStart, 60);
  const lateEnd = addMinutes(exampleStart, 120);

  // Group scheduled days by their start time so we render one hint block
  // per unique schedule, tagged with the day(s) it applies to.
  const attendanceHintGroups = (() => {
    const t = schedule?.trainee_times || {};
    const totalDays = schedule?.trainee_days || 6;
    const groups = new Map<string, number[]>();
    for (let d = 1; d <= totalDays; d++) {
      const start = (t as any)[d];
      if (!start) continue;
      const list = groups.get(start) || [];
      list.push(d);
      groups.set(start, list);
    }
    if (groups.size === 0) groups.set(exampleStart, [exampleDay]);
    return Array.from(groups.entries())
      .map(([start, days]) => ({ start, days: days.sort((a, b) => a - b) }))
      .sort((a, b) => a.days[0] - b.days[0]);
  })();
  const formatDayList = (days: number[]) => {
    if (days.length === 1) return `Day ${days[0]}`;
    if (days.length === 2) return `Day ${days[0]} & ${days[1]}`;
    return `Days ${days.slice(0, -1).join(", ")} & ${days[days.length - 1]}`;
  };

  const save = async () => {
    // Persist links & videos consistently with the per-row mode. When a day
    // is switched to "video" the meeting link is cleared, and vice-versa —
    // the two are mutually exclusive per day.
    const finalLinks: MeetingLinks = {};
    const finalVideos: DayVideos = {};
    const warnings: string[] = [];
    for (let d = 1; d <= dayCount; d++) {
      // Prefer whichever draft actually has a URL typed in. Fall back to the
      // explicit mode toggle when both are empty. This prevents the classic
      // "I typed a video URL but clicked Save and nothing happened" bug that
      // used to occur when the URL ended up in the opposite draft bucket.
      const linkTyped = (draft[d] || "").trim();
      const videoTyped = (videoDraft[d] || "").trim();
      const explicitMode = modeDraft[d];
      let mode: "video" | "meeting";
      if (videoTyped && !linkTyped) mode = "video";
      else if (linkTyped && !videoTyped) mode = "meeting";
      else if (videoTyped && linkTyped) mode = explicitMode || "video";
      else mode = explicitMode || "meeting";

      if (mode === "video" && videoTyped) {
        // Double-check the URL actually looks like a video file — if it
        // looks like a meeting URL we refuse to save it as a video and warn.
        const kind = detectLinkKind(videoTyped);
        if (kind === "meeting") {
          warnings.push(`Day ${d}: that looks like a meeting link, not a video. Not saved as video.`);
        } else {
          finalVideos[d] = videoTyped;
        }
      } else if (mode === "meeting" && linkTyped) {
        const kind = detectLinkKind(linkTyped);
        if (kind === "video") {
          // User pasted a Drive URL into the meeting field — save it as a
          // video instead of losing it.
          finalVideos[d] = linkTyped;
        } else {
          finalLinks[d] = linkTyped;
        }
      }
    }
    await setLinks(finalLinks);
    await setVideos(finalVideos);
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
    if (warnings.length) alert(warnings.join("\n"));
  };

  return (
    <div className="space-y-4">
      <div className="glass-card p-4 shadow-sm space-y-3">
        <h2 className="text-3xl font-extrabold tracking-tight">Meeting links</h2>
        <p className="text-xs text-muted-foreground -mt-1">
          Opened after attendance. Leave a day blank to let trainees go straight to the checklists (no meeting prompt).
        </p>
      </div>


      <div className="glass-card p-5 shadow-sm flex flex-col gap-3 h-full">
        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 min-h-[48px]">
          <h2 className="text-3xl font-extrabold tracking-tight">Per-day links</h2>
          <button onClick={save} className="justify-self-end rounded-lg bg-primary px-4 h-11 text-sm font-semibold text-primary-foreground inline-flex items-center gap-2 shadow-sm hover:opacity-90 transition">
            <Save className="h-4 w-4" /> {saved ? "Saved ✓" : "Save meeting links"}
          </button>
        </div>
        <div className="flex items-center justify-end gap-1 h-7">
          <button
            onClick={() => setDayCount((n) => Math.max(1, n - 1))}
            disabled={dayCount <= 1}
            aria-label="Remove day"
            className="rounded border bg-background px-2 py-0.5 text-xs disabled:opacity-40"
          >− day</button>
          <span className="text-xs font-mono px-2">{dayCount} days</span>
          <button
            onClick={() => setDayCount((n) => Math.min(30, n + 1))}
            aria-label="Add day"
            className="rounded border bg-background px-2 py-0.5 text-xs"
          >+ day</button>
        </div>
        <div className="space-y-1.5">
          {Array.from({ length: dayCount }, (_, i) => i + 1).map((d) => (
            (() => {
              const mode: "meeting" | "video" =
                modeDraft[d] || (videoDraft[d] ? "video" : "meeting");
              return (
                <div key={d} className="flex items-center gap-2 rounded border bg-background pl-3 pr-2 min-h-11 py-1.5 flex-wrap">
                  <span className="font-mono text-sm font-semibold shrink-0 w-12">DAY {d}</span>
                  <div className="inline-flex rounded-md border overflow-hidden text-[11px] font-semibold">
                    <button
                      type="button"
                      onClick={() => {
                        // Carry any URL the coach typed into the video field
                        // over to the meeting field so switching modes never
                        // silently loses their input.
                        const carry = (videoDraft[d] || "").trim();
                        if (carry && !draft[d]) setDraft({ ...draft, [d]: carry });
                        setModeDraft({ ...modeDraft, [d]: "meeting" });
                      }}
                      className={`px-2 py-1 ${mode === "meeting" ? "bg-primary text-primary-foreground" : "bg-background text-muted-foreground"}`}
                    >Meeting</button>
                    <button
                      type="button"
                      onClick={() => {
                        const carry = (draft[d] || "").trim();
                        if (carry && !videoDraft[d]) setVideoDraft({ ...videoDraft, [d]: carry });
                        setModeDraft({ ...modeDraft, [d]: "video" });
                      }}
                      className={`px-2 py-1 border-l ${mode === "video" ? "bg-primary text-primary-foreground" : "bg-background text-muted-foreground"}`}
                    >Video</button>
                  </div>
                  {mode === "meeting" ? (
                    <input
                      value={draft[d] || ""}
                      onChange={(e) => {
                        const v = e.target.value;
                        setDraft({ ...draft, [d]: v });
                        // Auto-flip mode when the pasted URL clearly is a
                        // video (Google Drive). Move it into the video draft
                        // and clear the meeting draft so save() picks it up.
                        if (detectLinkKind(v) === "video") {
                          setVideoDraft({ ...videoDraft, [d]: v });
                          setDraft({ ...draft, [d]: "" });
                          setModeDraft({ ...modeDraft, [d]: "video" });
                        }
                      }}
                      placeholder="https://meet.google.com/... (leave blank for no meeting)"
                      className="flex-1 min-w-0 bg-transparent outline-none text-sm font-mono px-2 py-1 placeholder:text-muted-foreground/50"
                    />
                  ) : (
                    <input
                      value={videoDraft[d] || ""}
                      onChange={(e) => {
                        const v = e.target.value;
                        setVideoDraft({ ...videoDraft, [d]: v });
                        if (detectLinkKind(v) === "meeting") {
                          setDraft({ ...draft, [d]: v });
                          setVideoDraft({ ...videoDraft, [d]: "" });
                          setModeDraft({ ...modeDraft, [d]: "meeting" });
                        }
                      }}
                      placeholder="https://drive.google.com/file/d/…  (share must be Anyone with the link)"
                      className="flex-1 min-w-0 bg-transparent outline-none text-sm font-mono px-2 py-1 placeholder:text-muted-foreground/50"
                    />
                  )}
                </div>
              );
            })()
          ))}
        </div>
      </div>

      <div className="glass-card p-4 shadow-sm space-y-3">
        <h2 className="text-3xl font-extrabold tracking-tight">Attendance windows</h2>
        <p className="text-xs text-muted-foreground -mt-1">
          Fixed policy — measured from the trainee's scheduled start time. Times below are shown in the trainee timezone. One block per distinct daily schedule.
        </p>
        <div className="space-y-3">
          {attendanceHintGroups.map(({ start, days }) => {
            const oEnd = addMinutes(start, 60);
            const lEnd = addMinutes(start, 120);
            return (
              <div key={`${start}-${days.join(",")}`} className="rounded-xl border border-white/10 bg-white/[0.02] p-3 space-y-2">
                <div className="flex flex-wrap items-baseline gap-2">
                  <span className="inline-flex items-center rounded-md bg-sapphire-600/20 text-sapphire-200 border border-sapphire-400/30 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide">
                    {formatDayList(days)}
                  </span>
                  <span className="text-xs text-muted-foreground">Start {formatTime12(start)}</span>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-lg border border-emerald-300/60 bg-emerald-50/60 p-3">
                    <div className="text-[11px] uppercase font-bold tracking-wide text-emerald-700">On-time</div>
                    <div className="text-xl font-extrabold text-emerald-900 leading-tight">
                      {formatTime12(start)} – {formatTime12(oEnd)}
                    </div>
                    <div className="text-[10px] text-emerald-800/80 mt-1 leading-snug">
                      Trainee taps once → recorded <b>Present</b> and meeting link opens.
                    </div>
                  </div>
                  <div className="rounded-lg border border-amber-300/60 bg-amber-50/60 p-3">
                    <div className="text-[11px] uppercase font-bold tracking-wide text-amber-700">Late</div>
                    <div className="text-xl font-extrabold text-amber-900 leading-tight">
                      {formatTime12(oEnd)} – {formatTime12(lEnd)}
                    </div>
                    <div className="text-[10px] text-amber-800/80 mt-1 leading-snug">
                      Must type a <i>reason</i> before button unlocks. Saved as <b>Late</b>.
                    </div>
                  </div>
                  <div className="rounded-lg border border-rose-300/60 bg-rose-50/60 p-3">
                    <div className="text-[11px] uppercase font-bold tracking-wide text-rose-700">Absent</div>
                    <div className="text-xl font-extrabold text-rose-900 leading-tight">
                      {formatTime12(lEnd)} – onwards
                    </div>
                    <div className="text-[10px] text-rose-800/80 mt-1 leading-snug">
                      Must explain before submitting. Saved as <b>Absent</b> and checklists stay locked.
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-2 rounded-xl border border-sapphire-200/70 bg-gradient-to-br from-sapphire-50/60 to-white p-4 space-y-3 text-[12px] leading-relaxed">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-sapphire-600 text-white text-[11px] font-bold">i</span>
            <h3 className="text-sm font-bold text-sapphire-900 tracking-wide uppercase">How the timestamp rules work</h3>
          </div>

          <p className="text-muted-foreground">
            Every trainee has a scheduled <b>start time</b> for the day (set in the Training Schedule, in their own country timezone).
            The system follows that start time exactly, with fixed 1-hour windows:
          </p>

          <ul className="space-y-1.5 pl-1">
            <li className="flex gap-2">
              <span className="mt-1 h-2 w-2 rounded-full bg-sky-500 shrink-0" />
              <span><b className="text-sky-700">TOO EARLY</b> — before the scheduled start time. The <i>Record attendance</i> button is disabled; trainee cannot check in yet.</span>
            </li>
            <li className="flex gap-2">
              <span className="mt-1 h-2 w-2 rounded-full bg-emerald-500 shrink-0" />
              <span><b className="text-emerald-700">ON-TIME ATTENDEE</b> — trainee who clicks <i>Record attendance</i> during the on-time window (start time to <b>+1 hour</b>, e.g. 9 AM–10 AM). One click opens the day's meeting link and marks them Present <i>only if</i> a valid login screenshot was already uploaded before start time. Without that screenshot they stay flagged and will be moved to <b>ABSENT</b> if it never arrives.</span>
            </li>
          <li className="flex gap-2">
            <span className="mt-1 h-2 w-2 rounded-full bg-sapphire-500 shrink-0" />
            <span><b className="text-sapphire-700">LOGIN SCREENSHOT REQUIRED</b> — clicking <i>Record attendance</i> is <b>not</b> enough on its own. To be counted as truly <b>Present</b>, the trainee must upload their login screenshot <b>before their scheduled start time</b> (during the TOO EARLY window). If no valid screenshot is uploaded by start time, the click records the timestamp but the trainee is flagged, and if the screenshot never comes in they are marked <b>ABSENT</b>.</span>
          </li>
            <li className="flex gap-2">
              <span className="mt-1 h-2 w-2 rounded-full bg-amber-500 shrink-0" />
              <span><b className="text-amber-700">LATE ATTENDEE</b> — trainee who clicks <i>Record attendance</i> during the late window (<b>+1h to +2h</b> after start, e.g. 10 AM–11 AM). They must type a <i>reason</i> before the button unlocks; saved as Late with that reason. They can still see their checklists, but they <b>also</b> need a valid login screenshot uploaded before start time to be counted as present-with-late-arrival. No screenshot → they stay flagged and roll over to <b>ABSENT</b>.</span>
            </li>
            <li className="flex gap-2">
              <span className="mt-1 h-2 w-2 rounded-full bg-rose-500 shrink-0" />
              <span><b className="text-rose-700">ABSENT</b> — <b>2+ hours</b> after start (e.g. 11 AM onwards). Trainee is blocked at the login screen for the day and cannot access checklists. They must type an explanation before submitting.
                <span className="block mt-1"><b>Grace window (first 30 min, e.g. 11:00–11:30):</b> button says <b>SUBMIT AND CHECK IF MEETING IS STILL OPEN</b> — opens the meeting link in case the coach is still on the call.</span>
                <span className="block mt-1"><b>After 30 min (11:30 onwards):</b> button says <b>SUBMIT AND MESSAGE COACH</b> — opens the coach's Telegram (@MLOR3NZO) instead of the meeting.</span>
              </span>
            </li>
          </ul>

          <div className="pt-2 border-t border-sapphire-100">
            <h4 className="text-xs font-bold text-sapphire-900 mb-1.5">Exact prompts the trainee sees</h4>
            <ul className="space-y-2 text-muted-foreground">
              <li>
                <b className="text-emerald-700">ON-TIME:</b> “Attendance recorded, please attend the meeting now.”
                <span className="block text-[11px] italic">Button: <b>GO TO MEETING</b> — opens the day's meeting link (or the fallback) in a new tab.</span>
              </li>
              <li>
                <b className="text-amber-700">LATE:</b> “You are 1 hour late, please explain why you are late.”
                <span className="block text-[11px] italic">Message box: <i>Tell your valid reason why you are late</i>. Button: <b>SUBMIT AND GO TO MEETING</b> — disabled until the reason is filled in.</span>
                <span className="block text-[11px] italic">After submitting, a persistent banner “⚠️ DO NOT BE LATE AGAIN…” shows on their dashboard for the rest of the day.</span>
              </li>
              <li>
                <b className="text-rose-700">ABSENT:</b> “You are 2 hours late and considered absent. Attending on-time is mandatory. You can explain why you are late — you are still recorded as absent unless your coach decides to let you in.”
                <span className="block text-[11px] italic">Message box required. Button label switches based on how late they are:</span>
                <span className="block text-[11px] italic pl-3">• <b>Within 30 min of the absent threshold</b> → <b>SUBMIT AND CHECK IF MEETING IS STILL OPEN</b> (opens the day's meeting link).</span>
                <span className="block text-[11px] italic pl-3">• <b>After 30 min</b> → <b>SUBMIT AND MESSAGE COACH</b> (opens https://t.me/MLOR3NZO).</span>
                <span className="block text-[11px] italic">Trying to log in again the same day shows a <b>LOGIN BLOCKED</b> modal — no unlock option; checklists stay locked all day.</span>
              </li>
            </ul>
          </div>

          <div className="pt-2 border-t border-sapphire-100">
            <h4 className="text-xs font-bold text-sapphire-900 mb-1.5">Coach edits &amp; history</h4>
            <ul className="space-y-1.5 text-muted-foreground text-[11.5px]">
              <li>Editing a <b className="text-amber-700">Late</b> record to Present or Absent does <b>not</b> erase its history — the original late entry and reason stay preserved as a <b>“was late”</b> tag, but the trainee moves to the status you chose.</li>
              <li>Attendance status is set by the system based on the trainee's own country timezone. A trainee's country override (Trainees tab) wins; otherwise the workspace default from <b>Setup → Schedule &amp; Meeting → Trainees</b> is used.</li>
              <li>The time simulator on the login page auto-resets every time you log out, so spoofed times never accidentally persist into real attendance records.</li>
            </ul>
          </div>

          <p className="text-[11px] text-muted-foreground italic">
            All times are calculated in each trainee's own country timezone, so the same rules apply fairly across regions.
          </p>
        </div>
      </div>
    </div>
  );
}

// -------------------- Video Control tab --------------------
// Coach-editable Telegram (or other) links used by the trainee panel's
// "SEND …" buttons that replaced the screenshot upload flows.
export const BUTTON_LINK_LOGIN_KEY = "button_link_login_gc";
export const BUTTON_LINK_TASK_KEY = "button_link_task_screenshot";

function ButtonLinksTab() {
  const [loginLink, setLoginLink] = useSetting<string>(BUTTON_LINK_LOGIN_KEY, "");
  const [taskLink, setTaskLink] = useSetting<string>(BUTTON_LINK_TASK_KEY, "");
  const [draftLogin, setDraftLogin] = useState(loginLink || "");
  const [draftTask, setDraftTask] = useState(taskLink || "");
  const [savedTick, setSavedTick] = useState<null | "login" | "task">(null);
  useEffect(() => { setDraftLogin(loginLink || ""); }, [loginLink]);
  useEffect(() => { setDraftTask(taskLink || ""); }, [taskLink]);

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h2 className="text-2xl font-extrabold tracking-tight">Button links</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Trainees no longer upload screenshots. These buttons send them to your Telegram (or any URL you paste here) instead.
        </p>
      </div>

      <div className="glass-card p-4 space-y-3">
        <label className="block text-sm font-bold uppercase tracking-wide">SEND MY LOGIN SCREENSHOT IN THE GC</label>
        <p className="text-xs text-muted-foreground">Shown below the trainee's TU login credentials.</p>
        <input
          value={draftLogin}
          onChange={(e) => setDraftLogin(e.target.value)}
          placeholder="https://t.me/…"
          className="w-full rounded-md border border-white/60 bg-white/60 px-3 py-2 text-sm"
        />
        <button
          onClick={async () => { await setLoginLink(draftLogin.trim()); setSavedTick("login"); setTimeout(() => setSavedTick(null), 1500); }}
          className="btn-glossy rounded-md px-4 py-1.5 text-sm font-extrabold uppercase tracking-wide"
        >Save</button>
        {savedTick === "login" && <span className="ml-2 text-xs text-emerald-700 font-semibold">✓ Saved</span>}
      </div>

      <div className="glass-card p-4 space-y-3">
        <label className="block text-sm font-bold uppercase tracking-wide">SEND THE SCREENSHOT TO COACH</label>
        <p className="text-xs text-muted-foreground">Shown on every checklist task that used to require a screenshot upload.</p>
        <input
          value={draftTask}
          onChange={(e) => setDraftTask(e.target.value)}
          placeholder="https://t.me/…"
          className="w-full rounded-md border border-white/60 bg-white/60 px-3 py-2 text-sm"
        />
        <button
          onClick={async () => { await setTaskLink(draftTask.trim()); setSavedTick("task"); setTimeout(() => setSavedTick(null), 1500); }}
          className="btn-glossy rounded-md px-4 py-1.5 text-sm font-extrabold uppercase tracking-wide"
        >Save</button>
        {savedTick === "task" && <span className="ml-2 text-xs text-emerald-700 font-semibold">✓ Saved</span>}
      </div>
    </div>
  );
}

// Coach-only page for controlling the synchronized video watch-party:
// play/pause/seek, delete comments, and finish the video (hides it from
// every trainee's dashboard).
function VideoControlTab() {
  const [videos] = useSetting<DayVideos>(DAY_VIDEOS_KEY, {});
  const days = Object.keys(videos || {})
    .map((k) => Number(k))
    .filter((d) => !!(videos as any)[d])
    .sort((a, b) => a - b);
  if (days.length === 0) {
    return (
      <div className="glass-card p-6 text-sm text-muted-foreground">
        No videos are set. Go to <b>Schedule & Meeting</b> and assign a Google Drive video to a day.
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <div className="glass-card p-4 shadow-sm space-y-2">
        <h2 className="text-3xl font-extrabold tracking-tight">Video Control</h2>
        <p className="text-xs text-muted-foreground">
          Play, pause, rewind or forward the video for every trainee at once. Delete comments and mark the video finished to remove the player from all trainee dashboards.
        </p>
      </div>
      <div className="space-y-4">
        {days.map((d) => (
          <VideoWatchParty
            key={d}
            videoUrl={(videos as any)[d]}
            day={d}
            authorName="Coach"
            authorRole="coach"
            mode="coach"
            title={`Day ${d} — Video Control`}
          />
        ))}
      </div>
    </div>
  );
}

// -------------------- Attendance viewer --------------------

function AttendanceTab() {
  const [rows, setRows] = useState<AttendanceRow[]>([]);
  const [logs, setLogs] = useState<AttendanceLogRow[]>([]);
  const [trainees, setTrainees] = useState<{ id: string; full_name: string; source_id: string | null; country: string | null; removed_at?: string | null; removal_reason?: string | null; created_at?: string | null }[]>([]);
  const [busy, setBusy] = useState(true);
  const [editing, setEditing] = useState<AttendanceRow | null>(null);
  const [reviewing, setReviewing] = useState<AttendanceRow | null>(null);
  const [viewingScreenshots, setViewingScreenshots] = useState<AttendanceRow | null>(null);
  const [checking, setChecking] = useState<AttendanceRow | null>(null);
  const [zoomImg, setZoomImg] = useState<string | null>(null);
  const resolveEarlyRow = (latest: AttendanceLogRow, rows: AttendanceRow[]): AttendanceRow => {
    const existing = rows.find((r) => r.trainee_id === latest.trainee_id && r.date === latest.date);
    if (existing) return existing;
    return {
      id: `synthetic:${latest.trainee_id}:${latest.date}`,
      workspace_id: getWsId(),
      trainee_id: latest.trainee_id!,
      date: latest.date,
      day_number: latest.day_number ?? null,
      status: "absent" as AttendanceStatus,
      checked_in_at: latest.attempted_at,
      reason: null,
      coach_override: false,
      meeting_link_used: null,
      snapshot_full_name: latest.snapshot_full_name ?? null,
      snapshot_email: latest.snapshot_email ?? null,
      snapshot_country: latest.snapshot_country ?? null,
    } as any;
  };
  // "Today" is computed in the coach's country timezone (not the browser),
  // so synthetic-absent rows appear on the right date when the coach's
  // laptop timezone differs from the workspace country.
  const [schedulePreload] = useSetting<ScheduleConfig>("schedule_config", DEFAULT_SCHEDULE);
  const coachTz = countryByCode(schedulePreload?.coach_country || "PH")?.tz || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const todayIso = () => {
    return localDateStringInTz(new Date(), coachTz);
  };
  const [filterDate, setFilterDate] = useState<string>(todayIso());
  const [sort, setSort] = useState<"time_desc" | "time_asc" | "name">("time_desc");
  const schedule = schedulePreload;
  const [windows] = useSetting<AttendanceWindows>(ATTENDANCE_WINDOWS_KEY, DEFAULT_WINDOWS);
  const [reloadTick, setReloadTick] = useState(0);
  const [statusFilter, setStatusFilter] = useState<
    "on_time_attendee" | "present" | "late_attendee" | "absent" | "too_early" | "logs" | "approval"
  >("on_time_attendee");
  // Mirror of the Attendance Report's manual coach-filled buckets so the
  // same "(Left GC)" / "(Rebatch)" / "(Quit)" / "(Violation)" tag shown
  // beside a trainee's name in the report also appears next to their name
  // here in the daily Attendance list.
  const [manualBuckets] = useSetting<Record<string, Record<string, string[]>>>(
    "attendance_report_manual",
    {},
  );
  const [manualOverrides] = useSetting<
    Record<string, Record<string, { add: string[]; remove: string[] }>>
  >("attendance_report_overrides", {});
  const MANUAL_TAG_MAP: Array<[string, string]> = [
    ["QUIT", "Quit"],
    ["LEFT THE GC", "Left GC"],
    ["REMOVED (Violation)", "Violation"],
    ["REQUESTS TO REBATCH", "Rebatch"],
  ];
  const manualTagsOf = (traineeId: string, day: number | null | undefined): string[] => {
    if (!day) return [];
    const dayKey = String(day);
    const tags: string[] = [];
    for (const [bucket, short] of MANUAL_TAG_MAP) {
      const base = manualBuckets?.[dayKey]?.[bucket] || [];
      const o = manualOverrides?.[dayKey]?.[bucket] || { add: [], remove: [] };
      const rem = new Set(o.remove || []);
      const inBase = base.includes(traineeId) && !rem.has(traineeId);
      const inAdd = (o.add || []).includes(traineeId);
      if (inBase || inAdd) tags.push(short);
    }
    return tags;
  };

  useEffect(() => {
    let alive = true;
    (async () => {
      const ws = getWsId();
      const [a, t, el] = await Promise.all([
        supabase.from("attendance").select("*").eq("workspace_id", ws).order("date", { ascending: false }).order("checked_in_at", { ascending: false }),
        supabase.from("trainees").select("id, full_name, source_id, country, removed_at, removal_reason, created_at").eq("workspace_id", ws),
        supabase.from("attendance_logs").select("*").eq("workspace_id", ws).order("attempted_at", { ascending: false }).limit(5000),
      ]);
      if (!alive) return;
      setRows((a.data as AttendanceRow[]) || []);
      setTrainees(((t.data as any[]) || []));
      setLogs((el.data as AttendanceLogRow[]) || []);
      setBusy(false);
    })();
    const ws = getWsId();
    const ch = supabase
      .channel(`attendance-admin:${ws}:${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "attendance", filter: `workspace_id=eq.${ws}` }, (payload: any) => {
        setRows((prev) => {
          if (payload.eventType === "DELETE") return prev.filter((r) => r.id !== payload.old.id);
          const row = payload.new as AttendanceRow;
          const idx = prev.findIndex((r) => r.id === row.id);
          if (idx === -1) return [row, ...prev];
          const next = prev.slice(); next[idx] = row; return next;
        });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "attendance_logs", filter: `workspace_id=eq.${ws}` }, (payload: any) => {
        setLogs((prev) => {
          if (payload.eventType === "DELETE") return prev.filter((r) => r.id !== payload.old.id);
          const row = payload.new as AttendanceLogRow;
          const idx = prev.findIndex((r) => r.id === row.id);
          if (idx === -1) return [row, ...prev];
          const next = prev.slice(); next[idx] = row; return next;
        });
      })
      .subscribe();
    return () => { alive = false; supabase.removeChannel(ch); };
  }, [reloadTick, schedule?.start_date]);

  // Do not auto-convert checked-in on-time/late attendees to absent. Missing
  // login screenshots can keep checklist work gated, but meeting attendance
  // must remain Present/Late once they checked in during the valid window.
  const autoAbsentedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!schedule) return;
    const ws = getWsId();
    const candidates = rows.filter((r) => !autoAbsentedRef.current.has(r.id) && shouldAutoAbsent(r));
    if (candidates.length === 0) return;
    (async () => {
      for (const r of candidates) {
        autoAbsentedRef.current.add(r.id);
        const patch: any = {
          status: "absent",
          auto_absent_reason: "no_screenshot",
        };
        if (!(r as any).original_status && r.status !== "absent") {
          patch.original_status = r.status;
          patch.original_reason = r.reason ?? null;
        }
        try {
          await supabase.from("attendance").update(patch).eq("id", r.id).eq("workspace_id", ws);
          setRows((prev) => prev.map((x) => (x.id === r.id ? ({ ...x, ...patch } as any) : x)));
        } catch { /* non-fatal */ }
      }
    })();
  }, [rows, schedule]);

  const traineeOf = (id: string) => trainees.find((t) => t.id === id);
  const snapshotNameOf = (id: string) => {
    const r = rows.find((r) => r.trainee_id === id && r.snapshot_full_name);
    return r?.snapshot_full_name || "";
  };
  const nameOf = (id: string) => traineeOf(id)?.full_name || snapshotNameOf(id) || "—";
  const sourceOf = (id: string) => traineeOf(id)?.source_id || "";
  const isRemoved = (id: string) => !!(traineeOf(id) as any)?.removed_at;
  const removalReasonOf = (id: string) => ((traineeOf(id) as any)?.removal_reason || "").toString().trim();
  // Scan the persisted attendance-report manual buckets (LEFT THE GC, QUIT,
  // REMOVED (Violation), REQUESTS TO REBATCH) across every day for the given
  // trainee. Returns the first matching bucket label, or null.
  const manualBucketLabelOf = (traineeId: string): string | null => {
    const buckets = manualBuckets || {};
    for (const dayKey of Object.keys(buckets)) {
      const perDay = buckets[dayKey] || {};
      for (const bucketKey of ["LEFT THE GC", "REQUESTS TO REBATCH", "REMOVED (Violation)", "QUIT"]) {
        const base = perDay[bucketKey] || [];
        const o = manualOverrides?.[dayKey]?.[bucketKey] || { add: [], remove: [] };
        const rem = new Set(o.remove || []);
        if ((base.includes(traineeId) && !rem.has(traineeId)) || (o.add || []).includes(traineeId)) {
          return bucketKey;
        }
      }
    }
    return null;
  };
  const removedBadge = (id: string) => {
    if (!isRemoved(id)) return null;
    const reason = removalReasonOf(id) || manualBucketLabelOf(id) || "removed";
    return (
      <span
        className="ml-1 inline-block rounded border border-rose-400 bg-rose-50 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-rose-700"
        title="This trainee was removed from the current batch. Their records are kept for reference."
      >
        {reason}
      </span>
    );
  };
  const normalizeCountry = (value: string | null | undefined) => {
    const raw = String(value || "").trim();
    if (!raw) return null;
    const match = COUNTRIES.find((c) => c.code.toLowerCase() === raw.toLowerCase() || c.name.toLowerCase() === raw.toLowerCase());
    return match?.code || raw;
  };
  const countryOf = (r: AttendanceRow) =>
    normalizeCountry(r.snapshot_country || traineeOf(r.trainee_id)?.country || schedule?.trainee_country || null);

  // Raw classification from the stored row: too_early if checked in before
  // the scheduled start, otherwise just the saved status.
  type Kind = "present" | "late" | "absent" | "too_early";
  // Effective tab bucket for the new attendance flow.
  type Bucket = "on_time_attendee" | "present" | "late_attendee" | "absent" | "too_early" | "approval";

  const screenshotState = (r: AttendanceRow): "none" | "pending" | "approved" | "declined" => {
    const a = r as any;
    if (a.login_screenshot_approval === "approved") return "approved";
    if (a.login_screenshot_approval === "declined") return "declined";
    if (a.login_screenshot_pending_approval) return "pending";
    return "none";
  };
  // Wrong-screenshot tag: the trainee had at least one declined screenshot
  // attempt in this row's history. If the current screenshot was approved
  // on the first try (no declines ever recorded), this stays false.
  const wrongScreenshot = (r: AttendanceRow): boolean => {
    const approval = (r as any).login_screenshot_approval as string | null;
    if (approval === "declined") return true;
    const attempts = Array.isArray((r as any).login_screenshot_attempts)
      ? ((r as any).login_screenshot_attempts as any[])
      : [];
    return attempts.some((a) => a && a.approval === "declined");
  };
  // "In approval" means rows still awaiting a coach decision — either
  // pending, or declined (waiting for the trainee to re-upload). Rows
  // only leave the Approval tab once the coach approves them or marks
  // them absent.
  const inApproval = (r: AttendanceRow): boolean => {
    const s = screenshotState(r);
    return s === "pending" || s === "declined";
  };
  // Auto-absent tag: system moved this row to absent because 5h passed with
  // no screenshot uploaded.
  const autoAbsentNoScreenshot = (r: AttendanceRow): boolean =>
    (r as any).auto_absent_reason === "no_screenshot";

  // Human-readable reason for why an absent row is absent — powers the
  // single-line ABSENT list so coaches see per-trainee why-they-are-absent
  // without opening the row.
  const absentReason = (r: AttendanceRow): { label: string; tone: string } | null => {
    if (String(r.id).startsWith("synthetic:")) {
      return { label: "did not check in", tone: "border-slate-500 bg-slate-500 text-white" };
    }
    const a = r as any;
    if (a.auto_absent_reason === "no_screenshot") {
      return { label: "on-time · no screenshot", tone: "border-amber-500 bg-amber-500 text-white" };
    }
    if (a.login_screenshot_approval === "declined") {
      return { label: "screenshot declined", tone: "border-rose-500 bg-rose-500 text-white" };
    }
    if (!r.checked_in_at) {
      return { label: "did not check in", tone: "border-slate-500 bg-slate-500 text-white" };
    }
    // Only claim the coach marked this row absent when we can prove it — i.e.
    // the row carries the explicit coach_override flag set by the edit modal.
    // Otherwise the "absent" state came from a system path (legacy row, auto
    // job, restored backup) and we must NOT blame the coach.
    if (a.coach_override === true) {
      return { label: "coach marked absent", tone: "border-violet-500 bg-violet-500 text-white" };
    }
    return { label: "system marked absent", tone: "border-slate-500 bg-slate-500 text-white" };
  };

  const shouldAutoAbsent = (r: AttendanceRow): boolean => {
    void r;
    return false;
  };
  const hasManualStatusOverride = (r: AttendanceRow): boolean => {
    if ((r as any).coach_override === true) return true;
    // Older coach edits preserved original_status but did not always set
    // coach_override. Treat those saved Present/Late corrections as manual
    // overrides so they do not keep reappearing in Late Attendee.
    return (r.status === "present" || r.status === "late")
      && (r.original_status === "late" || r.original_status === "absent")
      && !autoAbsentNoScreenshot(r);
  };
  const hasApprovedLoginScreenshot = (r: AttendanceRow): boolean => {
    const a = r as any;
    return !!a.login_screenshot_url && a.login_screenshot_approval === "approved";
  };
  const shouldShowOriginalStatusBadge = (r: AttendanceRow): boolean => {
    if (!r.original_status || classify(r) === r.original_status) return false;
    if (r.original_status === "absent" && classify(r) !== "absent" && hasApprovedLoginScreenshot(r)) return false;
    return true;
  };
  const classify = (r: AttendanceRow): Kind => {
    if (r.status === "absent") return "absent";
    // Re-derive present/late/too_early from the CURRENT schedule so that
    // when a coach edits today's start time, existing rows reclassify to
    // match the new window instead of being frozen at their save-time label.
    // Coach manually set this status → trust it, don't re-derive from schedule.
    if (hasManualStatusOverride(r)) return r.status === "late" ? "late" : "present";
    if ((r.status === "present" || r.status === "late") && r.day_number && r.checked_in_at) {
      const scheduled = schedule?.trainee_times?.[r.day_number];
      if (scheduled) {
        const country = countryOf(r);
        const c = country ? countryByCode(country) : null;
        const tz = c?.tz || Intl.DateTimeFormat().resolvedOptions().timeZone;
        const fmt = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false });
        const parts = Object.fromEntries(fmt.formatToParts(new Date(r.checked_in_at)).map((x) => [x.type, x.value]));
        const h = Number(parts.hour === "24" ? "0" : parts.hour);
        const m = Number(parts.minute);
        const checkMin = h * 60 + m;
        const [sh, sm] = scheduled.split(":").map(Number);
        const startMin = (sh || 0) * 60 + (sm || 0);
        // A saved attendance row means the trainee actually checked in.
        // If the schedule was later moved later, don't reclassify them
        // as "too_early" — that bucket is sourced from logs, so the row
        // would vanish from every tab. Treat early check-ins as present.
        if (checkMin < startMin) return "present";

        const onTimeEnd = startMin + (windows?.onTimeMin || 60);
        if (checkMin >= onTimeEnd) return "late";
        return "present";
      }
    }
    if (r.status === "late") return "late";
    return "present";
  };

  // The effective tab bucket for a row under the new attendance rules.
  const bucketOf = (r: AttendanceRow): Bucket => {
    const raw = classify(r);
    if (raw === "too_early") return "too_early";
    // inApproval covers pending/declined screenshots regardless of raw status,
    // so an auto-absent row whose owner later uploads a wrong screenshot
    // (pending coach approval) or gets declined lands in the Approval tab.
    if (inApproval(r)) return "approval";
    const state = screenshotState(r);
    if (raw === "absent") {
      // Auto-absent (no screenshot within 5h) can be "rescued" once the
      // trainee finally uploads a valid screenshot → treat them as a late
      // attendee. Pending/declined already handled above.
      if (autoAbsentNoScreenshot(r) && state === "approved") return "late_attendee";
      return "absent";
    }
    // Checked-in on-time/late attendees stay in their attendance bucket even
    // if their login screenshot is still missing; they are not auto-absent.
    if (raw === "present") {
      if (state === "approved") return "present";
      if (state === "declined") return "absent";
      return "on_time_attendee";
    }
    // raw === "late"
    if (state === "approved") return "present";
    if (state === "declined") return "absent";
    return "late_attendee";
  };

  // Only show rows belonging to trainees who are currently in the active
  // batch (removed_at IS NULL). Rows from a previously-archived batch stay
  // in the DB (records are never deleted) but should not clutter today's
  // Attendance tab.
  const activeTraineeIds = new Set(trainees.map((t) => t.id));
  const filteredRaw = (filterDate ? rows.filter((r) => r.date === filterDate) : rows)
    .filter((r) => activeTraineeIds.has(r.trainee_id));
  const filteredSorted = [...filteredRaw].sort((a, b) => {
    if (sort === "name") return nameOf(a.trainee_id).localeCompare(nameOf(b.trainee_id));
    const at = a.checked_in_at ? new Date(a.checked_in_at).getTime() : 0;
    const bt = b.checked_in_at ? new Date(b.checked_in_at).getTime() : 0;
    return sort === "time_desc" ? bt - at : at - bt;
  });
  const counts = filteredSorted.reduce(
    (acc, r) => {
      const b = bucketOf(r);
      if (b === "too_early") return acc; // sourced from logs, counted below
      acc[b] = (acc[b] || 0) + 1;
      return acc;
    },
    { on_time_attendee: 0, present: 0, late_attendee: 0, absent: 0, approval: 0, too_early: 0 } as Record<Bucket, number>,
  );
  // Too-early bucket = distinct trainees who opened the app before their
  // scheduled start for the selected date.
  const logsForDate = filterDate ? logs.filter((l) => l.date === filterDate) : logs;
  const earlyForDate = logsForDate.filter((l) => l.status === "too_early");
  const earlyByTrainee = new Map<string, AttendanceLogRow[]>();
  for (const l of earlyForDate) {
    const key = l.trainee_id || l.snapshot_email || l.id;
    const list = earlyByTrainee.get(key) || [];
    list.push(l);
    earlyByTrainee.set(key, list);
  }
  counts.too_early = earlyByTrainee.size;
  // Attempts per trainee for the selected date (all statuses).
  const attemptsByTrainee = new Map<string, number>();
  for (const l of logsForDate) {
    // Only real check-in attempts count. Exclude too-early pings (shown in
    // their own tab) and audit rows like "deleted" left behind when a coach
    // removes an attendance record.
    if (l.status === "too_early" || l.status === "deleted") continue;
    const key = l.trainee_id || l.snapshot_email || l.id;
    attemptsByTrainee.set(key, (attemptsByTrainee.get(key) || 0) + 1);
  }
  const attemptsFor = (r: AttendanceRow) => attemptsByTrainee.get(r.trainee_id || (r as any).snapshot_email || "") || 0;
  let filtered = statusFilter === "too_early" || statusFilter === "logs" || statusFilter === "approval"
    ? []
    : filteredSorted.filter((r) => bucketOf(r) === statusFilter);

  // For today's date OR any past date, also surface trainees who never
  // logged in at all (no attendance row yet) as synthetic ABSENT rows so
  // the coach can inspect who is missing without creating an unlock
  // option. This includes removed trainees (e.g. "DID NOT ATTEND THE
  // DAY 1 MEETING") so their historical absence stays visible.
  // The count is always reflected on the ABSENTS card regardless of
  // which tab is active, so coaches immediately see missing trainees.
  let syntheticAbsent: AttendanceRow[] = [];
  if (filterDate <= todayIso()) {
    const attendedIds = new Set(filteredRaw.map((r) => r.trainee_id));
    const missing = trainees.filter((t) => {
      if (attendedIds.has(t.id)) return false;
      const removedAt = (t as any).removed_at as string | null | undefined;
      if (removedAt) {
        const removedDate = String(removedAt).slice(0, 10);
        if (removedDate < filterDate) return false;
      }
      return true;
    });
    const ws = getWsId();
    const tDay = computeTrainingDay(schedule?.start_date || null, schedule?.trainee_country || null);
    syntheticAbsent = missing.map((t) => ({
      id: `synthetic:${t.id}:${filterDate}`,
      workspace_id: ws,
      trainee_id: t.id,
      date: filterDate,
      day_number: tDay,
      status: "absent" as AttendanceStatus,
      checked_in_at: null,
      reason: null,
      coach_override: false,
      meeting_link_used: null,
      snapshot_full_name: t.full_name,
      snapshot_email: null,
      snapshot_country: t.country,
    }));
    counts.absent += syntheticAbsent.length;
    if (statusFilter === "absent") {
      filtered = [...filtered, ...syntheticAbsent];
    }
  }


  const isSynthetic = (r: AttendanceRow) => String(r.id).startsWith("synthetic:");

  const badge = (r: AttendanceRow) => {
    const b = bucketOf(r);
    type Style = { cls: string; label: string };
    let style: Style;
    switch (b) {
      case "on_time_attendee":
      case "present":
        style = { cls: "bg-emerald-100 text-emerald-800 border-emerald-300", label: "on-time" };
        if (b === "present") style = { cls: "bg-emerald-100 text-emerald-800 border-emerald-300", label: "on-time" };
        break;
      case "late_attendee":
        style = { cls: "bg-orange-100 text-orange-800 border-orange-300", label: "late" };
        break;
      case "absent":
        if (isSynthetic(r) || !r.checked_in_at) {
          style = { cls: "bg-slate-200 text-slate-800 border-slate-400", label: "no check in" };
        } else {
          style = { cls: "bg-red-100 text-red-800 border-red-300", label: "absent" };
        }
        break;
      default:
        style = { cls: "bg-red-100 text-red-800 border-red-300", label: "absent" };
        break;
    }
    // Distinguish coach-edited PRESENT from raw on-time attendee.
    if (b === "present") {
      const late = classify(r) === "late";
      style = late
        ? { cls: "bg-orange-100 text-orange-800 border-orange-300", label: "late" }
        : { cls: "bg-emerald-100 text-emerald-800 border-emerald-300", label: "on-time" };
    }
    return <span className={`inline-block rounded border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${style.cls}`}>{style.label}</span>;
  };


  const countryLabel = (r: AttendanceRow) => {
    const code = countryOf(r);
    if (!code) return "—";
    const c = countryByCode(code);
    return c ? `${c.flag} ${c.name}` : code;
  };

  return (
    <div className="space-y-4">
      <div className="glass-panel p-4 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-2">
            <div className="flex flex-col">
              <label className="text-[11px] font-semibold text-muted-foreground">Filter by date</label>
              <ThemedDatePicker value={filterDate} onChange={setFilterDate} size="sm" />
            </div>
            <button onClick={() => setFilterDate(todayIso())}
              className="rounded-md glass-chip px-3 py-1 text-xs font-semibold hover:bg-white/80">Today</button>
            <button onClick={() => setReloadTick((n) => n + 1)}
              className="px-2 py-1 text-xs font-semibold text-sapphire-700 hover:underline">Refresh</button>
          </div>
          <div className="flex flex-col">
            <label className="text-[11px] font-semibold text-muted-foreground">Sort by</label>
            <select value={sort} onChange={(e) => setSort(e.target.value as any)}
              className="rounded-md glass-chip px-2.5 py-1 text-xs">
              <option value="time_desc">Time (newest first)</option>
              <option value="time_asc">Time (oldest first)</option>
              <option value="name">Name (A–Z)</option>
            </select>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-7">
          <StatCard tone="emerald" label="PRESENT" value={counts.present}
            selected={statusFilter === "present"}
            onClick={() => setStatusFilter("present")} />
          <StatCard tone="rose" label="ABSENTS" value={counts.absent}
            selected={statusFilter === "absent"}
            onClick={() => setStatusFilter("absent")} />
          <StatCard tone="sky" label="TOO EARLY" value={counts.too_early}
            selected={statusFilter === "too_early"}
            onClick={() => setStatusFilter("too_early")} />
          <StatCard tone="emerald" label="ON-TIME ATTENDEE" value={counts.on_time_attendee}
            selected={statusFilter === "on_time_attendee"}
            onClick={() => setStatusFilter("on_time_attendee")} />
          <StatCard tone="amber" label="LATE ATTENDEE" value={counts.late_attendee}
            selected={statusFilter === "late_attendee"}
            onClick={() => setStatusFilter("late_attendee")} />
          <StatCard tone="amber" label="APPROVAL" value={filteredSorted.filter((r) => bucketOf(r) === "approval").length}
            selected={statusFilter === "approval"}
            onClick={() => setStatusFilter("approval")} />
          <StatCard tone="indigo" label="LOGS" value="›"
            selected={statusFilter === "logs"}
            onClick={() => setStatusFilter("logs")} />
        </div>
      </div>

      {statusFilter === "logs" ? (
        <AttendanceLogsTab />
      ) : statusFilter === "approval" ? (
        <ApprovalList
          rows={filteredSorted.filter((r) => bucketOf(r) === "approval")}
          nameOf={nameOf}
          sourceOf={sourceOf}
          removedBadge={removedBadge}
          countryLabel={countryLabel}
          countryOf={countryOf}
          onEdit={(row) => setEditing(row)}
          onCheck={(row) => setChecking(row)}
          onDecide={async (row, decision, note) => {
            const ws = getWsId();
            // approved  → truly present, clear decline note.
            // declined  → keep present/late, require re-upload, save note.
            // absent    → mark absent, fully lock the trainee panel.
            const patch: any = { login_screenshot_pending_approval: false };
            if (decision === "approved") {
              patch.login_screenshot_approval = "approved";
              patch.login_screenshot_decline_note = null;
              if (row.status === "absent") patch.status = "present";
            } else if (decision === "declined") {
              patch.login_screenshot_approval = "declined";
              patch.login_screenshot_decline_note = note || null;
              if (row.status === "absent") patch.status = "present";
              // Reset the trainee's failed-attempts counter for the next
              // try by appending a reset marker. History is preserved so
              // the coach still sees Try 1 screenshots grouped.
              const prev = Array.isArray((row as any).login_screenshot_attempts)
                ? (row as any).login_screenshot_attempts
                : [];
              patch.login_screenshot_attempts = [
                ...prev,
                { type: "reset", at: new Date().toISOString() },
              ];
            } else if (decision === "absent") {
              patch.status = "absent";
              patch.login_screenshot_approval = null;
              patch.login_screenshot_decline_note = null;
            }
            await supabase
              .from("attendance")
              .update(patch)
              .eq("id", row.id)
              .eq("workspace_id", ws);
            setRows((prev) => prev.map((r) => (r.id === row.id ? ({ ...r, ...patch } as any) : r)));
            // Journal the coach's decision so the LOGS tab shows exactly
            // who approved / declined / marked absent and what note was left.
            try {
              const { logEvent, getCurrentActor } = await import("@/lib/attendance");
              const actor = await getCurrentActor();
              const evt =
                decision === "approved" ? "coach_approve"
                : decision === "declined" ? "coach_decline"
                : "coach_status_change";
              await logEvent({
                traineeId: row.trainee_id,
                date: row.date,
                day: row.day_number ?? null,
                eventType: evt as any,
                actorType: "coach",
                actorId: actor.id,
                actorName: actor.name,
                status: patch.status ?? row.status,
                reason: decision === "declined" ? (note || null) : null,
                snapshot: {
                  full_name: (row as any).snapshot_full_name,
                  email: (row as any).snapshot_email,
                  country: (row as any).snapshot_country,
                },
                details: {
                  decision,
                  note: note || null,
                  previous_status: row.status,
                  new_status: patch.status ?? row.status,
                  screenshot_url: (row as any).login_screenshot_url ?? null,
                },
              });
            } catch { /* non-fatal */ }
          }}
        />
      ) : statusFilter === "too_early" ? (
        <TooEarlyList
          groups={earlyByTrainee}
          attendanceRows={filteredRaw}
          trainees={trainees}
          sort={sort}
          onEdit={(latest) => setEditing(resolveEarlyRow(latest, filteredRaw))}
          onCheck={(latest) => setChecking(resolveEarlyRow(latest, filteredRaw))}
          onDelete={async (ids, label) => {
            if (!confirm(`Delete ${ids.length} early attempt${ids.length === 1 ? "" : "s"} for ${label}?`)) return;
            const ws = getWsId();
            const victims = logs.filter((x) => ids.includes(x.id));
            await supabase.from("attendance_logs").delete().in("id", ids).eq("workspace_id", ws);
            await auditAttendanceDeletion(victims, `too-early attempts for ${label}`);
            setLogs((prev) => prev.filter((x) => !ids.includes(x.id)));
          }}
        />


      ) : busy ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : filtered.length === 0 ? (
        <div className="glass-panel p-6">
          <div className="grid grid-cols-3 pb-3 border-b border-white/40 text-xs font-bold uppercase tracking-wide">
            <span>Full Name</span><span>Country</span><span>Time</span>
          </div>
          <p className="pt-6 text-center text-sm text-muted-foreground">No records.</p>
        </div>
      ) : (
        <div className="overflow-auto glass-panel">
          <table className="w-full text-sm">
            <thead className="text-[11px] uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left">Full Name</th>
                <th className="px-3 py-2 text-left">Country</th>
                <th className="px-3 py-2 text-left">Time</th>
                <th className="px-3 py-2 text-left">Status</th>
                <th className="px-3 py-2 text-left">Attempt</th>
                <th className="px-3 py-2"></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.id} className="border-t border-white/40">
                  <td className="px-3 py-2">
                    <button
                      type="button"
                      onClick={() => setReviewing(r)}
                      className="text-left hover:underline"
                      title="View daily attendance history"
                    >
                      <div className="font-semibold">{nameOf(r.trainee_id)}{removedBadge(r.trainee_id)}</div>

                      {sourceOf(r.trainee_id) && <div className="text-[10px] font-mono text-muted-foreground">{sourceOf(r.trainee_id)}</div>}
                    </button>
                  </td>
                  <td className="px-3 py-2 text-xs">{countryLabel(r)}</td>
                  <td className="px-3 py-2 text-xs">{r.checked_in_at ? formatCheckIn(r.checked_in_at, countryOf(r)) : <span className="text-muted-foreground italic">no check-in</span>}</td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-1.5">
                      {badge(r)}
                      {manualTagsOf(r.trainee_id, r.day_number).map((t) => (
                        <span
                          key={t}
                          className="inline-block rounded border border-amber-400 bg-amber-50 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-amber-800"
                          title="Coach-assigned bucket in the Attendance Report for this day"
                        >
                          {t}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="px-3 py-2 text-xs">
                    {(() => {
                      const k = classify(r);
                      if (k === "present") return <span className="text-muted-foreground">—</span>;
                      const n = attemptsFor(r);
                      return <span className="font-semibold">{n}</span>;
                    })()}
                  </td>
                  <td className="px-3 py-2 text-right">
                    <div className="flex justify-end gap-1.5">
                      <button onClick={() => setChecking(r)} className="rounded bg-blue-600 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-white hover:bg-blue-700">Check</button>
                      <button onClick={() => setEditing(r)} className="rounded glass-chip px-2 py-1 text-[11px] font-semibold hover:bg-white/80">Edit</button>

                      {!isSynthetic(r) && (
                        <button
                          onClick={async () => {
                            if (!confirm(`Delete attendance record for ${nameOf(r.trainee_id)} on ${r.date}? This cannot be undone.`)) return;
                            const ws = getWsId();
                            const victims = logs.filter((x) => x.trainee_id === r.trainee_id && x.date === r.date);
                            await supabase.from("attendance").delete().eq("id", r.id).eq("workspace_id", ws);
                            await supabase.from("attendance_logs").delete().eq("workspace_id", ws).eq("trainee_id", r.trainee_id).eq("date", r.date);
                            await auditAttendanceDeletion(
                              victims.length ? victims : [{
                                trainee_id: r.trainee_id,
                                date: r.date,
                                day_number: r.day_number,
                                status: r.status,
                                snapshot_full_name: (r as any).snapshot_full_name ?? nameOf(r.trainee_id),
                                snapshot_email: (r as any).snapshot_email ?? null,
                                snapshot_country: (r as any).snapshot_country ?? null,
                                reason: r.reason,
                              }],
                              `attendance row for ${nameOf(r.trainee_id)} on ${r.date}`,
                            );
                            setRows((prev) => prev.filter((x) => x.id !== r.id));
                            setLogs((prev) => prev.filter((x) => !(x.trainee_id === r.trainee_id && x.date === r.date)));
                          }}
                          className="rounded border border-rose-300 bg-white/70 px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50"
                        >Delete</button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editing && (
        <AttendanceEditModal
          row={editing}
          checkInIsLate={(() => {
            const r = editing;
            if (!r.checked_in_at || !r.day_number) return false;
            const scheduled = schedule?.trainee_times?.[r.day_number];
            if (!scheduled) return false;
            const country = countryOf(r);
            const c = country ? countryByCode(country) : null;
            const tz = c?.tz || Intl.DateTimeFormat().resolvedOptions().timeZone;
            const fmt = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false });
            const parts = Object.fromEntries(fmt.formatToParts(new Date(r.checked_in_at)).map((x) => [x.type, x.value]));
            const h = Number(parts.hour === "24" ? "0" : parts.hour);
            const m = Number(parts.minute);
            const checkMin = h * 60 + m;
            const [sh, sm] = scheduled.split(":").map(Number);
            const startMin = (sh || 0) * 60 + (sm || 0);
            return checkMin > startMin;
          })()}
          onRestored={(id) => setTrainees((prev) => prev.map((t) => t.id === id
            ? { ...t, removed_at: null, removal_reason: null } as any
            : t))}
          onSaved={(updated) => setRows((prev) => prev.map((r) => (r.id === updated.id ? updated : r)))}
          onClose={() => setEditing(null)}
        />
      )}
      {reviewing && (
        <AttendanceReviewModal
          row={reviewing}
          traineeName={nameOf(reviewing.trainee_id)}
          onClose={() => setReviewing(null)}
        />
      )}
      {viewingScreenshots && (
        <ApprovalReviewModal
          row={viewingScreenshots}
          traineeName={nameOf(viewingScreenshots.trainee_id)}
          countryLabel={countryLabel(viewingScreenshots)}
          onZoom={(u) => setZoomImg(u)}
          onDecide={() => { /* read-only from this surface */ }}
          onClose={() => setViewingScreenshots(null)}
          readOnly
        />
      )}
      {checking && (
        <AttendanceCheckModal
          row={checking}
          traineeName={nameOf(checking.trainee_id)}
          onZoom={(u) => setZoomImg(u)}
          onClose={() => setChecking(null)}
        />
      )}
      <Lightbox src={zoomImg} onClose={() => setZoomImg(null)} />
    </div>
  );
}

type StatTone = "emerald" | "amber" | "rose" | "sky" | "indigo";

// -------------------- Approval list (login screenshot review) --------------------

function ApprovalList({
  rows,
  nameOf,
  sourceOf,
  removedBadge,
  countryLabel,
  countryOf,
  onDecide,
  onEdit,
  onCheck,
}: {
  rows: AttendanceRow[];
  nameOf: (id: string) => string;
  sourceOf: (id: string) => string;
  removedBadge: (id: string) => React.ReactNode;
  countryLabel: (r: AttendanceRow) => string;
  countryOf: (r: AttendanceRow) => string | null;
  onDecide: (row: AttendanceRow, decision: "approved" | "declined" | "absent", note?: string | null) => Promise<void> | void;
  onEdit?: (row: AttendanceRow) => void;
  onCheck?: (row: AttendanceRow) => void;
}) {
  const [viewing, setViewing] = useState<AttendanceRow | null>(null);
  const [zoom, setZoom] = useState<string | null>(null);
  const sorted = [...rows].sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  return (
    <div className="space-y-3">
      <div className="rounded-md bg-amber-50 border border-amber-300 p-3 text-xs text-amber-900">
        Trainees appear here when they check in <b>too late</b> (2+ hours after
        start) and submit an explanation. Click a row to read the explanation,
        then use <b>Edit</b> to move them to <b>ON-TIME</b> or <b>LATE
        ATTENDEE</b>, or keep them <b>ABSENT</b>. Approving from here also
        moves them to PRESENT.
      </div>
      {sorted.length === 0 && (
        <div className="glass-panel p-6">
          <div className="grid grid-cols-3 pb-3 border-b border-white/40 text-xs font-bold uppercase tracking-wide">
            <span>Full Name</span><span>Country</span><span>Date</span>
          </div>
          <p className="pt-6 text-center text-sm text-muted-foreground">No pending approvals.</p>
        </div>
      )}
      {sorted.length > 0 && (
        <div className="overflow-auto glass-panel">
          <table className="w-full text-sm">
            <thead className="text-[11px] uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left">Full Name</th>
                <th className="px-3 py-2 text-left">Country</th>
                <th className="px-3 py-2 text-left">Date</th>
                <th className="px-3 py-2 text-left">Screenshot</th>
                <th className="px-3 py-2 text-left">Detected email</th>
                <th className="px-3 py-2 text-left">Status</th>
                <th className="px-3 py-2"></th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((r) => {
                const a = r as any;
                const approval = a.login_screenshot_approval as string | null;
                const detected = a.login_screenshot_detected_email as string | null;
                const url = a.login_screenshot_url as string | null;
                const pending = !!a.login_screenshot_pending_approval;
                const noScreenshot = !url && !pending;
                return (
                  <tr
                    key={r.id}
                    className="border-t border-white/40 cursor-pointer hover:bg-white/40"
                    onClick={() => setViewing(r)}
                  >
                    <td className="px-3 py-2">
                      <div className="font-semibold">{nameOf(r.trainee_id)}{removedBadge(r.trainee_id)}</div>
                      {sourceOf(r.trainee_id) && (
                        <div className="text-[10px] font-mono text-muted-foreground">{sourceOf(r.trainee_id)}</div>
                      )}
                      {r.status === "late" && (
                        <span className="mt-1 inline-block rounded border border-orange-300 bg-orange-50 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-orange-700">
                          late
                        </span>
                      )}
                      {r.status === "absent" && (
                        <span className="mt-1 inline-block rounded border border-rose-300 bg-rose-50 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-rose-700">
                          absent · explanation
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-xs">{countryLabel(r)}</td>
                    <td className="px-3 py-2 text-xs">{r.date}</td>
                    <td className="px-3 py-2 text-xs">
                      {url ? (
                        <span className="inline-block rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold uppercase text-emerald-800">uploaded</span>
                      ) : (
                        <span className="inline-block rounded border border-slate-300 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-700">none</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-xs">
                      {detected ? (
                        <span className="font-mono">{detected}</span>
                      ) : (
                        <span className="text-muted-foreground italic">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center gap-2">
                        <span className={`inline-block rounded border px-2 py-0.5 text-[10px] font-semibold uppercase ${
                          approval === "approved" ? "bg-emerald-100 text-emerald-800 border-emerald-300"
                          : approval === "declined" ? "bg-red-100 text-red-800 border-red-300"
                          : noScreenshot ? "bg-slate-100 text-slate-800 border-slate-300"
                          : "bg-amber-100 text-amber-800 border-amber-300"
                        }`}>
                          {approval || (noScreenshot ? "no screenshot" : "pending")}
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="flex justify-end gap-1.5">
                        {onCheck && (
                          <button
                            onClick={() => onCheck(r)}
                            className="rounded bg-blue-600 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-white hover:bg-blue-700"
                          >Check</button>
                        )}
                        {onEdit && (
                          <button
                            onClick={() => onEdit(r)}
                            className="rounded glass-chip px-2 py-1 text-[11px] font-semibold hover:bg-white/80"
                          >Edit</button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {viewing && (
        <ApprovalReviewModal
          row={viewing}
          traineeName={nameOf(viewing.trainee_id)}
          countryLabel={countryLabel(viewing)}
          onZoom={(u) => setZoom(u)}
          onDecide={(d, note) => { void onDecide(viewing, d, note); }}
          onClose={() => setViewing(null)}
        />
      )}
      <Lightbox src={zoom} onClose={() => setZoom(null)} />
    </div>
  );
}

function ApprovalReviewModal({
  row,
  traineeName,
  countryLabel,
  onZoom,
  onDecide,
  onClose,
  readOnly,
}: {
  row: AttendanceRow;
  traineeName: string;
  countryLabel: string;
  onZoom: (url: string) => void;
  onDecide: (decision: "approved" | "declined" | "absent", note?: string | null) => void;
  onClose: () => void;
  readOnly?: boolean;
}) {
  const a = row as any;
  const approval = a.login_screenshot_approval as string | null;
  const detected = a.login_screenshot_detected_email as string | null;
  const url = a.login_screenshot_url as string | null;
  const pending = !!a.login_screenshot_pending_approval;
  const noScreenshot = !url && !pending;
  const priorNote = (a.login_screenshot_decline_note as string | null) || "";
  const [declining, setDeclining] = React.useState(false);
  const [declineNote, setDeclineNote] = React.useState<string>(priorNote);
  const attempts: Array<{
    url: string;
    at?: string;
    slot?: number;
    ok?: boolean;
    detected?: string[];
    matched?: string[];
    isLoginPage?: boolean;
    emailFilled?: boolean;
    passwordFilled?: boolean;
    type?: string;
  }> = Array.isArray(a.login_screenshot_attempts) ? a.login_screenshot_attempts : [];
  // Group attempts into "tries" separated by reset markers (added when
  // the trainee clicks "Talk to coach"). Each group is one attempt round.
  const tries: Array<typeof attempts> = [];
  {
    let current: typeof attempts = [];
    for (const att of attempts) {
      if ((att as any)?.type === "reset") {
        if (current.length) tries.push(current);
        current = [];
      } else if (att?.url) {
        current.push(att);
      }
    }
    if (current.length) tries.push(current);
  }
  const isLate = row.status === "late";
  const isAbsent = row.status === "absent";
  const reason = row.reason || row.original_reason || null;
  const reasonLabel = isAbsent
    ? "Trainee's explanation for checking in too late"
    : "Trainee's reason for being late";
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
      <div className="w-full max-w-2xl max-h-[92vh] flex flex-col rounded-xl bg-card overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-lg font-extrabold">{traineeName}</h3>
            {isLate && (
              <span className="inline-block rounded border border-orange-300 bg-orange-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-orange-700">
                late
              </span>
            )}
            {isAbsent && (
              <span className="inline-block rounded border border-rose-300 bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-rose-700">
                absent · explanation
              </span>
            )}
          </div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            {row.date} · {countryLabel} ·{" "}
            <span className={approval === "approved" ? "text-emerald-700" : approval === "declined" ? "text-red-700" : "text-amber-700"}>
              {approval || (noScreenshot ? "no screenshot" : "pending")}
            </span>
          </p>
        </div>

        {(isLate || isAbsent) && (
          <div className="space-y-1">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              {reasonLabel}
            </span>
            <div className="min-h-[60px] rounded-md border bg-white/60 px-3 py-2 text-sm whitespace-pre-wrap">
              {reason || <span className="italic text-muted-foreground">(no explanation provided)</span>}
            </div>
          </div>
        )}


        {detected && (
          <p className="text-xs">
            <span className="text-muted-foreground">Detected email:</span>{" "}
            <b className="font-mono">{detected}</b>
          </p>
        )}

        <div className="space-y-2">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            Submitted screenshot
          </span>
          {url ? (
            <button type="button" onClick={() => onZoom(url)} className="block w-full">
              <StoredImage src={url} alt="Login screenshot" className="w-full max-h-[50vh] object-contain rounded border cursor-zoom-in hover:opacity-90" />
            </button>
          ) : (
            <div className="rounded-md border border-dashed border-slate-300 bg-slate-50 px-3 py-6 text-center text-sm italic text-muted-foreground">
              No screenshot uploaded by this trainee.
            </div>
          )}
        </div>

        {tries.length > 0 && (
          <div className="space-y-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              All verification attempts ({tries.reduce((n, t) => n + t.length, 0)})
            </span>
            {tries.map((group, gi) => (
              <div key={gi} className="space-y-1">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Try {gi + 1}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {group.map((att, i) => {
                const when = att.at ? new Date(att.at) : null;
                const timeLabel = when
                  ? when.toLocaleString(undefined, {
                      month: "short", day: "numeric",
                      hour: "2-digit", minute: "2-digit",
                    })
                  : "";
                return (
                  <button
                    key={`${att.url}-${i}`}
                    type="button"
                    onClick={() => onZoom(att.url)}
                    className={`text-left rounded-md border overflow-hidden bg-white hover:opacity-90 ${
                      att.ok ? "border-emerald-300" : "border-red-300"
                    }`}
                    title={
                      (att.detected?.length ? `Detected: ${att.detected.join(", ")}\n` : "")
                      + (att.matched?.length ? `Matched: ${att.matched.join(", ")}\n` : "")
                      + `Login page: ${att.isLoginPage ? "yes" : "no"} · Email filled: ${att.emailFilled ? "yes" : "no"} · Password: ${att.passwordFilled ? "yes" : "no"}`
                    }
                  >
                    <StoredImage src={att.url} alt={`Attempt ${i + 1}`} className="w-full h-24 object-cover" />
                    <div className="px-2 py-1 text-[10px] flex items-center justify-between gap-1">
                      <span className="font-semibold">
                        #{i + 1}
                        {att.slot ? ` · TU${att.slot}` : ""}
                      </span>
                      <span className={att.ok ? "text-emerald-700" : "text-red-700"}>
                        {att.ok ? "passed" : "failed"}
                      </span>
                    </div>
                    {timeLabel && (
                      <div className="px-2 pb-1 text-[10px] text-muted-foreground">{timeLabel}</div>
                    )}
                  </button>
                );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
        </div>
        <div className="border-t bg-card p-4 space-y-3">
        {!readOnly && declining && (
          <div className="space-y-2 rounded-md border border-red-300 bg-red-50 p-3">
            <label className="text-[11px] font-bold uppercase tracking-wide text-red-800">
              Note for the trainee (shown below their re-upload button)
            </label>
            <textarea
              value={declineNote}
              onChange={(e) => setDeclineNote(e.target.value)}
              rows={3}
              autoFocus
              placeholder="e.g. The email in your screenshot is missing your source ID. Please retake it."
              className="w-full rounded border border-red-300 bg-white px-2 py-1.5 text-sm"
            />
          </div>
        )}
        <div className="flex justify-end gap-2">
          {!readOnly && (<>
          {declining ? (
            <>
              <button
                onClick={() => setDeclining(false)}
                className="rounded-md border px-3 py-1.5 text-xs"
              >
                Cancel
              </button>
              <button
                onClick={() => { onDecide("declined", declineNote.trim() || null); onClose(); }}
                className="rounded px-3 py-1.5 text-xs font-bold uppercase bg-red-600 text-white hover:bg-red-700"
              >
                Confirm re-upload request
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => setDeclining(true)}
                className={`rounded px-3 py-1.5 text-xs font-bold uppercase ${
                  approval === "declined" ? "bg-red-700 text-white" : "bg-red-600 text-white hover:bg-red-700"
                }`}
              >
                Ask for re-upload
              </button>
              <button
                onClick={() => { onDecide("approved"); onClose(); }}
                className={`rounded px-3 py-1.5 text-xs font-bold uppercase ${
                  approval === "approved" ? "bg-emerald-700 text-white" : "bg-emerald-600 text-white hover:bg-emerald-700"
                }`}
              >
                Mark present
              </button>
              <button
                onClick={() => {
                  if (!confirm("Mark this trainee ABSENT? Their panel will be fully locked and they won't be able to work today.")) return;
                  onDecide("absent");
                  onClose();
                }}
                className="rounded px-3 py-1.5 text-xs font-bold uppercase bg-slate-800 text-white hover:bg-slate-900"
              >
                Mark absent
              </button>
            </>
          )}
          </>)}
          {!declining && (
            <button onClick={onClose} className="rounded-md border px-3 py-1.5 text-sm">Close</button>
          )}
        </div>
        </div>
      </div>
    </div>
  );
}

// -------------------- Attendance logs (every attempt) --------------------

type AttendanceLogRow = {
  id: string;
  workspace_id: string;
  trainee_id: string | null;
  date: string;
  day_number: number | null;
  status: AttendanceStatus | "too_early" | string;
  attempted_at: string;
  meeting_link_used: string | null;
  reason: string | null;
  snapshot_full_name?: string | null;
  snapshot_email?: string | null;
  snapshot_country?: string | null;
  event_type?: string | null;
  actor_type?: string | null;
  actor_id?: string | null;
  actor_name?: string | null;
  details?: Record<string, any> | null;
};

// Write "deleted" audit entries into attendance_logs so the LOGS tab
// preserves a permanent record of every removal — matches the rule that
// logs should show everything that ever happened, even after coaches
// clear rows. Skips rows whose status is already "deleted" to avoid
// infinite audit-of-audit chains when a coach clears logs repeatedly.
async function auditAttendanceDeletion(
  rows: Array<Pick<AttendanceLogRow, "trainee_id" | "date" | "day_number" | "status" | "snapshot_full_name" | "snapshot_email" | "snapshot_country" | "reason">>,
  scope: string,
): Promise<void> {
  const real = rows.filter((r) => r.status !== "deleted");
  if (!real.length) return;
  const ws = getWsId();
  const now = new Date().toISOString();
  let actorId: string | null = null;
  let actorName: string | null = null;
  try {
    const { getCurrentActor } = await import("@/lib/attendance");
    const a = await getCurrentActor();
    actorId = a.id; actorName = a.name;
  } catch { /* non-fatal */ }
  const audit = real.map((r) => ({
    workspace_id: ws,
    trainee_id: r.trainee_id ?? null,
    date: r.date,
    day_number: r.day_number ?? null,
    status: "deleted",
    attempted_at: now,
    meeting_link_used: null,
    reason: `Deleted (${scope}) — was "${r.status}"${r.reason ? ` · reason: ${r.reason}` : ""}`,
    snapshot_full_name: r.snapshot_full_name ?? null,
    snapshot_email: r.snapshot_email ?? null,
    snapshot_country: r.snapshot_country ?? null,
    event_type: "coach_delete",
    actor_type: "coach",
    actor_id: actorId,
    actor_name: actorName,
    details: { scope, previous_status: r.status, previous_reason: r.reason ?? null },
  }));
  try { await supabase.from("attendance_logs").insert(audit as any); } catch { /* non-fatal */ }
}

// -------------------- Too-early live list --------------------

function TooEarlyList({
  groups,
  attendanceRows,
  trainees,
  sort,
  onDelete,
  onEdit,
  onCheck,
}: {
  groups: Map<string, AttendanceLogRow[]>;
  attendanceRows: AttendanceRow[];
  trainees?: { id: string; full_name: string }[];
  sort: "time_desc" | "time_asc" | "name";
  onDelete?: (ids: string[], label: string) => void | Promise<void>;
  onEdit?: (latest: AttendanceLogRow) => void;
  onCheck?: (latest: AttendanceLogRow) => void;
}) {
  const nameById = new Map((trainees || []).map((t) => [t.id, t.full_name] as const));
  const displayName = (l: AttendanceLogRow) =>
    (l.snapshot_full_name && l.snapshot_full_name.trim()) ||
    (l.trainee_id ? nameById.get(l.trainee_id) : null) ||
    "—";
  const items = Array.from(groups.values()).map((list) => {
    const sorted = [...list].sort((a, b) => new Date(b.attempted_at).getTime() - new Date(a.attempted_at).getTime());
    const latest = sorted[0];
    return { latest, attempts: sorted.length, all: sorted };
  });

  items.sort((a, b) => {
    if (sort === "name") {
      return displayName(a.latest).localeCompare(displayName(b.latest));
    }
    const at = new Date(a.latest.attempted_at).getTime();
    const bt = new Date(b.latest.attempted_at).getTime();
    return sort === "time_asc" ? at - bt : bt - at;
  });
  const normalize = (v: string | null | undefined) => {
    const raw = String(v || "").trim();
    if (!raw) return null;
    const m = COUNTRIES.find((c) => c.code.toLowerCase() === raw.toLowerCase() || c.name.toLowerCase() === raw.toLowerCase());
    return m?.code || raw;
  };
  const countryLabel = (v: string | null | undefined) => {
    const code = normalize(v);
    if (!code) return "—";
    const c = countryByCode(code);
    return c ? `${c.flag} ${c.name}` : code;
  };
  const currentStatusFor = (traineeId: string | null): { label: string; tone: string } => {
    if (!traineeId) return { label: "Still waiting", tone: "bg-sky-100 text-sky-800 border-sky-300" };
    const row = attendanceRows.find((r) => r.trainee_id === traineeId);
    if (!row) return { label: "Still waiting", tone: "bg-sky-100 text-sky-800 border-sky-300" };
    if (row.status === "present") return { label: "Present", tone: "bg-emerald-100 text-emerald-800 border-emerald-300" };
    if (row.status === "late") return { label: "Late", tone: "bg-orange-100 text-orange-800 border-orange-300" };
    if (row.status === "absent") return { label: "Absent", tone: "bg-red-100 text-red-800 border-red-300" };
    return { label: String(row.status), tone: "bg-slate-100 text-slate-700 border-slate-300" };
  };
  if (items.length === 0) {
    return (
      <div className="glass-panel p-6">
        <div className="grid grid-cols-5 pb-3 border-b border-white/40 text-xs font-bold uppercase tracking-wide">
          <span>Full Name</span><span>Country</span><span>Time</span><span>Attempts</span><span>Current Status</span>
        </div>
        <p className="pt-6 text-center text-sm text-muted-foreground">No early attempts recorded.</p>
      </div>
    );
  }
  return (
    <div className="overflow-auto glass-panel">
      <table className="w-full text-sm">
        <thead className="text-[11px] uppercase tracking-wide text-muted-foreground">
          <tr>
            <th className="px-3 py-2 text-left">Full Name</th>
            <th className="px-3 py-2 text-left">Country</th>
            <th className="px-3 py-2 text-left">Time (latest attempt)</th>
            <th className="px-3 py-2 text-left">Attempts</th>
            <th className="px-3 py-2 text-left">Current Status</th>
            <th className="px-3 py-2"></th>
          </tr>
        </thead>
        <tbody>
          {items.map(({ latest, attempts, all }) => {
            const cs = currentStatusFor(latest.trainee_id);
            const country = normalize(latest.snapshot_country);
            return (
              <tr key={latest.id} className="border-t border-white/40">
                <td className="px-3 py-2 font-semibold">{displayName(latest)}</td>
                <td className="px-3 py-2 text-xs">{countryLabel(latest.snapshot_country)}</td>
                <td className="px-3 py-2 text-xs">{formatCheckIn(latest.attempted_at, country)}</td>
                <td className="px-3 py-2 text-xs font-semibold">{attempts}</td>
                <td className="px-3 py-2">
                  <span className={`inline-block rounded border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${cs.tone}`}>{cs.label}</span>
                </td>
                <td className="px-3 py-2 text-right">
                  <div className="flex justify-end gap-1.5">
                    {onCheck && latest.trainee_id && (
                      <button
                        onClick={() => onCheck(latest)}
                        className="rounded bg-blue-600 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-white hover:bg-blue-700"
                      >Check</button>
                    )}
                    {onEdit && latest.trainee_id && (
                      <button
                        onClick={() => onEdit(latest)}
                        className="rounded glass-chip px-2 py-1 text-[11px] font-semibold hover:bg-white/80"
                      >Edit</button>
                    )}
                    {onDelete && (
                      <button
                        onClick={() => onDelete(all.map((a) => a.id), displayName(latest))}
                        className="rounded border border-rose-300 bg-white/70 px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50"
                      >Delete</button>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function AttendanceLogsTab() {
  const [logs, setLogs] = useState<AttendanceLogRow[]>([]);
  const [trainees, setTrainees] = useState<{ id: string; full_name: string; country: string | null }[]>([]);
  const [scheduleCountry, setScheduleCountry] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const [filterDate, setFilterDate] = useState<string>("");
  const [reloadTick, setReloadTick] = useState(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [ioBusy, setIoBusy] = useState<null | "save" | "restore">(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const ws = getWsId();
      const [l, t, sched] = await Promise.all([
        supabase.from("attendance_logs").select("*").eq("workspace_id", ws)
          .order("attempted_at", { ascending: false }).limit(2000),
        supabase.from("trainees").select("id, full_name, country").eq("workspace_id", ws).is("removed_at", null),
        getSetting<ScheduleConfig>("schedule_config"),
      ]);
      if (!alive) return;
      setLogs((l.data as AttendanceLogRow[]) || []);
      setTrainees((t.data as any) || []);
      setScheduleCountry(sched?.trainee_country || null);
      setBusy(false);
    })();
    const ws = getWsId();
    const ch = supabase
      .channel(`attendance-logs:${ws}:${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "attendance_logs", filter: `workspace_id=eq.${ws}` }, (payload: any) => {
        setLogs((prev) => {
          if (payload.eventType === "DELETE") return prev.filter((r) => r.id !== payload.old.id);
          const row = payload.new as AttendanceLogRow;
          const idx = prev.findIndex((r) => r.id === row.id);
          if (idx === -1) return [row, ...prev];
          const next = prev.slice(); next[idx] = row; return next;
        });
      })
      .subscribe();
    return () => { alive = false; supabase.removeChannel(ch); };
  }, [reloadTick]);

  const traineeOf = (id: string | null) => (id ? trainees.find((t) => t.id === id) : undefined);
  const normalizeCountry = (value: string | null | undefined) => {
    const raw = String(value || "").trim();
    if (!raw) return null;
    const match = COUNTRIES.find((c) => c.code.toLowerCase() === raw.toLowerCase() || c.name.toLowerCase() === raw.toLowerCase());
    return match?.code || raw;
  };
  const countryName = (value: string | null | undefined) => {
    const code = normalizeCountry(value);
    if (!code) return null;
    return countryByCode(code)?.name || code;
  };
  const countryOf = (id: string | null, snap?: string | null) =>
    normalizeCountry(snap || traineeOf(id)?.country || scheduleCountry || null);
  const countryLabel = (id: string | null, snap?: string | null) => {
    const code = countryOf(id, snap);
    if (!code) return "—";
    const c = countryByCode(code);
    return c ? `${c.flag} ${c.name}` : code;
  };

  const filteredRaw = filterDate ? logs.filter((r) => r.date === filterDate) : logs;

  type Group = { key: string; trainee_id: string | null; date: string; attempts: AttendanceLogRow[] };
  const groups: Group[] = (() => {
    const map = new Map<string, Group>();
    for (const r of filteredRaw) {
      const key = `${r.trainee_id || `email:${(r.snapshot_email || "").toLowerCase()}`}::${r.date}`;
      const g = map.get(key);
      if (g) g.attempts.push(r);
      else map.set(key, { key, trainee_id: r.trainee_id, date: r.date, attempts: [r] });
    }
    const arr = Array.from(map.values());
    for (const g of arr) g.attempts.sort((a, b) => new Date(b.attempted_at).getTime() - new Date(a.attempted_at).getTime());
    arr.sort((a, b) => new Date(b.attempts[0].attempted_at).getTime() - new Date(a.attempts[0].attempted_at).getTime());
    return arr;
  })();

  const formatShort = (iso: string, country: string | null) => {
    const d = new Date(iso);
    const c = country ? countryByCode(country) : null;
    const tz = c?.tz || Intl.DateTimeFormat().resolvedOptions().timeZone;
    return d.toLocaleTimeString([], { timeZone: tz, hour: "numeric", minute: "2-digit" });
  };
  const formatDay = (dateStr: string) => {
    const d = new Date(`${dateStr}T00:00:00`);
    return d.toLocaleDateString([], { month: "long", day: "numeric", year: "numeric" });
  };

  const badgeFor = (status: AttendanceStatus | "too_early" | string) => {
    const cls = status === "present" ? "bg-emerald-100 text-emerald-800 border-emerald-300"
      : status === "late" ? "bg-orange-100 text-orange-800 border-orange-300"
      : status === "too_early" ? "bg-sky-100 text-sky-800 border-sky-300"
      : status === "deleted" ? "bg-slate-200 text-slate-700 border-slate-400"
      : "bg-rose-100 text-rose-800 border-rose-300";
    const label = status === "too_early" ? "too early" : status === "deleted" ? "deleted" : status;
    return <span className={`inline-block rounded border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${cls}`}>{label}</span>;
  };

  const todayIso = () => {
    const d = new Date();
    const y = d.getFullYear(); const m = String(d.getMonth() + 1).padStart(2, "0"); const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  };
  const clearForDate = async (date: string) => {
    if (!confirm(`Clear all attempt logs for ${date}?`)) return;
    const ws = getWsId();
    const victims = logs.filter((r) => r.date === date);
    await supabase.from("attendance_logs").delete().eq("workspace_id", ws).eq("date", date);
    await auditAttendanceDeletion(victims, `cleared logs for ${date}`);
    setLogs((prev) => prev.filter((r) => r.date !== date));
  };
  const clearAll = async () => {
    if (!confirm("Clear ALL attendance attempt logs? This cannot be undone.")) return;
    const ws = getWsId();
    const victims = logs.slice();
    await supabase.from("attendance_logs").delete().eq("workspace_id", ws);
    await auditAttendanceDeletion(victims, "cleared all logs");
    setLogs([]);
  };
  const deleteGroup = async (ids: string[], label: string) => {
    if (!confirm(`Delete ${ids.length} attempt${ids.length === 1 ? "" : "s"} for ${label}? This cannot be undone.`)) return;
    const ws = getWsId();
    const victims = logs.filter((r) => ids.includes(r.id));
    await supabase.from("attendance_logs").delete().in("id", ids).eq("workspace_id", ws);
    await auditAttendanceDeletion(victims, `attempts for ${label}`);
    setLogs((prev) => prev.filter((r) => !ids.includes(r.id)));
  };

  const saveBackup = async () => {
    try {
      setIoBusy("save");
      const ws = getWsId();
      const [attRes, trRes, logRes] = await Promise.all([
        supabase.from("attendance").select("*").eq("workspace_id", ws),
        supabase.from("trainees").select("id, full_name, claiming_email, country").eq("workspace_id", ws),
        supabase.from("attendance_logs").select("trainee_id, date, snapshot_full_name, snapshot_email, snapshot_country").eq("workspace_id", ws),
      ]);
      if (attRes.error) throw attRes.error;
      if (trRes.error) throw trRes.error;
      const trById = new Map<string, any>();
      (trRes.data as any[] || []).forEach((t) => trById.set(t.id, t));
      const attemptCount = new Map<string, number>();
      const snapByKey = new Map<string, any>();
      (logRes.data as any[] || []).forEach((l) => {
        const k = `${l.trainee_id || ""}::${l.date}`;
        attemptCount.set(k, (attemptCount.get(k) || 0) + 1);
        if (!snapByKey.has(k)) snapByKey.set(k, l);
      });
      const records = (attRes.data as AttendanceRow[] || []).map((a) => {
        const t = trById.get(a.trainee_id) || {};
        const snap = snapByKey.get(`${a.trainee_id}::${a.date}`) || {};
        const aRow = a as any;
        const attempts = attemptCount.get(`${a.trainee_id}::${a.date}`) || (a.checked_in_at ? 1 : 0);
        return {
          full_name: aRow.snapshot_full_name || t.full_name || snap.snapshot_full_name || "",
          email: aRow.snapshot_email || t.claiming_email || snap.snapshot_email || "",
          country: countryName(aRow.snapshot_country || snap.snapshot_country || t.country || null),
          status: a.status,
          attempts,
          recorded_time: a.checked_in_at,
          attendance_date: a.date,
          late_reason: a.reason,
        };
      });
      // Also include orphan log rows (no matching attendance row / removed trainee).
      const attKeys = new Set((attRes.data as any[] || []).map((a) => `${a.trainee_id}::${a.date}`));
      const orphans = new Map<string, any>();
      (logRes.data as any[] || []).forEach((l) => {
        const k = `${l.trainee_id || `email:${(l.snapshot_email || "").toLowerCase()}`}::${l.date}`;
        if (attKeys.has(`${l.trainee_id}::${l.date}`)) return;
        if (!l.snapshot_email && !l.trainee_id) return;
        const cur = orphans.get(k);
        orphans.set(k, { l, count: (cur?.count || 0) + 1 });
      });
      for (const { l, count } of orphans.values()) {
        const t = l.trainee_id ? trById.get(l.trainee_id) : null;
        records.push({
          full_name: l.snapshot_full_name || t?.full_name || "",
          email: l.snapshot_email || t?.claiming_email || "",
          country: countryName(l.snapshot_country || t?.country || null),
          status: "absent",
          attempts: count,
          recorded_time: null,
          attendance_date: l.date,
          late_reason: null,
        } as any);
      }
      const payload = {
        type: "attendance_backup",
        version: 1,
        exported_at: new Date().toISOString(),
        count: records.length,
        records,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const stamp = new Date().toISOString().slice(0, 10);
      a.href = url; a.download = `attendance-backup-${stamp}.json`; a.click();
      URL.revokeObjectURL(url);
    } catch (e: any) {
      alert(`Backup failed: ${e?.message || e}`);
    } finally {
      setIoBusy(null);
    }
  };

  const restoreBackupFile = async (file: File) => {
    try {
      setIoBusy("restore");
      const text = await file.text();
      const payload = JSON.parse(text);
      if (payload?.type !== "attendance_backup" || !Array.isArray(payload.records)) {
        throw new Error("Not a valid attendance backup file.");
      }
      const ws = getWsId();
      const trRes = await supabase.from("trainees").select("id, claiming_email").eq("workspace_id", ws);
      if (trRes.error) throw trRes.error;
      const byEmail = new Map<string, string>();
      (trRes.data as any[] || []).forEach((t) => {
        if (t.claiming_email) byEmail.set(String(t.claiming_email).toLowerCase(), t.id);
      });
      let matched = 0, orphaned = 0;
      const attRows: any[] = [];
      const logRows: any[] = [];
      for (const r of payload.records as any[]) {
        const tid = byEmail.get(String(r.email || "").toLowerCase());
        if (tid) {
          matched++;
          const snapshotCountry = normalizeCountry(r.country || null);
          attRows.push({
            workspace_id: ws,
            trainee_id: tid,
            date: r.attendance_date,
            status: r.status,
            checked_in_at: r.recorded_time,
            reason: r.late_reason ?? null,
            coach_override: false,
            day_number: null,
            meeting_link_used: null,
            snapshot_full_name: r.full_name || null,
            snapshot_email: r.email || null,
            snapshot_country: snapshotCountry,
          });
        } else {
          orphaned++;
        }
        const attempts = Math.max(1, Number(r.attempts) || 1);
        for (let i = 0; i < attempts; i++) {
          logRows.push({
            workspace_id: ws,
            trainee_id: tid ?? null,
            date: r.attendance_date,
            status: r.status,
            attempted_at: r.recorded_time,
            reason: r.late_reason ?? null,
            day_number: null,
            meeting_link_used: null,
            snapshot_full_name: r.full_name || null,
            snapshot_email: r.email || null,
            snapshot_country: normalizeCountry(r.country || null),
          });
        }
      }
      if (!logRows.length) {
        alert(`Backup contained no restorable records.`);
        return;
      }
      if (!confirm(`Restore ${matched} matched record${matched === 1 ? "" : "s"}${orphaned ? ` and preserve ${orphaned} archived record${orphaned === 1 ? "" : "s"} (trainees no longer in workspace)` : ""}? Existing attendance for the same trainee & date will be replaced.`)) {
        return;
      }
      // Replace existing attendance rows for (trainee, date) pairs, then insert.
      const attKeys = new Set(attRows.map((r) => `${r.trainee_id}::${r.date}`));
      for (const k of attKeys) {
        const [tid, date] = k.split("::");
        await supabase.from("attendance").delete().eq("workspace_id", ws).eq("trainee_id", tid).eq("date", date);
        await supabase.from("attendance_logs").delete().eq("workspace_id", ws).eq("trainee_id", tid).eq("date", date);
      }
      // Clear orphan (trainee-less) log rows for the same emails+dates we're about to restore, to avoid duplicates.
      const orphanKeys = new Set(
        logRows
          .filter((r) => r.trainee_id === null && r.snapshot_email)
          .map((r) => `${String(r.snapshot_email).toLowerCase()}::${r.date}`)
      );
      for (const k of orphanKeys) {
        const [email, date] = k.split("::");
        await supabase.from("attendance_logs").delete()
          .eq("workspace_id", ws).is("trainee_id", null).eq("date", date).ilike("snapshot_email", email);
      }
      const chunk = 500;
      for (let i = 0; i < attRows.length; i += chunk) {
        const { error } = await supabase.from("attendance").insert(attRows.slice(i, i + chunk));
        if (error) throw error;
      }
      for (let i = 0; i < logRows.length; i += chunk) {
        const { error } = await supabase.from("attendance_logs").insert(logRows.slice(i, i + chunk));
        if (error) throw error;
      }
      alert(`Restored ${matched} record${matched === 1 ? "" : "s"}.${orphaned ? ` Preserved ${orphaned} archived record${orphaned === 1 ? "" : "s"} (trainees no longer in workspace).` : ""}`);
      setReloadTick((n) => n + 1);
    } catch (e: any) {
      alert(`Restore failed: ${e?.message || e}`);
    } finally {
      setIoBusy(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  return (
    <div className="space-y-3">
      <div className="glass-panel p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-2">
            <div className="flex flex-col">
              <label className="text-[11px] font-semibold text-muted-foreground">Filter by date (optional)</label>
              <ThemedDatePicker value={filterDate} onChange={setFilterDate} size="sm" />
            </div>
            <button onClick={() => setFilterDate("")}
              className="rounded-md glass-chip px-3 py-1 text-xs font-semibold hover:bg-white/80">All dates</button>
            <button onClick={() => setReloadTick((n) => n + 1)}
              className="px-2 py-1 text-xs font-semibold text-sapphire-700 hover:underline">Refresh</button>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={saveBackup} disabled={ioBusy !== null}
              className="inline-flex items-center gap-1.5 rounded-md border border-sapphire-700 bg-blue-600 px-3 py-1 text-xs font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
              style={{ backgroundColor: "#2563eb", color: "#ffffff", borderColor: "#1d4ed8" }}>
              <Download className="h-3.5 w-3.5" /> {ioBusy === "save" ? "Saving…" : "Save a backup"}
            </button>
            <button onClick={() => fileInputRef.current?.click()} disabled={ioBusy !== null}
              className="inline-flex items-center gap-1.5 rounded-md border border-emerald-400 bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
              <Upload className="h-3.5 w-3.5" /> {ioBusy === "restore" ? "Restoring…" : "Restore a backup"}
            </button>
            <input ref={fileInputRef} type="file" accept="application/json,.json" className="hidden"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) restoreBackupFile(f); }} />
            <button onClick={() => clearForDate(todayIso())}
              className="inline-flex items-center gap-1.5 rounded-md border border-rose-300 bg-white/70 px-3 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50">
              <Trash2 className="h-3.5 w-3.5" /> Clear today
            </button>
            <button onClick={clearAll}
              className="inline-flex items-center gap-1.5 rounded-md border border-rose-300 bg-white/70 px-3 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50">
              <Trash2 className="h-3.5 w-3.5" /> Clear all
            </button>
          </div>
        </div>
      </div>

      {busy ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : groups.length === 0 ? (
        <div className="glass-panel p-8 text-center text-sm text-muted-foreground">No attendance attempts recorded.</div>
      ) : (
        <div className="space-y-2">
          {groups.map((g) => {
            const snap = g.attempts[0];
            const name = traineeOf(g.trainee_id)?.full_name || snap.snapshot_full_name || "—";
            const status = g.attempts[0].status;
            const country = countryOf(g.trainee_id, snap.snapshot_country);
            return (
              <div key={g.key} className="glass-panel px-4 py-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-bold">{name}{!g.trainee_id && <span className="ml-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">(archived)</span>}</span>
                      <span className="text-muted-foreground">— {formatDay(g.date)} —</span>
                      {badgeFor(status)}
                      <span className="text-muted-foreground">
                        — {g.attempts.length} event{g.attempts.length === 1 ? "" : "s"}
                      </span>
                    </div>
                    <ul className="mt-2 space-y-1.5">
                      {g.attempts.map((a) => (
                        <LogEventLine key={a.id} row={a} country={country} formatShort={formatShort} />
                      ))}
                    </ul>
                  </div>
                   <div className="flex items-center gap-2 shrink-0">
                     <span className="text-xs text-muted-foreground">{countryLabel(g.trainee_id, snap.snapshot_country)}</span>
                     <button
                       onClick={() => deleteGroup(g.attempts.map((a) => a.id), `${name} on ${formatDay(g.date)}`)}
                       className="rounded border border-rose-300 bg-white/70 px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50"
                     >Delete</button>
                   </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// Human-readable label + tone for every event_type. Falls back to the raw
// status value for legacy rows that predate event_type.
function eventLabel(row: AttendanceLogRow): { label: string; tone: string } {
  const et = (row.event_type || row.status || "").toString();
  // Some events piggy-back on a generic event_type (e.g. "coach_meeting_link")
  // but carry a more specific kind in details. Prefer that when present so
  // the pill isn't mislabelled and always shows readable text.
  const kind = (row.details as any)?.kind as string | undefined;
  if (kind === "coach_account_check") {
    return { label: "Account check", tone: "bg-transparent text-fuchsia-600 border-fuchsia-400/60" };
  }
  switch (et) {
    case "check_in": return { label: "Checked in", tone: "bg-emerald-100 text-emerald-800 border-emerald-300" };
    case "too_early": return { label: "Opened too early", tone: "bg-sky-100 text-sky-800 border-sky-300" };
    case "screenshot_upload": return { label: "Uploaded screenshot", tone: "bg-indigo-100 text-indigo-800 border-indigo-300" };
    case "screenshot_verify_pass": return { label: "Screenshot passed OCR", tone: "bg-emerald-100 text-emerald-800 border-emerald-300" };
    case "screenshot_verify_fail": return { label: "Screenshot failed OCR", tone: "bg-rose-100 text-rose-800 border-rose-300" };
    case "screenshot_reset": return { label: "Screenshot reset", tone: "bg-slate-100 text-slate-700 border-slate-300" };
    case "screenshot_auto_approved": return { label: "Screenshot auto-approved", tone: "bg-emerald-100 text-emerald-800 border-emerald-300" };
    case "screenshot_pending": return { label: "Screenshot sent to coach", tone: "bg-amber-100 text-amber-800 border-amber-300" };
    case "coach_approve": return { label: "Coach approved screenshot", tone: "bg-emerald-100 text-emerald-800 border-emerald-300" };
    case "coach_decline": return { label: "Coach declined screenshot", tone: "bg-rose-100 text-rose-800 border-rose-300" };
    case "coach_status_change": return { label: "Coach changed status", tone: "bg-violet-100 text-violet-800 border-violet-300" };
    case "coach_reason_edit": return { label: "Coach edited reason", tone: "bg-violet-100 text-violet-800 border-violet-300" };
    case "coach_override": return { label: "Coach override", tone: "bg-violet-100 text-violet-800 border-violet-300" };
    case "coach_delete": return { label: "Coach deleted record", tone: "bg-slate-200 text-slate-700 border-slate-400" };
    case "coach_clear_logs": return { label: "Coach cleared logs", tone: "bg-slate-200 text-slate-700 border-slate-400" };
    case "coach_import": return { label: "Coach imported attendance", tone: "bg-indigo-100 text-indigo-800 border-indigo-300" };
    case "coach_meeting_link": return { label: "Coach changed meeting link", tone: "bg-violet-100 text-violet-800 border-violet-300" };
    case "auto_absent": return { label: "System marked absent (no screenshot)", tone: "bg-rose-100 text-rose-800 border-rose-300" };
    case "trainee_reason": return { label: "Trainee submitted reason", tone: "bg-sky-100 text-sky-800 border-sky-300" };
    case "deleted": return { label: "Record deleted", tone: "bg-slate-200 text-slate-700 border-slate-400" };
    case "present": return { label: "Marked present", tone: "bg-emerald-100 text-emerald-800 border-emerald-300" };
    case "late": return { label: "Marked late", tone: "bg-orange-100 text-orange-800 border-orange-300" };
    case "absent": return { label: "Marked absent", tone: "bg-rose-100 text-rose-800 border-rose-300" };
    default: return { label: et || "Event", tone: "bg-slate-100 text-slate-700 border-slate-300" };
  }
}

function LogEventLine({
  row, country, formatShort,
}: {
  row: AttendanceLogRow;
  country: string | null;
  formatShort: (iso: string, c: string | null) => string;
}) {
  const { label, tone } = eventLabel(row);
  const actor = row.actor_name
    ? `${row.actor_name}${row.actor_type ? ` (${row.actor_type})` : ""}`
    : row.actor_type || null;
  const d = row.details || {};
  // Build a compact detail summary from common keys.
  const bits: string[] = [];
  if (d.previous_status && d.new_status && d.previous_status !== d.new_status) {
    bits.push(`${d.previous_status} → ${d.new_status}`);
  }
  if (d.decision) bits.push(`decision: ${d.decision}`);
  if (d.reason_code) bits.push(String(d.reason_code));
  if (typeof d.failed_attempts === "number") bits.push(`${d.failed_attempts} prior failed`);
  if (Array.isArray(d.detected_emails) && d.detected_emails.length) bits.push(`detected: ${d.detected_emails.slice(0, 2).join(", ")}`);
  else if (d.detected_email) bits.push(`detected: ${d.detected_email}`);
  if (d.note) bits.push(`note: ${d.note}`);
  if (row.reason && !d.note) bits.push(row.reason);
  if (row.meeting_link_used) bits.push(`link: ${row.meeting_link_used}`);
  const screenshot = (d.screenshot_url as string | undefined) || null;
  return (
    <li className="flex flex-wrap items-start gap-2 text-xs">
      <span className="text-muted-foreground tabular-nums shrink-0">{formatShort(row.attempted_at, country)}</span>
      <span className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${tone}`}>{label}</span>
      {actor && <span className="text-muted-foreground">by <span className="font-semibold text-foreground/80">{actor}</span></span>}
      {bits.length > 0 && <span className="text-muted-foreground">— {bits.join(" · ")}</span>}
      {screenshot && (
        <a href={screenshot} target="_blank" rel="noreferrer" className="text-sapphire-700 underline">screenshot</a>
      )}
    </li>
  );
}

const STAT_TONES: Record<StatTone, {
  dot: string; dotGlow: string; activeText: string; activeValue: string;
  activeBorder: string; activeRing: string; activeShadow: string;
  bar: string; barShadow: string; wash: string; blob: string;
}> = {
  emerald: {
    dot: "bg-emerald-500", dotGlow: "shadow-[0_0_8px_rgba(16,185,129,0.55)]",
    activeText: "text-emerald-700", activeValue: "text-emerald-600",
    activeBorder: "border-emerald-500/40", activeRing: "ring-emerald-500/12",
    activeShadow: "shadow-[0_12px_24px_rgba(16,185,129,0.16)]",
    bar: "bg-emerald-500", barShadow: "shadow-[0_1px_4px_rgba(16,185,129,0.45)]",
    wash: "from-emerald-500/5", blob: "bg-emerald-500/5",
  },
  amber: {
    dot: "bg-amber-500", dotGlow: "shadow-[0_0_8px_rgba(245,158,11,0.6)]",
    activeText: "text-amber-700", activeValue: "text-amber-600",
    activeBorder: "border-amber-500/40", activeRing: "ring-amber-500/12",
    activeShadow: "shadow-[0_12px_24px_rgba(245,158,11,0.18)]",
    bar: "bg-amber-500", barShadow: "shadow-[0_1px_4px_rgba(245,158,11,0.45)]",
    wash: "from-amber-500/5", blob: "bg-amber-500/5",
  },
  rose: {
    dot: "bg-rose-500", dotGlow: "shadow-[0_0_8px_rgba(244,63,94,0.55)]",
    activeText: "text-rose-700", activeValue: "text-rose-600",
    activeBorder: "border-rose-500/40", activeRing: "ring-rose-500/12",
    activeShadow: "shadow-[0_12px_24px_rgba(244,63,94,0.16)]",
    bar: "bg-rose-500", barShadow: "shadow-[0_1px_4px_rgba(244,63,94,0.45)]",
    wash: "from-rose-500/5", blob: "bg-rose-500/5",
  },
  sky: {
    dot: "bg-sky-500", dotGlow: "shadow-[0_0_8px_rgba(14,165,233,0.55)]",
    activeText: "text-sky-700", activeValue: "text-sky-600",
    activeBorder: "border-sky-500/40", activeRing: "ring-sky-500/12",
    activeShadow: "shadow-[0_12px_24px_rgba(14,165,233,0.16)]",
    bar: "bg-sky-500", barShadow: "shadow-[0_1px_4px_rgba(14,165,233,0.45)]",
    wash: "from-sky-500/5", blob: "bg-sky-500/5",
  },
  indigo: {
    dot: "bg-indigo-500", dotGlow: "shadow-[0_0_8px_rgba(99,102,241,0.55)]",
    activeText: "text-indigo-700", activeValue: "text-indigo-600",
    activeBorder: "border-indigo-500/40", activeRing: "ring-indigo-500/12",
    activeShadow: "shadow-[0_12px_24px_rgba(99,102,241,0.16)]",
    bar: "bg-indigo-500", barShadow: "shadow-[0_1px_4px_rgba(99,102,241,0.45)]",
    wash: "from-indigo-500/5", blob: "bg-indigo-500/5",
  },
};

function StatCard({ tone, label, value, selected, onClick }: {
  tone: StatTone; label: string; value: number | string;
  selected?: boolean; onClick?: () => void;
}) {
  const t = STAT_TONES[tone];
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={!!selected}
      className={[
        "group relative flex h-28 w-full flex-col items-start justify-between overflow-hidden rounded-2xl p-5 text-left",
        "border transition-all duration-300 will-change-transform cursor-pointer",
        "focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-sapphire-500/25",
        "active:translate-y-0 active:scale-[0.99]",
        selected
          ? `bg-white border-2 ${t.activeBorder} ring-4 ${t.activeRing} ${t.activeShadow}`
          : "bg-white/60 backdrop-blur-md border-white shadow-[0_4px_12px_rgba(15,23,42,0.04)] hover:-translate-y-1 hover:shadow-xl hover:bg-white/75",
      ].join(" ")}
    >
      <div className="flex w-full items-center justify-between">
        <div className="flex items-center gap-2">
          <span className={`h-2 w-2 rounded-full ${t.dot} ${t.dotGlow}`} />
          <span className={`text-[12px] font-bold uppercase tracking-[0.18em] ${selected ? t.activeText : "text-slate-500"}`}>
            {label}
          </span>
        </div>
      </div>

      <span className={`text-4xl font-bold tabular-nums leading-none ${selected ? t.activeValue : "text-slate-800"}`}>
        {value}
      </span>

      {selected ? (
        <>
          <span className={`pointer-events-none absolute inset-0 rounded-2xl bg-gradient-to-br ${t.wash} to-transparent`} />
          <span className={`pointer-events-none absolute top-0 left-1/2 h-1 w-12 -translate-x-1/2 rounded-b-full ${t.bar} ${t.barShadow}`} />
        </>
      ) : (
        <span className="pointer-events-none absolute -bottom-4 -right-4 h-16 w-16 overflow-hidden rounded-full">
          <span className={`block h-16 w-16 rounded-full blur-2xl ${t.blob}`} />
        </span>
      )}
    </button>
  );
}

type EditKind = "present" | "on_time" | "late" | "absent";
function AttendanceEditModal({ row, checkInIsLate = false, onClose, onRestored, onSaved }: { row: AttendanceRow; checkInIsLate?: boolean; onClose: () => void; onRestored?: (traineeId: string) => void; onSaved?: (row: AttendanceRow) => void }) {
  const a0 = row as any;
  const initialKind: EditKind =
    row.status === "absent" ? "absent"
    : row.status === "late" ? "late"
    : a0.login_screenshot_approval === "approved" ? "present"
    : "on_time";
  const [kind, setKind] = useState<EditKind>(initialKind);
  const [busy, setBusy] = useState(false);
  const [zoomImg, setZoomImg] = useState<string | null>(null);
  const a = row as any;
  const url = a.login_screenshot_url as string | null;
  const attempts: Array<{ url: string; at?: string; ok?: boolean; slot?: number }> =
    Array.isArray(a.login_screenshot_attempts) ? a.login_screenshot_attempts : [];
  const hasScreenshot = !!url || attempts.length > 0;

  const isSyntheticRow = String(row.id).startsWith("synthetic:");
  const save = async () => {
    setBusy(true);
    try {
      const prevStatus = row.status;
      // Map coach-facing kind → underlying status + screenshot approval so
      // the row lands in the picked tab (PRESENT / ON-TIME / LATE / ABSENT).
      const effectiveStatus: AttendanceStatus =
        kind === "absent" ? "absent" : kind === "late" ? "late" : "present";
      const patch: any = {
        status: effectiveStatus,
        coach_override: true,
      };
      if (kind === "present") {
        // Coach has full authority: mark Present regardless of whether a
        // screenshot was uploaded. This guarantees the row lands in the
        // PRESENT tab (bucketOf requires approval === "approved").
        patch.login_screenshot_approval = "approved";
        patch.login_screenshot_pending_approval = false;
      } else if (kind === "on_time" || kind === "late") {
        patch.login_screenshot_approval = null;
        patch.login_screenshot_pending_approval = false;
      }
      if (!row.original_status && prevStatus !== effectiveStatus && (prevStatus === "late" || prevStatus === "absent")) {
        patch.original_status = prevStatus;
        patch.original_reason = row.reason ?? null;
      }
      let savedRow: AttendanceRow = { ...row, ...patch } as AttendanceRow;
      if (isSyntheticRow) {
        // No real attendance row yet — insert one so the coach's manual pick
        // is persisted (upsert on workspace_id + trainee_id + date).
        const ws = getWsId();
        const insertPayload: any = {
          workspace_id: ws,
          trainee_id: row.trainee_id,
          date: row.date,
          day_number: row.day_number,
          status: effectiveStatus,
          checked_in_at: row.checked_in_at ?? new Date().toISOString(),
          reason: row.reason ?? null,
          coach_override: true,
          snapshot_full_name: (row as any).snapshot_full_name ?? null,
          snapshot_email: (row as any).snapshot_email ?? null,
          snapshot_country: (row as any).snapshot_country ?? null,
          ...(patch.login_screenshot_approval !== undefined ? { login_screenshot_approval: patch.login_screenshot_approval } : {}),
          ...(patch.login_screenshot_pending_approval !== undefined ? { login_screenshot_pending_approval: patch.login_screenshot_pending_approval } : {}),
        };
        const { data: inserted } = await supabase
          .from("attendance")
          .upsert(insertPayload, { onConflict: "workspace_id,trainee_id,date" })
          .select("*")
          .maybeSingle();
        if (inserted) savedRow = inserted as AttendanceRow;
      } else {
        await updateAttendance(row.id, patch as any);
      }
      onSaved?.(savedRow);
      if (effectiveStatus === "present" || effectiveStatus === "late") {
        const ws = getWsId();
        await removeTraineeFromReportRemovalSettings(row.trainee_id, row.day_number ?? null);
        const { error: restoreError } = await supabase.from("trainees")
          .update({ removed_at: null, removal_reason: null } as any)
          .eq("workspace_id", ws)
          .eq("id", row.trainee_id);
        if (!restoreError) onRestored?.(row.trainee_id);
      }
      if (prevStatus !== effectiveStatus) {
        try {
          const { logEvent, getCurrentActor } = await import("@/lib/attendance");
          const actor = await getCurrentActor();
          await logEvent({
            traineeId: row.trainee_id,
            date: row.date,
            day: row.day_number ?? null,
            eventType: "coach_status_change",
            actorType: "coach",
            actorId: actor.id,
            actorName: actor.name,
            status: effectiveStatus,
            snapshot: {
              full_name: (row as any).snapshot_full_name,
              email: (row as any).snapshot_email,
              country: (row as any).snapshot_country,
            },
            details: {
              previous_status: prevStatus,
              new_status: effectiveStatus,
              source: "AttendanceEditModal",
            },
          });
        } catch { /* non-fatal */ }
      }
      onClose();
    } finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
      <div className="w-full max-w-lg max-h-[92vh] overflow-auto rounded-lg bg-card p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
        <h3 className="text-lg font-extrabold">Edit attendance</h3>
        <p className="text-xs text-muted-foreground">{row.date} · checked in {formatCheckIn(row.checked_in_at)}</p>
        <label className="block space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Status</span>
          <select value={kind} onChange={(e) => setKind(e.target.value as EditKind)}
            className="w-full rounded-md border px-3 py-2 text-sm">
            <option value="present">Present</option>
            <option value="on_time">On-time attendee</option>
            <option value="late">Late attendee</option>
            <option value="absent">Absent</option>
          </select>
        </label>
        {hasScreenshot && (
          <div className="space-y-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Submitted screenshot
            </span>
            {url && (
              <button type="button" onClick={() => setZoomImg(url)} className="block w-full">
                <StoredImage src={url} alt="Login screenshot" className="w-full max-h-[40vh] object-contain rounded border cursor-zoom-in hover:opacity-90" />
              </button>
            )}
            {attempts.length > 0 && (
              <div className="grid grid-cols-3 gap-2">
                {attempts.map((att, i) => (
                  <button
                    key={`${att.url}-${i}`}
                    type="button"
                    onClick={() => setZoomImg(att.url)}
                    className={`text-left rounded-md border overflow-hidden bg-white hover:opacity-90 ${att.ok ? "border-emerald-300" : "border-red-300"}`}
                  >
                    <StoredImage src={att.url} alt={`Attempt ${i + 1}`} className="w-full h-20 object-cover" />
                    <div className="px-2 py-1 text-[10px] flex items-center justify-between gap-1">
                      <span className="font-semibold">#{i + 1}</span>
                      <span className={att.ok ? "text-emerald-700" : "text-red-700"}>{att.ok ? "passed" : "failed"}</span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <button onClick={onClose} className="rounded-md border px-3 py-1.5 text-sm">Cancel</button>
          <button onClick={save} disabled={busy} className="rounded-md btn-glossy px-3 py-1.5 text-sm font-semibold disabled:opacity-50">
            {busy ? "Saving…" : "Save"}
          </button>
        </div>
        <Lightbox src={zoomImg} onClose={() => setZoomImg(null)} />
      </div>
    </div>
  );
}

function EndOfBatchReminder({ endDate, today, onArchive }: { endDate: string | null; today: string; onArchive: () => void }) {
  return _EndOfBatchReminderImpl({ endDate, today, onArchive });
}

function AttendanceReviewModal({ row, traineeName, onClose }: { row: AttendanceRow; traineeName: string; onClose: () => void }) {
  const isSynthetic = String(row.id).startsWith("synthetic:");
  const noAttempt = isSynthetic || !row.checked_in_at;
  const status = row.status;
  const todayScreenshot = (row as any).login_screenshot_url as string | null | undefined;
  const attempts: Array<{
    url?: string;
    at?: string;
    slot?: number;
    ok?: boolean;
    detected?: string[];
    matched?: string[];
    isLoginPage?: boolean;
    emailFilled?: boolean;
    passwordFilled?: boolean;
    type?: string;
  }> = Array.isArray((row as any).login_screenshot_attempts)
    ? (row as any).login_screenshot_attempts
    : [];
  // Show every screenshot the AI verified for this row (both TU1/TU2 slots
  // + any earlier failed retries) so the coach can see WHY the row was
  // auto-approved. Filter out non-image entries like {type:"reset"}.
  const attemptImages = attempts.filter((a) => !!a && !!a.url && a.type !== "reset");
  // Latest attempt per slot — primary display.
  const latestBySlot = new Map<number, typeof attemptImages[number]>();
  for (const a of attemptImages) {
    const s = Number(a.slot || 1);
    const prev = latestBySlot.get(s);
    if (!prev) { latestBySlot.set(s, a); continue; }
    if ((a.at || "") > (prev.at || "")) latestBySlot.set(s, a);
  }
  const primarySlots = Array.from(latestBySlot.entries()).sort((a, b) => a[0] - b[0]);
  const primaryUrls = new Set(primarySlots.map(([, a]) => a.url!));
  const olderAttempts = attemptImages
    .filter((a) => !primaryUrls.has(a.url!))
    .sort((a, b) => (b.at || "").localeCompare(a.at || ""));
  const [zoomImg, setZoomImg] = useState<string | null>(null);

  const [history, setHistory] = useState<Array<{ date: string; day_number: number | null; status: string; reason: string | null }>>([]);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!row.trainee_id) return;
      const ws = getWsId();
      const { data } = await supabase
        .from("attendance")
        .select("date, day_number, status, reason, original_reason")
        .eq("workspace_id", ws)
        .eq("trainee_id", row.trainee_id)
        .lt("date", row.date)
        .order("date", { ascending: false })
        .limit(30);
      if (cancelled) return;
      const rows = (data || [])
        .map((r: any) => ({
          date: r.date as string,
          day_number: (r.day_number as number | null) ?? null,
          status: r.status as string,
          reason: ((r.reason as string | null) || (r.original_reason as string | null) || null),
        }))
        .map((r) => ({
          ...r,
          // A "present" row that still carries a reason was a late check-in
          // that got promoted after screenshot approval — show it as late.
          status: r.status === "present" && r.reason && r.reason.trim() ? "late" : r.status,
        }));
      setHistory(rows);
    })();
    return () => { cancelled = true; };
  }, [row.trainee_id, row.date]);

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
      <div className="w-full max-w-md max-h-[92vh] flex flex-col rounded-xl bg-card overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
        <div>
          <h3 className="text-lg font-extrabold">{traineeName}</h3>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            {row.date}{row.day_number ? ` · Day ${row.day_number}` : ""} · <span className={status === "late" ? "text-orange-700" : status === "absent" ? "text-red-700" : "text-emerald-700"}>{status}</span>
            {row.checked_in_at && <> · checked in {formatCheckIn(row.checked_in_at)}</>}
          </p>
        </div>

        {(primarySlots.length > 0 || todayScreenshot) && (
          <div className="space-y-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Today's login screenshot{primarySlots.length > 1 ? "s" : ""}
            </span>
            {primarySlots.length > 0 ? (
              <div className={primarySlots.length > 1 ? "grid grid-cols-2 gap-2" : ""}>
                {primarySlots.map(([slot, a]) => (
                  <div key={slot} className="space-y-1">
                    <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wide">
                      <span className="text-muted-foreground">TU{slot}</span>
                      <span className={a.ok ? "text-emerald-700" : "text-red-700"}>
                        {a.ok ? "verified" : "failed"}
                      </span>
                    </div>
                    <button type="button" onClick={() => setZoomImg(a.url!)} className="block w-full">
                      <StoredImage
                        src={a.url!}
                        alt={`TU${slot} login screenshot`}
                        className="w-full max-h-[32vh] object-contain rounded border cursor-zoom-in hover:opacity-90"
                      />
                    </button>
                    {Array.isArray(a.detected) && a.detected.length > 0 && (
                      <div className="text-[10px] text-muted-foreground break-all">
                        detected: {a.detected.join(", ")}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : todayScreenshot ? (
              <button type="button" onClick={() => setZoomImg(todayScreenshot)} className="block w-full">
                <StoredImage src={todayScreenshot} alt="Login screenshot" className="w-full max-h-[40vh] object-contain rounded border cursor-zoom-in hover:opacity-90" />
              </button>
            ) : null}
            {olderAttempts.length > 0 && (
              <details className="rounded-md border bg-white/40 px-2 py-1">
                <summary className="cursor-pointer text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Earlier attempts ({olderAttempts.length})
                </summary>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {olderAttempts.map((a, i) => (
                    <div key={i} className="space-y-1">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="text-muted-foreground">TU{a.slot || 1}</span>
                        <span className={a.ok ? "text-emerald-700" : "text-red-700"}>
                          {a.ok ? "ok" : "fail"}
                        </span>
                      </div>
                      <button type="button" onClick={() => setZoomImg(a.url!)} className="block w-full">
                        <StoredImage
                          src={a.url!}
                          alt="Earlier attempt"
                          className="w-full max-h-24 object-contain rounded border cursor-zoom-in hover:opacity-90"
                        />
                      </button>
                    </div>
                  ))}
                </div>
              </details>
            )}
          </div>
        )}

        {noAttempt ? (
          <div className="rounded-md border border-red-200 bg-red-50 px-3 py-4 text-center">
            <p className="text-sm font-bold uppercase tracking-wide text-red-800">Trainee did not attend today</p>
            <p className="mt-1 text-[11px] text-red-700">No login or explanation was submitted.</p>
          </div>
        ) : (
          <div className="space-y-1">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Trainee's explanation</span>
            <div className="min-h-[80px] rounded-md border bg-white/60 px-3 py-2 text-sm whitespace-pre-wrap">
              {row.reason || <span className="italic text-muted-foreground">(no explanation provided)</span>}
            </div>
          </div>
        )}

        {history.length > 0 && (
          <div className="space-y-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Daily attendance history ({history.length})
            </span>
            <div className="space-y-2">
              {history.map((h, i) => (
                <div key={i} className="rounded-md border bg-white/40 px-3 py-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                    {h.date}{h.day_number ? ` · Day ${h.day_number}` : ""} ·{" "}
                    <span className={h.status === "late" ? "text-orange-700" : h.status === "absent" ? "text-red-700" : "text-emerald-700"}>
                      {h.status}
                    </span>
                  </div>
                  {h.reason && h.reason.trim() ? (
                    <div className="mt-1 text-sm whitespace-pre-wrap">
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Reason: </span>
                      {h.reason}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          </div>
        )}
        </div>
        <div className="flex justify-end gap-2 p-4 border-t">
          <button onClick={onClose} className="rounded-md border px-3 py-1.5 text-sm">Close</button>
        </div>
        <Lightbox src={zoomImg} onClose={() => setZoomImg(null)} />
      </div>
    </div>
  );
}

function _EndOfBatchReminderImpl({ endDate, today, onArchive }: { endDate: string | null; today: string; onArchive: () => void }) {
  const ws = getWsId();
  const storageKey = `batch-end-ack:${ws}:${endDate || "none"}`;
  const [acked, setAcked] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return window.localStorage.getItem(storageKey) === "1";
  });
  useEffect(() => {
    if (typeof window === "undefined") return;
    setAcked(window.localStorage.getItem(storageKey) === "1");
  }, [storageKey]);
  if (!endDate) return null;
  if (today <= endDate) return null;
  if (acked) return null;
  const ackAndArchive = () => {
    window.localStorage.setItem(storageKey, "1");
    setAcked(true);
    onArchive();
  };
  const ackDismiss = () => {
    window.localStorage.setItem(storageKey, "1");
    setAcked(true);
  };
  return (
    <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 shadow-sm animate-fade-in-up">
      <div className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <Package className="mt-0.5 h-5 w-5 flex-shrink-0 text-amber-700" />
          <div>
            <p className="text-sm font-bold uppercase tracking-wide text-amber-900">Batch appears complete</p>
            <p className="text-xs text-amber-800">
              End date ({endDate}) has passed. Archive this batch to save a snapshot and start fresh, or dismiss to keep working.
            </p>
          </div>
        </div>
        <div className="flex gap-2 sm:flex-shrink-0">
          <button onClick={ackDismiss} className="rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100">
            Dismiss
          </button>
          <button onClick={ackAndArchive} className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-white hover:bg-amber-700">
            Go to Batches
          </button>
        </div>
      </div>
    </div>
  );
}

function BatchesTab({ country }: { country: string }) {
  const [rows, setRows] = useState<BatchArchive[]>([]);
  const [busy, setBusy] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [confirmName, setConfirmName] = useState<string | null>(null);
  const [batchName, setBatchName, batchNameLoaded] = useSetting<string>("current_batch_name", "");
  const [batchNameDraft, setBatchNameDraft] = useState("");
  useEffect(() => { if (batchNameLoaded) setBatchNameDraft(batchName); }, [batchName, batchNameLoaded]);

  async function reload() {
    try { setRows(await listBatches()); } catch (e) { console.error(e); }
  }

  useEffect(() => { reload(); }, []);

  async function openArchiveDialog() {
    // Auto-detect next batch number from previously archived batch names
    // (e.g. "Batch 11 — Nigeria" ⇒ suggest "Batch 12 — <country>"). Falls
    // back to nextBatchSeq when no prior name has a number.
    const rowsNow = rows.length ? rows : await listBatches();
    let nextNum: number | null = null;
    for (const r of rowsNow) {
      const m = r.name.match(/\bBatch\s+(\d+)/i) || r.name.match(/(\d+)/);
      if (m) { nextNum = parseInt(m[1], 10) + 1; break; }
    }
    if (nextNum == null) nextNum = await nextBatchSeq();
    const c = countryByCode(country);
    const suggested = batchName.trim() || `Batch ${nextNum}${c ? ` — ${c.name}` : ""}`;
    setConfirmName(suggested);
  }


  async function doArchive() {
    if (!confirmName?.trim()) return;
    if (!confirm(`Archive current batch as "${confirmName.trim()}"? This will save a snapshot and CLEAR the live trainees, submissions, evaluations, and chat for this workspace.`)) return;
    setBusy(true);
    try {
      await archiveCurrentBatch(confirmName.trim());
      setConfirmName(null);
      await setBatchName("");
      setBatchNameDraft("");
      await reload();
    } catch (e: any) {
      alert("Failed to archive: " + (e?.message || String(e)));
    } finally { setBusy(false); }
  }

  async function onDelete(row: BatchArchive) {
    if (!confirm(`Delete archived batch "${row.name}" permanently?`)) return;
    await deleteBatch(row.id);
    reload();
  }

  async function onRename(row: BatchArchive) {
    const name = prompt("Rename batch:", row.name);
    if (!name || name.trim() === row.name) return;
    await renameBatch(row.id, name.trim());
    reload();
  }

  return (
    <div className="space-y-4">
      <div className="glass-panel p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold tracking-tight flex items-center gap-2"><Package className="h-5 w-5" /> Batches</h2>
          <p className="text-xs text-muted-foreground">Snapshot a finished training and clear live data for the next batch. Old batches remain viewable below.</p>
        </div>
        <button onClick={openArchiveDialog} disabled={busy}
          className="inline-flex items-center gap-2 rounded-lg btn-glossy px-4 py-2 text-sm font-semibold text-white shadow disabled:opacity-50">
          <Archive className="h-4 w-4" /> Archive current batch
        </button>
      </div>

      <div className="glass-panel p-4 space-y-2">
        <label className="block text-xs font-semibold uppercase tracking-wider text-primary/80">Current batch name</label>
        <div className="flex flex-wrap gap-2">
          <input
            value={batchNameDraft}
            onChange={(e) => setBatchNameDraft(e.target.value)}
            placeholder="e.g. Batch 12 — Nigeria (July 2026)"
            className="flex-1 min-w-[220px] rounded-lg glass-chip px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
          />
          <button
            onClick={() => setBatchName(batchNameDraft.trim())}
            disabled={batchNameDraft.trim() === batchName}
            className="rounded-lg btn-glossy px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
          >Save</button>
          {batchName && (
            <button
              onClick={() => { setBatchName(""); setBatchNameDraft(""); }}
              className="rounded-lg glass-chip px-3 py-1.5 text-xs hover:bg-white/80"
            >Clear</button>
          )}
        </div>
        <p className="text-[11px] text-muted-foreground">
          Shown in the admin header so you always know which batch is live. It's also prefilled when you archive, then cleared automatically so the next batch starts fresh.
        </p>
      </div>

      {rows.length === 0 ? (
        <div className="glass-panel p-8 text-center text-sm text-muted-foreground">No archived batches yet.</div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((r) => (
            <div key={r.id} className="glass-panel p-4 flex flex-col gap-2">
              <button onClick={() => setOpenId(r.id)}
                className="text-left rounded-lg btn-glossy px-3 py-2 text-sm font-bold uppercase tracking-wide text-white shadow hover:brightness-110 transition">
                {r.name}
              </button>
              <div className="text-[11px] text-muted-foreground">
                {new Date(r.archived_at).toLocaleString()} · {r.trainee_count} trainees · {r.submission_count} submissions
              </div>
              <div className="flex gap-2 text-xs">
                <button onClick={() => onRename(r)} className="glass-chip rounded px-2 py-1 hover:bg-white/80">Rename</button>
                <button onClick={() => onDelete(r)} className="glass-chip rounded px-2 py-1 text-red-600 hover:bg-red-50">Delete</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {confirmName !== null && (
        <Modal title="Archive current batch" onClose={() => setConfirmName(null)}>
          <div className="space-y-3">
            <label className="block text-xs font-semibold">Batch name</label>
            <input value={confirmName} onChange={(e) => setConfirmName(e.target.value)}
              className="w-full rounded-lg glass-chip px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring" autoFocus />
            <p className="text-xs text-muted-foreground">
              This saves everything for this workspace (trainees, submissions, evaluations, chat, schedule) into a read-only snapshot, then clears the live data so you can upload the next CSV.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setConfirmName(null)} className="rounded-lg glass-chip px-3 py-1.5 text-xs hover:bg-white/80">Cancel</button>
              <button onClick={doArchive} disabled={busy || !confirmName.trim()}
                className="rounded-lg btn-glossy px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">
                {busy ? "Archiving…" : "Archive & wipe live data"}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {openId && <BatchViewerModal id={openId} onClose={() => setOpenId(null)} />}
    </div>
  );
}

function BatchViewerModal({ id, onClose }: { id: string; onClose: () => void }) {
  const [batch, setBatch] = useState<BatchArchive | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<BatchSnapshot | null>(null);
  const [saving, setSaving] = useState(false);
  const [exitPrompt, setExitPrompt] = useState(false);

  useEffect(() => {
    let alive = true;
    loadBatch(id).then((b) => { if (alive) setBatch(b); }).catch(console.error);
    return () => { alive = false; };
  }, [id]);

  const startEdit = () => {
    if (!batch) return;
    setDraft(JSON.parse(JSON.stringify(batch.snapshot)));
    setEditing(true);
  };
  const dirty = !!(editing && draft && batch && JSON.stringify(draft) !== JSON.stringify(batch.snapshot));
  const saveEdit = async () => {
    if (!batch || !draft) return;
    setSaving(true);
    try {
      await updateBatchSnapshot(batch.id, draft);
      setBatch({ ...batch, snapshot: draft, trainee_count: draft.trainees.length, submission_count: draft.task_submissions.length });
      setEditing(false);
      setDraft(null);
    } catch (e: any) {
      alert("Failed to save: " + (e?.message || e));
    } finally {
      setSaving(false);
    }
  };
  const attemptExit = () => {
    if (dirty) { setExitPrompt(true); return; }
    onClose();
  };
  const saveAndExit = async () => { await saveEdit(); onClose(); };
  const exitWithoutSaving = () => { setEditing(false); setDraft(null); setExitPrompt(false); onClose(); };

  const downloadRestorePoint = () => {
    if (!batch) return;
    const payload = {
      version: 3,
      created_at: new Date().toISOString(),
      workspace_id: batch.workspace_id,
      categories: ["csv_imports","evaluations","corrections","trainee_checklists","location","schedule"],
      tables: {
        trainees: batch.snapshot.trainees || [],
        training_schedule: batch.snapshot.training_schedule || [],
        admin_evaluations: batch.snapshot.admin_evaluations || [],
        task_submissions: batch.snapshot.task_submissions || [],
        app_settings: batch.snapshot.app_settings || [],
      },
    };
    const bytes = new TextEncoder().encode(JSON.stringify(payload));
    let bin = ""; bytes.forEach((b) => (bin += String.fromCharCode(b)));
    const code = "LVBACKUP::v3::" + btoa(bin);
    const safeName = (batch.name || "batch").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase();
    downloadBackup(code, `${safeName}-restore-point.lvbackup`);
  };

  // Snapshot the archive context provides to every embedded tab.
  // Live tabs always read from `draft ?? snapshot` — that way "Edit mode"
  // only affects local state until Save.
  const activeSnapshot: BatchSnapshot | null = draft ?? batch?.snapshot ?? null;

  const upsertEval = (traineeId: string, day: number, patch: Record<string, any>) => {
    setDraft((prev) => {
      const base = prev ?? (batch ? JSON.parse(JSON.stringify(batch.snapshot)) as BatchSnapshot : null);
      if (!base) return prev;
      const evals = base.admin_evaluations || [];
      const idx = evals.findIndex((e: any) => e.trainee_id === traineeId && e.day_number === day);
      const nextEvals = evals.slice();
      if (idx >= 0) {
        nextEvals[idx] = { ...evals[idx], ...patch, checked_at: new Date().toISOString() };
      } else {
        nextEvals.push({
          id: (crypto as any).randomUUID?.() || `${traineeId}-${day}-${Date.now()}`,
          workspace_id: batch?.workspace_id,
          trainee_id: traineeId,
          day_number: day,
          verified_tasks: {},
          corrections: [],
          mistake_images: {},
          checked_at: new Date().toISOString(),
          ...patch,
        });
      }
      return { ...base, admin_evaluations: nextEvals };
    });
    // Kicking dirty detection into edit mode if not yet started.
    setEditing(true);
  };

  const ctx: ArchiveCtx | null = batch && activeSnapshot
    ? {
        archiveId: batch.id,
        workspaceId: batch.workspace_id,
        snapshot: activeSnapshot,
        editing,
        updateEvaluation: upsertEval,
      }
    : null;

  const blueHeader = (
    <div className="flex items-center justify-between p-3 text-primary-foreground" style={{ background: "var(--gradient-primary)" }}>
      <div className="min-w-0">
        <p className="text-[10px] uppercase tracking-widest text-primary-foreground/80">Batch name</p>
        <h2 className="text-base md:text-lg font-extrabold tracking-tight truncate">{batch?.name || "Loading…"}</h2>
        {batch && (
          <p className="text-[10px] text-primary-foreground/75">
            Archived {new Date(batch.archived_at).toLocaleString()} · {editing ? <span className="font-semibold text-amber-200">EDIT MODE</span> : "read-only"}
          </p>
        )}
      </div>
      <div className="flex items-center gap-2">
        {!editing ? (
          <button onClick={startEdit} disabled={!batch} className="rounded-md bg-white/15 hover:bg-white/25 px-3 py-1.5 text-xs font-semibold ring-1 ring-white/30 disabled:opacity-50">
            <Edit2 className="inline h-3.5 w-3.5 mr-1" /> Edit mode
          </button>
        ) : (
          <button onClick={saveEdit} disabled={saving} className="rounded-md bg-emerald-500 hover:bg-emerald-400 px-3 py-1.5 text-xs font-bold shadow disabled:opacity-60">
            {saving ? "Saving…" : "Save"}
          </button>
        )}
        <button onClick={downloadRestorePoint} disabled={!batch} className="rounded-md bg-white/15 hover:bg-white/25 px-3 py-1.5 text-xs font-semibold ring-1 ring-white/30 disabled:opacity-50">
          Get restore point
        </button>
        <button onClick={attemptExit} className="rounded-md bg-red-500 hover:bg-red-400 px-3 py-1.5 text-xs font-bold shadow">
          Exit
        </button>
      </div>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-7xl h-[95vh] glass-panel flex flex-col overflow-hidden">
        {ctx ? (
          <ArchiveContext.Provider value={ctx}>
            <div className="flex-1 overflow-auto">
              <AdminPanel onLogout={attemptExit} embedded={blueHeader} />
            </div>
          </ArchiveContext.Provider>
        ) : (
          <>
            {blueHeader}
            <div className="flex-1 grid place-items-center text-sm text-muted-foreground">Loading…</div>
          </>
        )}
      </div>

      {exitPrompt && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/70 p-4">
          <div className="glass-panel max-w-md p-5">
            <h3 className="text-base font-bold">Unsaved changes</h3>
            <p className="mt-1 text-sm text-muted-foreground">You made changes in Edit mode. If you exit now, they will not be recorded.</p>
            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => setExitPrompt(false)} className="rounded glass-chip px-3 py-1.5 text-xs font-semibold hover:bg-white/80">Keep editing</button>
              <button onClick={exitWithoutSaving} className="rounded bg-red-500 hover:bg-red-400 text-white px-3 py-1.5 text-xs font-bold shadow">Exit without saving</button>
              <button onClick={saveAndExit} disabled={saving} className="rounded bg-emerald-500 hover:bg-emerald-400 text-white px-3 py-1.5 text-xs font-bold shadow disabled:opacity-60">
                {saving ? "Saving…" : "Save and exit"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// (ArchiveEvaluateModal removed — the real EvaluateModal is now the single
// source of truth via the ArchiveContext.)

// ---------------- SCHEDULE POSTER ----------------
function SchedulePoster({ schedule }: { schedule: ScheduleConfig }) {
  const coachDays = schedule.coach_days || 6;
  const traineeDays = schedule.trainee_days || 6;
  const col = (label: string, country: string, times: Record<number, string>) => {
    const c = countryByCode(country);
    const dayCount = label === "Coach" ? coachDays : traineeDays;
    const arr = Array.from({ length: dayCount }, (_, i) => i + 1);
    return (
      <div className="flex-1 glass-card p-2.5">
        <p className="text-[10px] uppercase tracking-wider text-primary/80 font-semibold">{label} schedule</p>
        <p className="text-xs font-bold truncate">{c?.flag} {c?.name || country} <span className="font-mono text-[10px] text-muted-foreground">({c?.tzLabel})</span></p>
        <div className="mt-1.5 grid grid-cols-2 gap-x-4 gap-y-0.5 text-[11px] font-mono">
          {arr.map((d) => (
            <div key={d} className="flex items-center gap-1.5 border-b border-white/40 py-0.5">
              <span className="text-muted-foreground">D{d}</span>
              <span className="font-semibold">{formatTime12(times?.[d] || "09:00")}</span>
            </div>
          ))}
        </div>
      </div>
    );
  };
  return (
    <div className="glass-panel p-2.5">
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <p className="text-base md:text-lg font-extrabold tracking-tight bg-gradient-to-b from-slate-800 to-primary bg-clip-text text-transparent">TRAINING SCHEDULE</p>
        <p className="text-[11px] text-muted-foreground">
          {schedule.start_date || "—"} → {schedule.end_date || "—"}
        </p>
      </div>
      <div className="flex gap-2">
        {col("Coach", schedule.coach_country, schedule.coach_times)}
        {col("Trainees", schedule.trainee_country, schedule.trainee_times)}
      </div>
    </div>
  );
}

// ---------------- RESTORE POINT MODAL ----------------
function BackupModal({ mode, file, onClose }: { mode: "save" | "restore"; file: File | null; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string>("");
  const [confirmingRestore, setConfirmingRestore] = useState(false);
  const defaultFilename = useMemo(() => {
    const d = new Date();
    const months = ["January","February","March","April","May","June","July","August","September","October","November","December"];
    const m = months[d.getMonth()];
    const day = d.getDate();
    const year = d.getFullYear();
    let h = d.getHours();
    const ap = h >= 12 ? "pm" : "am";
    h = ((h + 11) % 12) + 1;
    const mm = String(d.getMinutes()).padStart(2, "0");
    return `${m}${day},${year}-${String(h).padStart(2,"0")}:${mm}${ap}-checklists-evaluation`;
  }, []);
  const [filename, setFilename] = useState(defaultFilename);

  const run = async () => {
    setBusy(true);
    setStatus("Starting…");
    try {
      if (mode === "save") {
        const { code, storageWarnings } = await createBackup(["everything"], (p) => {
          if (p.phase === "tables") setStatus(`Reading ${p.table} (${p.index}/${p.total})…`);
          else if (p.phase === "storage") setStatus(p.total ? `Downloading uploaded files (${p.done}/${p.total})…` : "Skipping files…");
          else setStatus("Packaging file…");
        });
        const fname = (filename.trim() || defaultFilename).replace(/\.lvbackup$/i, "") + ".lvbackup";
        downloadBackup(code, fname);
        alert(
          `Full restore point saved as ${fname}.` +
          (storageWarnings.length ? `\n\nSome uploaded files could not be included:\n${storageWarnings.slice(0, 10).map((s) => `  • ${s}`).join("\n")}` : "")
        );
        onClose();
      } else if (file) {
        const text = await file.text();
        setStatus("Restoring records…");
        const { counts, storage, warnings } = await restoreBackup(text, ["everything"], (p) => {
          if (p.phase === "storage") setStatus(p.total ? `Uploading files (${p.done}/${p.total})…` : "Finishing…");
        });
        const summary = Object.entries(counts).map(([k, v]) => `  • ${k}: ${v}`).join("\n");
        alert(
          `Full restore complete:\n${summary}\n  • uploaded files: ${storage.restored}${storage.failed ? ` (${storage.failed} failed)` : ""}` +
          (warnings.length ? `\n\nWarnings:\n${warnings.slice(0, 10).map((s) => `  • ${s}`).join("\n")}` : "") +
          "\n\nReloading…"
        );
        location.reload();
      }
    } catch (e: any) {
      alert(`Failed: ${e.message || e}`);
    } finally {
      setBusy(false);
      setStatus("");
    }
  };

  return (
    <Modal title={mode === "save" ? "Generate restore point" : `Import restore point — ${file?.name || ""}`} onClose={onClose}>
      <p className="text-xs text-muted-foreground mb-3">
        {mode === "save"
          ? "This will save one full restore point for all trainee work, uploads, admin records, settings, logs, and coach records."
          : "This will restore the full file and replace the current workspace data."}
      </p>
      {mode === "save" && (
        <label className="block text-sm mb-3">
          <span className="font-semibold">Filename</span>
          <div className="mt-1 flex items-center gap-2">
            <input value={filename} onChange={(e) => setFilename(e.target.value)}
              className="flex-1 rounded-lg glass-chip px-3 py-2 text-sm font-mono outline-none focus:ring-2 focus:ring-ring" />
            <span className="text-xs text-muted-foreground">.lvbackup</span>
          </div>
        </label>
      )}
      <div className="rounded-lg border border-primary/40 bg-primary/10 px-3 py-2 text-sm font-semibold">
        Full restore point: all data and uploaded files
      </div>
      {mode === "restore" && confirmingRestore ? (
        <div className="mt-4 space-y-2">
          <div className="rounded-lg border-2 border-red-500 bg-red-50 px-3 py-3 text-sm text-red-900">
            <p className="font-bold mb-1">⚠ This will WIPE and REPLACE everything in this workspace:</p>
            <p>All trainees, trainee work/uploads, admin records, settings, logs, coach records, and saved uploads will be replaced with the contents of <span className="font-mono">{file?.name}</span>.</p>
            <p className="mt-2 font-bold">This cannot be undone. Are you sure?</p>
          </div>
          <div className="flex gap-2">
            <button onClick={() => setConfirmingRestore(false)} disabled={busy}
              className="flex-1 rounded-lg glass-chip px-3 py-2 text-sm font-semibold disabled:opacity-50">
              Cancel
            </button>
            <button onClick={run} disabled={busy}
              className="flex-1 rounded-lg bg-red-600 text-white hover:bg-red-700 px-3 py-2 text-sm font-semibold disabled:opacity-50">
              {busy ? "Restoring…" : "YES, RESTORE NOW"}
            </button>
          </div>
        </div>
      ) : (
        <button
          onClick={mode === "restore" ? () => setConfirmingRestore(true) : run}
          disabled={busy}
          className="mt-4 w-full rounded-lg btn-glossy px-3 py-2 text-sm font-semibold disabled:opacity-50">
          {busy ? "Working…" : mode === "save" ? "Generate & download" : "Restore full backup"}
        </button>
      )}
      {busy && status && (
        <div className="mt-2 text-xs text-muted-foreground text-center">{status}</div>
      )}
    </Modal>
  );
}

// ---------------- TRAINEES TAB ----------------

function TraineesTab({ country, day, setDay }: { country: string; day: number; setDay: (d: number) => void }) {
  const archive = useArchive();
  const isMobile = useIsMobile();
  const [trainees, setTrainees] = useState<Trainee[]>([]);
  const [sortAZ, setSortAZ] = useState(false);
  const [reorderMode, setReorderMode] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [editTrainee, setEditTrainee] = useState<Trainee | null>(null);
  const [inspectTrainee, setInspectTrainee] = useState<Trainee | null>(null);
  const [evalTrainee, setEvalTrainee] = useState<Trainee | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [schedule] = useSetting<ScheduleConfig>("schedule_config", DEFAULT_SCHEDULE);
  const [lockedDate, setLockedDate] = useSetting<string | null>(
    "checklist_locked_date",
    null,
  );
  const traineeToday = nowInCountry(schedule.trainee_country).date;
  const isLockedToday = lockedDate === traineeToday;

  const reload = async () => {
    if (archive) { setTrainees((archive.snapshot.trainees || []) as Trainee[]); return; }
    const { data } = await supabase.from("trainees").select("*").eq("workspace_id", getWsId()).is("removed_at", null).order("sort_order").order("created_at");
    setTrainees(data || []);
  };
  useEffect(() => { reload(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [archive?.snapshot]);

  const sorted = useMemo(() => {
    const arr = [...trainees];
    if (reorderMode) {
      arr.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
    } else if (sortAZ) {
      arr.sort((a, b) => a.full_name.localeCompare(b.full_name));
    }
    return arr;
  }, [trainees, sortAZ, reorderMode]);

  const enterReorder = async () => {
    setSortAZ(false);
    if (!archive) {
      const arr = [...trainees].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
      const ws = getWsId();
      const updates = arr
        .map((t, i) => (t.sort_order !== i ? { id: t.id, i } : null))
        .filter(Boolean) as { id: string; i: number }[];
      await Promise.all(
        updates.map((u) => supabase.from("trainees").update({ sort_order: u.i }).eq("id", u.id).eq("workspace_id", ws)),
      );
      setTrainees(arr.map((t, i) => ({ ...t, sort_order: i })));
    }
    setReorderMode(true);
  };

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 3 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 120, tolerance: 5 } }),
  );

  const handleDragEnd = async (e: DragEndEvent) => {
    const { active, over } = e;
    if (!over || active.id === over.id || archive) return;
    const oldIdx = sorted.findIndex((t) => t.id === active.id);
    const newIdx = sorted.findIndex((t) => t.id === over.id);
    if (oldIdx < 0 || newIdx < 0) return;
    const newOrder = arrayMove(sorted, oldIdx, newIdx);
    const posById = new Map(newOrder.map((t, i) => [t.id, i]));
    setTrainees((prev) => prev.map((t) => ({ ...t, sort_order: posById.get(t.id) ?? t.sort_order })));
    const ws = getWsId();
    await Promise.all(
      newOrder.map((t, i) =>
        supabase.from("trainees").update({ sort_order: i }).eq("id", t.id).eq("workspace_id", ws),
      ),
    );
  };

  const handleCSV = async (file: File) => {
    let text = await file.text();
    // Strip UTF-8 BOM if present
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    // Auto-detect delimiter (comma vs semicolon vs tab) from the header line
    const firstLine = text.split(/\r?\n/, 1)[0] || "";
    const counts = { ",": 0, ";": 0, "\t": 0 } as Record<string, number>;
    let insideQ = false;
    for (const ch of firstLine) {
      if (ch === '"') insideQ = !insideQ;
      else if (!insideQ && (ch === "," || ch === ";" || ch === "\t")) counts[ch]++;
    }
    const DELIM =
      counts["\t"] > counts[","] && counts["\t"] >= counts[";"] ? "\t" :
      counts[";"] > counts[","] ? ";" : ",";
    // Parse CSV honoring quoted fields (values may contain commas, escaped quotes as "").
    const parseCSV = (input: string): string[][] => {
      const out: string[][] = [];
      let row: string[] = [];
      let cur = "";
      let inQuotes = false;
      for (let i = 0; i < input.length; i++) {
        const ch = input[i];
        if (inQuotes) {
          if (ch === '"') {
            if (input[i + 1] === '"') { cur += '"'; i++; }
            else inQuotes = false;
          } else cur += ch;
        } else {
          if (ch === '"') inQuotes = true;
          else if (ch === DELIM) { row.push(cur); cur = ""; }
          else if (ch === "\n" || ch === "\r") {
            if (ch === "\r" && input[i + 1] === "\n") i++;
            row.push(cur); cur = "";
            if (row.some((c) => c.length > 0)) out.push(row);
            row = [];
          } else cur += ch;
        }
      }
      if (cur.length > 0 || row.length > 0) { row.push(cur); if (row.some((c) => c.length > 0)) out.push(row); }
      return out;
    };
    const table = parseCSV(text);
    if (table.length < 2) { reload(); return; }
    const header = table[0];
    const rows = table.slice(1);
    const cols = header.map((c) => c.trim().toLowerCase());
    const idx = (n: string) => cols.indexOf(n);
    const iName = idx("full name");
    const iEmail = idx("claiming email");
    const iSrc = idx("source id");
    const iTu1E = idx("tu1 email");
    const iTu1P = idx("tu1 password");
    const iTu2E = idx("tu2 email");
    const iTu2P = idx("tu2 password");
    const parsed = rows.map((cells, i) => {
      const get = (n: number) => (n >= 0 && cells[n] != null ? String(cells[n]).trim() : "");
      return {
        full_name: get(iName),
        claiming_email: get(iEmail),
        source_id: get(iSrc),
        tu1_email: iTu1E >= 0 ? get(iTu1E) || null : null,
        tu1_password: iTu1P >= 0 ? get(iTu1P) || null : null,
        tu2_email: iTu2E >= 0 ? get(iTu2E) || null : null,
        tu2_password: iTu2P >= 0 ? get(iTu2P) || null : null,
        // Leave null so the trainee follows the workspace default from Setup.
        // Coaches can override per-trainee via Edit info → country.
        country: null as string | null,
        sort_order: trainees.length + i,
      };
    }).filter((t) => t.full_name || t.claiming_email || t.source_id);
    if (!parsed.length) { reload(); return; }
    const ws = getWsId();
    // Fetch existing trainees in this workspace to match by (source_id, full_name).
    const { data: existing } = await supabase
      .from("trainees")
      .select("id, full_name, source_id, claiming_email")
      .eq("workspace_id", ws);
    const norm = (s: string | null | undefined) => (s || "").trim().toLowerCase();
    const bySrc = new Map<string, string>();
    const byName = new Map<string, string>();
    const byEmail = new Map<string, string>();
    (existing || []).forEach((t) => {
      if (t.source_id) bySrc.set(norm(t.source_id), t.id);
      if (t.full_name) byName.set(norm(t.full_name), t.id);
      if (t.claiming_email) byEmail.set(norm(t.claiming_email), t.id);
    });
    const toUpdate: { id: string; row: (typeof parsed)[number] }[] = [];
    const toInsert: typeof parsed = [];
    const usedIds = new Set<string>();
    for (const row of parsed) {
      const matchId =
        (row.source_id ? bySrc.get(norm(row.source_id)) : undefined) ||
        (row.full_name ? byName.get(norm(row.full_name)) : undefined) ||
        (row.claiming_email ? byEmail.get(norm(row.claiming_email)) : undefined);
      if (matchId && !usedIds.has(matchId)) {
        usedIds.add(matchId);
        toUpdate.push({ id: matchId, row });
      } else {
        toInsert.push(row);
      }
    }
    const label = `Import CSV (${toInsert.length} new, ${toUpdate.length} updated)`;
    const { error } = await withUndo(label, async () => {
      for (const u of toUpdate) {
        // Skip empty fields so a blank cell in the new CSV never wipes existing data.
        const patch: TablesUpdate<"trainees"> = {};
        if (u.row.full_name) patch.full_name = u.row.full_name;
        if (u.row.claiming_email) patch.claiming_email = u.row.claiming_email;
        if (u.row.source_id) patch.source_id = u.row.source_id;
        // Never overwrite an existing per-trainee country override from a CSV import.
        if (u.row.tu1_email) patch.tu1_email = u.row.tu1_email;
        if (u.row.tu1_password) patch.tu1_password = u.row.tu1_password;
        if (u.row.tu2_email) patch.tu2_email = u.row.tu2_email;
        if (u.row.tu2_password) patch.tu2_password = u.row.tu2_password;
        if (Object.keys(patch).length === 0) continue;
        const res = await supabase.from("trainees").update(patch).eq("workspace_id", ws).eq("id", u.id);
        if (res.error) return res;
      }
      if (toInsert.length) {
        return await supabase.from("trainees").insert(toInsert.map((r) => ({ ...r, workspace_id: ws })));
      }
      return { error: null } as any;
    });
    if (error) alert(error.message);
    else alert(`CSV imported — ${toInsert.length} new, ${toUpdate.length} updated.`);
    reload();
  };

  const deleteAll = async () => {
    if (!confirm("Delete ALL trainees? This cannot be undone.")) return;
    await withUndo("Delete all trainees", () =>
      supabase.from("trainees").delete().eq("workspace_id", getWsId()).neq("id", "00000000-0000-0000-0000-000000000000"),
    );
    reload();
  };

  const deleteOne = async (id: string) => {
    if (!confirm("Delete this trainee?")) return;
    await withUndo("Delete trainee", () =>
      supabase.from("trainees").delete().eq("workspace_id", getWsId()).eq("id", id),
    );
    reload();
  };

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd} modifiers={[restrictToVerticalAxis, restrictToParentElement]}>
    <div className="space-y-4">
      {!archive && <div className="glass-card px-3 py-2 flex flex-wrap items-center gap-2">
        <button onClick={() => fileRef.current?.click()}
          className="inline-flex items-center gap-1.5 rounded-lg btn-glossy px-2.5 py-1.5 text-xs font-semibold">
          <Upload className="h-3.5 w-3.5" /> Upload CSV
        </button>
        <input ref={fileRef} type="file" accept=".csv" className="hidden"
          onChange={(e) => e.target.files?.[0] && handleCSV(e.target.files[0])} />
        <button onClick={() => setAddOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg glass-chip px-2.5 py-1.5 text-xs hover:bg-white/80">
          <Plus className="h-3.5 w-3.5" /> Add trainee
        </button>
        <button onClick={deleteAll}
          className="ml-auto inline-flex items-center gap-1.5 rounded-lg btn-glossy-red px-2.5 py-1.5 text-xs font-semibold">
          <Trash2 className="h-3.5 w-3.5" /> Delete all
        </button>
        <span className="basis-full text-[10px] text-muted-foreground">CSV headers: FULL NAME, CLAIMING EMAIL, SOURCE ID, TU1 EMAIL, TU1 PASSWORD, TU2 EMAIL, TU2 PASSWORD</span>
      </div>}

      <div className="flex items-center justify-between">
        <p className="font-bold">{trainees.length} trainees</p>
        <div className="flex items-center gap-1.5">
          {!archive && (
            <button
              onClick={() => setLockedDate(isLockedToday ? null : traineeToday)}
              title={`Lock the checklists for today only (${traineeToday}, trainee timezone). Tomorrow will follow the normal 1‑hour‑after‑start unlock rule.`}
              className={`mr-2 inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold ${isLockedToday ? "btn-glossy-red" : "btn-glossy"}`}
            >
              {isLockedToday
                ? (<><Unlock className="h-3.5 w-3.5" /> UNLOCK THE CHECKLISTS</>)
                : (<><Lock className="h-3.5 w-3.5" /> LOCK THE CHECKLISTS</>)}
            </button>
          )}
          <button onClick={() => setSortAZ((s) => !s)} disabled={reorderMode} className="rounded-lg glass-chip px-2 py-1 text-xs hover:bg-white/80 disabled:opacity-50">
            {sortAZ ? "Default order" : "Sort A–Z"}
          </button>
          {!archive && (
            <button
              onClick={() => (reorderMode ? setReorderMode(false) : enterReorder())}
              className={`rounded-lg px-2 py-1 text-xs font-semibold ${reorderMode ? "btn-glossy" : "glass-chip hover:bg-white/80"}`}
              title="Manually reorder trainees"
            >
              {reorderMode ? "Done reordering" : "↕ Reorder"}
            </button>
          )}
        </div>
      </div>

      {/* Desktop table */}
      {!isMobile && !reorderMode && (
        <div className="overflow-x-auto glass-card">
          <table className="w-full text-sm">
            <thead className="bg-primary/5 backdrop-blur">
              <tr>
                {reorderMode && <th className="w-8 px-2 py-2"></th>}
                <th className="px-3 py-2 text-left">SOURCE ID</th>
                <th className="px-3 py-2 text-left">FULL NAME</th>
                <th className="px-3 py-2 text-left">EMAIL</th>
                <th className="px-3 py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
                {sorted.map((t) => (
                  <tr key={t.id} className="border-t border-white/40 hover:bg-white/40">
                    <td className="px-3 py-2 font-mono">{t.source_id}</td>
                    <td className="px-3 py-2">{t.full_name}</td>
                    <td className="px-3 py-2">{t.claiming_email}</td>
                    <td className="px-3 py-2">
                      <div className="flex justify-end gap-1 flex-wrap">
                        {!archive && (
                          <button onClick={() => setEditTrainee(t)} className="inline-flex items-center gap-1 rounded-md glass-chip px-2 py-1 text-xs hover:bg-white/80">
                            <UserCircle2 className="h-3 w-3" /> Edit info
                          </button>
                        )}
                        <button onClick={() => setInspectTrainee(t)} className="inline-flex items-center gap-1 rounded-md glass-chip px-2 py-1 text-xs hover:bg-white/80">
                          <Edit3 className="h-3 w-3" /> inspect
                        </button>
                        <button onClick={() => setEvalTrainee(t)} className="inline-flex items-center gap-1 rounded-md btn-glossy px-2 py-1 text-xs font-semibold">
                          <Check className="h-3 w-3" /> EVALUATE
                        </button>
                        {!archive && (
                          <button onClick={() => deleteOne(t.id)} className="inline-flex items-center gap-1 rounded-md btn-glossy-red px-2 py-1 text-xs font-semibold">
                            <Trash2 className="h-3 w-3" /> Delete
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}

      {!isMobile && reorderMode && (
        <div className="glass-card overflow-hidden text-sm">
          <div className="grid grid-cols-[2rem_8rem_minmax(10rem,1fr)_minmax(14rem,1.25fr)_auto] items-center bg-primary/5 px-3 py-2 text-xs font-bold uppercase">
            <span />
            <span>SOURCE ID</span>
            <span>FULL NAME</span>
            <span>EMAIL</span>
            <span className="text-right">Actions</span>
          </div>
          <SortableContext items={sorted.map((t) => t.id)} strategy={verticalListSortingStrategy}>
            {sorted.map((t) => (
              <SortableTraineeDesktopRow key={t.id} id={t.id} enabled={reorderMode}>
                <span data-drag-handle className="inline-flex cursor-grab active:cursor-grabbing touch-none p-1 rounded hover:bg-white/60 text-muted-foreground">
                  <GripVertical className="h-4 w-4" />
                </span>
                <span className="min-w-0 truncate font-mono">{t.source_id}</span>
                <span className="min-w-0 truncate">{t.full_name}</span>
                <span className="min-w-0 truncate">{t.claiming_email}</span>
                <span className="flex justify-end gap-1 flex-wrap">
                  {!archive && (
                    <button onClick={() => setEditTrainee(t)} className="inline-flex items-center gap-1 rounded-md glass-chip px-2 py-1 text-xs hover:bg-white/80">
                      <UserCircle2 className="h-3 w-3" /> Edit info
                    </button>
                  )}
                  <button onClick={() => setInspectTrainee(t)} className="inline-flex items-center gap-1 rounded-md glass-chip px-2 py-1 text-xs hover:bg-white/80">
                    <Edit3 className="h-3 w-3" /> inspect
                  </button>
                  <button onClick={() => setEvalTrainee(t)} className="inline-flex items-center gap-1 rounded-md btn-glossy px-2 py-1 text-xs font-semibold">
                    <Check className="h-3 w-3" /> EVALUATE
                  </button>
                  {!archive && (
                    <button onClick={() => deleteOne(t.id)} className="inline-flex items-center gap-1 rounded-md btn-glossy-red px-2 py-1 text-xs font-semibold">
                      <Trash2 className="h-3 w-3" /> Delete
                    </button>
                  )}
                </span>
              </SortableTraineeDesktopRow>
            ))}
          </SortableContext>
        </div>
      )}

      {/* Mobile stacked list */}
      {isMobile && <div className="flex flex-col gap-2">
        <SortableContext items={sorted.map((t) => t.id)} strategy={verticalListSortingStrategy}>
          {sorted.map((t) => (
            <SortableTraineeCard key={t.id} id={t.id} enabled={reorderMode}>
              <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-2">
                {reorderMode && (
                  <span data-drag-handle className="cursor-grab active:cursor-grabbing touch-none p-1 rounded hover:bg-white/60 text-muted-foreground self-center">
                    <GripVertical className="h-4 w-4" />
                  </span>
                )}
                {!reorderMode && <span className="hidden"></span>}
                <div className="min-w-0 space-y-0.5">
                  <p className="truncate font-mono text-[10px] uppercase tracking-wide text-blue-700">{t.source_id || "—"}</p>
                  <p className="truncate text-sm font-bold leading-tight">{t.full_name}</p>
                  <p className="truncate text-[11px] text-muted-foreground">{t.claiming_email}</p>
                </div>
                <div className="flex shrink-0 flex-col items-stretch gap-1">
                  <button onClick={() => setEvalTrainee(t)} className="inline-flex items-center justify-center gap-1 rounded-md btn-glossy px-2 py-1 text-[11px] font-bold">
                    <Check className="h-3 w-3" /> EVAL
                  </button>
                  <div className="flex gap-1">
                    {!archive && (
                      <button onClick={() => setEditTrainee(t)} title="Edit info" className="inline-flex flex-1 items-center justify-center rounded-md glass-chip px-1.5 py-1 text-[10px] hover:bg-white/80">
                        <UserCircle2 className="h-3 w-3" />
                      </button>
                    )}
                    <button onClick={() => setInspectTrainee(t)} title="Inspect" className="inline-flex flex-1 items-center justify-center rounded-md glass-chip px-1.5 py-1 text-[10px] hover:bg-white/80">
                      <Edit3 className="h-3 w-3" />
                    </button>
                    {!archive && (
                      <button onClick={() => deleteOne(t.id)} title="Delete" className="inline-flex flex-1 items-center justify-center rounded-md btn-glossy-red px-1.5 py-1 text-[10px]">
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </SortableTraineeCard>
          ))}
        </SortableContext>
        {sorted.length === 0 && (
          <p className="text-center text-xs text-muted-foreground py-4">No trainees yet.</p>
        )}
      </div>}

      {addOpen && <EditModal trainee={null} country={country} onClose={() => setAddOpen(false)} onSaved={reload} />}
      {editTrainee && <EditModal trainee={editTrainee} country={country} onClose={() => setEditTrainee(null)} onSaved={reload} />}
      {inspectTrainee && <InspectModal trainee={inspectTrainee} initialDay={day} onDayChange={setDay} onClose={() => setInspectTrainee(null)} />}
      {evalTrainee && (
        <EvaluateModal
          trainee={evalTrainee}
          country={country}
          initialDay={day}
          onDayChange={setDay}
          onClose={() => setEvalTrainee(null)}
          onNext={() => {
            const idx = sorted.findIndex((x) => x.id === evalTrainee.id);
            const next = idx >= 0 && idx + 1 < sorted.length ? sorted[idx + 1] : null;
            setEvalTrainee(next);
          }}
          hasNext={(() => {
            const idx = sorted.findIndex((x) => x.id === evalTrainee.id);
            return idx >= 0 && idx + 1 < sorted.length;
          })()}
          onPrev={() => {
            const idx = sorted.findIndex((x) => x.id === evalTrainee.id);
            const prev = idx > 0 ? sorted[idx - 1] : null;
            if (prev) setEvalTrainee(prev);
          }}
          hasPrev={(() => {
            const idx = sorted.findIndex((x) => x.id === evalTrainee.id);
            return idx > 0;
          })()}
        />
      )}
    </div>
    </DndContext>
  );
}

function SortableTraineeDesktopRow({ id, enabled, children }: { id: string; enabled: boolean; children: React.ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
    disabled: !enabled,
    animateLayoutChanges: () => true,
    transition: { duration: 160, easing: "cubic-bezier(0.2, 0, 0, 1)" },
  });
  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    willChange: "transform",
    cursor: enabled ? "grab" : undefined,
  };
  return (
    <div
      data-trainee-sortable-row="true"
      ref={setNodeRef}
      style={enabled ? { ...style, WebkitUserSelect: "none", userSelect: "none", WebkitTouchCallout: "none", touchAction: "none" } : style}
      {...(enabled ? attributes : {})}
      {...(enabled ? listeners : {})}
      className={`grid grid-cols-[2rem_8rem_minmax(10rem,1fr)_minmax(14rem,1.25fr)_auto] items-center gap-0 border-t border-white/40 px-3 py-2 ${enabled ? "cursor-grab active:cursor-grabbing" : ""} ${isDragging ? "relative z-20 bg-white shadow-[0_12px_30px_-15px_rgba(15,23,42,0.45)]" : "hover:bg-white/40"}`}
    >
      {children}
    </div>
  );
}

function SortableTraineeCard({ id, enabled, children }: { id: string; enabled: boolean; children: React.ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
    disabled: !enabled,
    animateLayoutChanges: () => true,
    transition: { duration: 160, easing: "cubic-bezier(0.2, 0, 0, 1)" },
  });
  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    willChange: "transform",
    cursor: enabled ? "grab" : undefined,
  };
  return (
    <div
      ref={setNodeRef}
      style={enabled ? { ...style, WebkitUserSelect: "none", userSelect: "none", WebkitTouchCallout: "none", touchAction: "none" } : style}
      {...(enabled ? attributes : {})}
      {...(enabled ? listeners : {})}
      className={`${enabled ? "cursor-grab active:cursor-grabbing" : ""} ${
        isDragging
          ? "glass-card p-2.5 relative z-20 shadow-[0_18px_35px_-18px_rgba(15,23,42,0.55)]"
          : "glass-card p-2.5"
      }`}
    >
      <div>{children}</div>
    </div>
  );
}

function SortableManageRow({ id, enabled, children }: { id: string; enabled: boolean; children: React.ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
    disabled: !enabled,
    animateLayoutChanges: () => true,
    transition: { duration: 160, easing: "cubic-bezier(0.2, 0, 0, 1)" },
  });
  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    willChange: "transform",
  };
  return (
    <div
      ref={setNodeRef}
      style={enabled ? { ...style, WebkitUserSelect: "none", userSelect: "none", touchAction: "none" } : style}
      {...(enabled ? attributes : {})}
      {...(enabled ? listeners : {})}
      className={isDragging ? "relative z-20 shadow-[0_18px_35px_-18px_rgba(15,23,42,0.55)]" : ""}
    >
      {children}
    </div>
  );
}

function EditModal({ trainee, country, onClose, onSaved }: { trainee: Trainee | null; country: string; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({
    full_name: trainee?.full_name || "",
    claiming_email: trainee?.claiming_email || "",
    source_id: trainee?.source_id || "",
    tu1_email: trainee?.tu1_email || "",
    tu1_password: trainee?.tu1_password || "",
    tu2_email: trainee?.tu2_email || "",
    tu2_password: trainee?.tu2_password || "",
    // Empty string = follow the country set in Setup (stored as null in DB).
    country: trainee?.country ?? "",
  });
  const [persona, setPersonaState] = useState<PersonaState>(EMPTY_PERSONA_STATE);
  useEffect(() => {
    if (!trainee?.id) return;
    (async () => {
      const legacy = await getSetting<PersonaState>(personaSettingKey(trainee.id));
      const picks = await getSetting<AssignmentPicks>(assignmentsSettingKey(trainee.id));
      const assignmentsList = (await getSetting<AssignmentDef[]>(MANAGE_ASSIGNMENTS_KEY)) || DEFAULT_ASSIGNMENTS;
      const tu1Asn = assignmentsList.find((a) => a.id === TU1_PERSONA_ASSIGNMENT_ID);
      const tu2Asn = assignmentsList.find((a) => a.id === TU2_PERSONA_ASSIGNMENT_ID);
      const tu1Pick = picks?.[TU1_PERSONA_ASSIGNMENT_ID]?.slots?.tu1;
      const tu2Pick = picks?.[TU2_PERSONA_ASSIGNMENT_ID]?.slots?.tu2;
      const tu1FromAsn = tu1Asn && tu1Pick ? resolveAssignmentPickTitle(tu1Asn, tu1Pick) : null;
      const tu2FromAsn = tu2Asn && tu2Pick ? resolveAssignmentPickTitle(tu2Asn, tu2Pick) : null;
      setPersonaState({
        tu1: tu1FromAsn ?? legacy?.tu1 ?? null,
        tu2: tu2FromAsn ?? legacy?.tu2 ?? null,
        tu1_changes: legacy?.tu1_changes ?? 0,
        tu2_changes: legacy?.tu2_changes ?? 0,
      });
    })();
  }, [trainee?.id]);
  const save = async () => {
    const payload: any = { ...f, country: f.country ? f.country : null };
    if (trainee) {
      await withUndo("Edit trainee", async () => {
        await supabase.from("trainees").update(payload).eq("workspace_id", getWsId()).eq("id", trainee.id);
        await setSetting(personaSettingKey(trainee.id), persona);
        // Also sync the generic-assignments picks so trainee panel + reports
        // reflect the admin-edited persona (including clearing to none).
        const assignmentsList = (await getSetting<AssignmentDef[]>(MANAGE_ASSIGNMENTS_KEY)) || DEFAULT_ASSIGNMENTS;
        const picks = (await getSetting<AssignmentPicks>(assignmentsSettingKey(trainee.id))) || {};
        const applySlot = (assignmentId: string, slotId: string, title: string | null) => {
          const asn = assignmentsList.find((a) => a.id === assignmentId);
          const existing = getSlotPick(picks, assignmentId, slotId);
          const choice = title && asn ? asn.choices.find((c) => c.title === title) : null;
          return setSlotPick(picks, assignmentId, slotId, {
            value: title,
            choiceId: choice?.id ?? null,
            choiceIndex: null,
            changes: existing.changes || 0,
          });
        };
        let nextPicks = picks;
        nextPicks = applySlot(TU1_PERSONA_ASSIGNMENT_ID, "tu1", persona.tu1);
        // reassign because applySlot returns new picks; recompute for tu2 with latest
        const applySlot2 = (assignmentId: string, slotId: string, title: string | null, base: AssignmentPicks) => {
          const asn = assignmentsList.find((a) => a.id === assignmentId);
          const existing = getSlotPick(base, assignmentId, slotId);
          const choice = title && asn ? asn.choices.find((c) => c.title === title) : null;
          return setSlotPick(base, assignmentId, slotId, {
            value: title,
            choiceId: choice?.id ?? null,
            choiceIndex: null,
            changes: existing.changes || 0,
          });
        };
        nextPicks = applySlot2(TU2_PERSONA_ASSIGNMENT_ID, "tu2", persona.tu2, nextPicks);
        await setSetting(assignmentsSettingKey(trainee.id), nextPicks);
      });
    } else {
      await withUndo("Add trainee", async () => {
        const ws = getWsId();
        const { data: top } = await supabase
          .from("trainees")
          .select("sort_order")
          .eq("workspace_id", ws)
          .order("sort_order", { ascending: true })
          .limit(1)
          .maybeSingle();
        const nextOrder = (top?.sort_order ?? 0) - 1;
        await supabase.from("trainees").insert({ ...payload, workspace_id: ws, sort_order: nextOrder });
      });
    }
    onSaved();
    onClose();
  };
  return (
    <Modal title={trainee ? "Edit trainee" : "Add trainee"} onClose={onClose}>
      <div className="space-y-2">
        {Object.entries(f).map(([k, v]) => (
          k === "country" ? (
            <label key={k} className="block text-sm">
              country <span className="text-xs text-muted-foreground">(leave blank to follow Setup: {countryByCode(country)?.name || country})</span>
              <div className="mt-1 flex items-center gap-2">
                <div className="flex-1"><CountryPicker value={v || country} onChange={(code) => setF({ ...f, country: code })} /></div>
                {v && (
                  <button type="button" onClick={() => setF({ ...f, country: "" })}
                    className="rounded-lg glass-chip px-2 py-1 text-xs hover:bg-white/80">
                    Follow Setup
                  </button>
                )}
              </div>
            </label>
          ) : (
            <label key={k} className="block text-sm">{k.replace(/_/g, " ")}
              <input value={v} onChange={(e) => setF({ ...f, [k]: e.target.value })}
                className="mt-1 w-full rounded-lg glass-chip px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring" />
            </label>
          )
        ))}
        {trainee && (
          <>
            <label className="block text-sm">TU1 persona
              <select
                value={persona.tu1 || ""}
                onChange={(e) => setPersonaState({ ...persona, tu1: e.target.value || null })}
                className="mt-1 w-full rounded-lg glass-chip px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
              >
                <option value="">— none —</option>
                {PERSONAS.map((p) => <option key={p.title} value={p.title}>{p.title}</option>)}
              </select>
            </label>
            <label className="block text-sm">TU2 persona
              <select
                value={persona.tu2 || ""}
                onChange={(e) => setPersonaState({ ...persona, tu2: e.target.value || null })}
                className="mt-1 w-full rounded-lg glass-chip px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
              >
                <option value="">— none —</option>
                {PERSONAS.map((p) => <option key={p.title} value={p.title}>{p.title}</option>)}
              </select>
            </label>
          </>
        )}
        <button onClick={save} className="mt-2 w-full rounded-lg btn-glossy px-3 py-2 text-sm font-semibold">Save</button>
      </div>
    </Modal>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl max-h-[90vh] overflow-auto glass-panel p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold tracking-tight">{title}</h2>
          <button onClick={onClose} className="rounded-md p-1 hover:bg-white/60 transition"><X className="h-5 w-5" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

function InspectModal({ trainee, initialDay, onDayChange, onClose }: { trainee: Trainee; initialDay: number; onDayChange: (d: number) => void; onClose: () => void }) {
  const archive = useArchive();
  const [day, setDayLocal] = useState(initialDay);
  const setDay = (d: number) => { setDayLocal(d); onDayChange(d); };
  const [subs, setSubs] = useState<Record<number, any>>({});
  const [lightbox, setLightbox] = useState<string | null>(null);
  const tasks = tasksForDay(day);

  const reload = async () => {
    if (archive) {
      const m: Record<number, any> = {};
      (archive.snapshot.task_submissions || [])
        .filter((s: any) => s.trainee_id === trainee.id && s.day_number === day)
        .forEach((s: any) => (m[s.task_index] = s));
      setSubs(m);
      return;
    }
    const { data } = await supabase.from("task_submissions").select("*")
      .eq("workspace_id", getWsId()).eq("trainee_id", trainee.id).eq("day_number", day);
    const m: Record<number, any> = {};
    (data || []).forEach((s) => (m[s.task_index] = s));
    setSubs(m);
  };
  useEffect(() => { reload(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [day, trainee.id, archive?.snapshot]);

  const toggle = async (taskIndex: number, field: string) => {
    if (archive) return; // Task-submission edits are not allowed in archive view.
    const cur = subs[taskIndex] || { task_index: taskIndex, day_number: day, tu1_checked: false, tu2_checked: false, login_checked: false, logout_checked: false, done_checked: false, screenshot_urls: [] };
    const next = { ...cur, [field]: !cur[field] };
    setSubs((s) => ({ ...s, [taskIndex]: next }));
    await supabase.from("task_submissions").upsert(
      { workspace_id: getWsId(), trainee_id: trainee.id, day_number: day, task_index: taskIndex, [field]: next[field] } as any,
      { onConflict: "workspace_id,trainee_id,day_number,task_index" },
    );
  };

  return (
    <Modal title={`Edit checks — ${trainee.full_name}`} onClose={onClose}>
      <label className="mb-3 inline-flex items-center gap-2 text-sm">Day
        <select value={day} onChange={(e) => setDay(Number(e.target.value))}
          className="rounded border bg-background px-2 py-1">
          {[1, 2, 3, 4, 5, 6].map((d) => <option key={d} value={d}>Day {d}</option>)}
        </select>
      </label>
      <div className="space-y-2">
        {tasks.map((t) => {
          const s = subs[t.index] || {};
          return (
            <div key={t.index} className="rounded border p-3">
              <p className="text-sm font-medium">{t.index}. {t.title}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {t.kind === "done" && <Pill label="Done" checked={!!s.done_checked} onClick={() => toggle(t.index, "done_checked")} />}
                {t.kind === "loginlogout" && (
                  <>
                    <Pill label="Login" checked={!!s.login_checked} onClick={() => toggle(t.index, "login_checked")} />
                    <Pill label="Logout" checked={!!s.logout_checked} onClick={() => toggle(t.index, "logout_checked")} />
                  </>
                )}
                {t.kind === "tu1tu2" && (
                  <>
                    <Pill label="TU1" checked={!!s.tu1_checked} onClick={() => toggle(t.index, "tu1_checked")} />
                    <Pill label="TU2" checked={!!s.tu2_checked} onClick={() => toggle(t.index, "tu2_checked")} />
                  </>
                )}
              </div>
              {s.screenshot_urls?.length > 0 && (
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {s.screenshot_urls.map((u: string, i: number) => (
                    <button key={i} type="button" onClick={() => setLightbox(u)} className="block">
                      <StoredImage src={u} alt="" className="rounded border cursor-zoom-in hover:opacity-90" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <Lightbox src={lightbox} onClose={() => setLightbox(null)} />
    </Modal>
  );
}

function Pill({ checked, label, onClick }: { checked: boolean; label: string; onClick: () => void }) {
  return (
    <button onClick={onClick}
      className={`rounded-full border px-4 py-1 text-sm ${checked ? "bg-primary text-primary-foreground border-primary" : "bg-background"}`}>
      <span className="mr-1">{checked ? "☑" : "☐"}</span>{label}
    </button>
  );
}

// ---------------- EVALUATE MODAL ----------------
// Normalizes mistake_images: each correction maps to string[] (supports legacy string).
function normalizeImages(raw: any): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [k, v] of Object.entries(raw)) {
    if (Array.isArray(v)) out[k] = (v as any[]).filter((x) => typeof x === "string");
    else if (typeof v === "string" && v) out[k] = [v];
    else out[k] = [];
  }
  return out;
}

// Pair each correction with the task it mirrors (or null). Used both for
// auto-check defaults AND row alignment in the Evaluate modal, so the two
// stay perfectly consistent.
const CORR_STOP = new Set(["did","not","do","done","send","sent","the","a","an","to","of","and","or","for","on","in","with","all","be","is","are","was","were","has","have","had","this","that","their","they","them","by","at","as","so","if","while","also","only","first","one","two","three","1","2","3","4","5","each","must","contain","contains","photos","photo","ru","rus","online","offline","taking","account","limits","message","messages"]);
function _corrNorm(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
}
function _corrSig(s: string) {
  const n = " " + _corrNorm(s) + " ";
  const hasReminder = / reminder /.test(n);
  const hasEpost = / (epost|e post|ep) /.test(n);
  const hasMail = / mail(s)? /.test(n) && !hasEpost;
  // Explicit signals for mirror pairs whose keyword overlap is otherwise
  // too weak (short tokens like "TU", "PM" get filtered by the stop list).
  const hasTuPhoto = / tu ?[12]? s? photo(s)? /.test(n) || / photo(s)? of tu ?[12]? /.test(n);
  // "PM asked about next communication" mirrors "Did not bid good bye to
  // ALL responsive RUs" — the checklist task and the correction describe the
  // same behaviour (closing the conversation), so treat goodbye/bid wording
  // as the same signal as "next communication".
  const hasNextComm =
    / next communication(s)? /.test(n) ||
    / good ?bye /.test(n) ||
    / bid /.test(n);
  // "PM asked for VG" mirrors "Did not ask for VG, Did not send one, and did
  // not talk about it" — both are about virtual gifts.
  const hasVG = / vg /.test(n) || / virtual gift(s)? /.test(n);
  return { hasReminder, hasEpost, hasMail, hasTuPhoto, hasNextComm, hasVG, n };
}
function scoreCorrTaskMatch(taskTitle: string, corrText: string): number {
  const normT = _corrNorm(taskTitle);
  const normC = _corrNorm(corrText);
  if (normC === `did not do ${normT}`) return 9999;
  const a = _corrSig(taskTitle);
  const b = _corrSig(corrText);
  if (a.hasReminder !== b.hasReminder) return 0;
  if (a.hasEpost !== b.hasEpost) return 0;
  if (a.hasMail !== b.hasMail) return 0;
  // Hard mirrors — if both share one of these signals they ARE the pair,
  // regardless of stray verb differences ("Sent" vs "Send", "asked" vs "ask").
  if (a.hasTuPhoto && b.hasTuPhoto) return 5000;
  if (a.hasNextComm && b.hasNextComm) return 5000;
  if (a.hasVG && b.hasVG) return 5000;
  // "Sent 3 EP" / "Sent 2 EP" mirrors "Did not send an E-POST even if it is
  // available." — both carry the E-POST signal and neither is a reminder
  // (reminder equality was already enforced above), so pair them directly.
  if (a.hasEpost && b.hasEpost) return 5000;
  if (a.hasTuPhoto !== b.hasTuPhoto) return 0;
  if (a.hasNextComm !== b.hasNextComm) return 0;
  if (a.hasVG !== b.hasVG) return 0;
  const setA = new Set(a.n.split(" ").filter((w) => w.length >= 3 && !CORR_STOP.has(w)));
  const wordsB = b.n.split(" ").filter((w) => w.length >= 3 && !CORR_STOP.has(w));
  let score = 0;
  for (const w of wordsB) if (setA.has(w)) score++;
  return score;
}
export function pairCorrectionsToTasks(
  taskTitles: string[],
  corrections: string[],
): { pairForTask: Map<number, string>; pairForCorr: Map<string, number> } {
  const candidates: { ti: number; c: string; score: number }[] = [];
  for (let ti = 0; ti < taskTitles.length; ti++) {
    for (const c of corrections) {
      const s = scoreCorrTaskMatch(taskTitles[ti], c);
      if (s > 0) candidates.push({ ti, c, score: s });
    }
  }
  candidates.sort((x, y) => y.score - x.score);
  const pairForTask = new Map<number, string>();
  const pairForCorr = new Map<string, number>();
  for (const cand of candidates) {
    if (pairForTask.has(cand.ti)) continue;
    if (pairForCorr.has(cand.c)) continue;
    pairForTask.set(cand.ti, cand.c);
    pairForCorr.set(cand.c, cand.ti);
  }
  return { pairForTask, pairForCorr };
}

function EvaluateModal({
  trainee, country, initialDay, onDayChange, onClose, onNext, hasNext, onPrev, hasPrev,
}: {
  trainee: Trainee;
  country: string;
  initialDay: number;
  onDayChange: (d: number) => void;
  onClose: () => void;
  onNext: () => void;
  hasNext: boolean;
  onPrev: () => void;
  hasPrev: boolean;
}) {
  const archive = useArchive();
  const [day, setDayLocal] = useState(initialDay);
  const setDay = (d: number) => { setDayLocal(d); onDayChange(d); };
  // Lock background scroll while the evaluation modal is open so scrolling
  // inside the popup doesn't bleed through to the admin panel behind it.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);
  const [verified, setVerified] = useState<Record<string, boolean>>({});
  const [corrections, setCorrections] = useState<string[]>([]);
  const [images, setImages] = useState<Record<string, string[]>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [subs, setSubs] = useState<Record<number, any>>({});
  const [lightbox, setLightbox] = useState<string | null>(null);
  const [customCorr, setCustomCorr] = useState<{ title: string; key: string }>({
    title: "",
    key: "__custom_correction__",
  });
  // Local draft for the custom-correction title input so each keystroke
  // does NOT trigger heavy modal re-renders + markDirty/persist work
  // (was causing visible typing lag / dropped letters).
  const [customDraft, setCustomDraft] = useState("");
  const [copied, setCopied] = useState<string | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const dirtyRef = useRef(false);
  const savedNormallyRef = useRef(false);
  const [saveTick, setSaveTick] = useState(0);
  // Whether this trainee/day has been explicitly finalized by the coach.
  // The trainee's MY MISTAKES button only appears once this is set.
  const [finalized, setFinalized] = useState<boolean>(false);
  const [isAbsent, setIsAbsent] = useState<boolean>(false);
  const recordNow = useMemo(() => nowInCountry(country), [country, day, trainee.id]);

  const tasks = useMemo(() => tasksForDay(day), [day]);
  const allCorrections = correctionsForDay(day);

  const markDirty = () => {
    dirtyRef.current = true;
    setSaveTick((n) => n + 1);
  };

  // Auto-default behavior: any correction that mirrors a checklist task starts
  // CHECKED and auto-unchecks the moment the coach verifies the matching task.
  // Uses the same fuzzy pairing as the render layout so both stay in sync
  // even when the correction wording is customized (e.g. "Did not send 1 mail…").
  useEffect(() => {
    setCorrections((prev) => {
      const next = new Set(prev);
      const titles = tasks.map((t) => t.title);
      const { pairForCorr } = pairCorrectionsToTasks(titles, allCorrections);
      for (const c of allCorrections) {
        const ti = pairForCorr.get(c);
        if (ti === undefined) continue; // no mirror → coach controls manually
        const taskTitle = titles[ti];
        if (verified[taskTitle]) next.delete(c);
        else next.add(c);
      }
      return Array.from(next);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [verified, day, tasks]);

  useEffect(() => {
    (async () => {
      let data: any = null;
      if (archive) {
        data = (archive.snapshot.admin_evaluations || []).find(
          (e: any) => e.trainee_id === trainee.id && e.day_number === day,
        ) || null;
      } else {
        const r = await supabase.from("admin_evaluations").select("*")
          .eq("workspace_id", getWsId()).eq("trainee_id", trainee.id).eq("day_number", day).maybeSingle();
        data = r.data;
      }
      setVerified((data?.verified_tasks as any) || {});
      setCorrections((data?.corrections as any) || []);
      const normalized = normalizeImages(data?.mistake_images);
      const imgMap: Record<string, string[]> = {};
      const noteMap: Record<string, string> = {};
      let customTitle = "";
      for (const [k, arr] of Object.entries(normalized)) {
        if (k.endsWith("__note")) {
          const baseKey = k.slice(0, -"__note".length);
          if (arr[0]) noteMap[baseKey] = arr[0];
          continue;
        }
        if (k === "__custom_correction_title__") { customTitle = arr[0] || ""; continue; }
        imgMap[k] = arr;
      }
      setImages(imgMap);
      setNotes(noteMap);
      setCustomCorr({ title: customTitle, key: "__custom_correction__" });
      setCustomDraft(customTitle);
      setFinalized(!!(data as any)?.finalized_at);
      dirtyRef.current = false;
      // Reset per-trainee save flag so a stale "already saved" state can't
      // suppress the unmount fallback for the next trainee opened via Next.
      savedNormallyRef.current = false;
      let subData: any[] | null = null;
      if (archive) {
        subData = (archive.snapshot.task_submissions || []).filter(
          (s: any) => s.trainee_id === trainee.id && s.day_number === day,
        );
      } else {
        const r = await supabase.from("task_submissions").select("*")
          .eq("workspace_id", getWsId()).eq("trainee_id", trainee.id).eq("day_number", day);
        subData = r.data;
      }
      const m: Record<number, any> = {};
      (subData || []).forEach((s: any) => (m[s.task_index] = s));
      setSubs(m);
    })();
  }, [day, trainee.id, archive?.snapshot]);

  // Look up this trainee's attendance status for the selected day so the
  // header can flag ABSENT next to the name.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      let row: any = null;
      let startDate: string | null = null;
      let traineeCountry: string | null = (trainee as any).country || null;
      if (archive) {
        row = ((archive.snapshot as any).attendance || []).find(
          (a: any) => a.trainee_id === trainee.id && a.day_number === day,
        );
        const archivedScheduleConfig = (archive.snapshot as any)?.app_settings?.find?.((s: any) => s.key === "schedule_config")?.value;
        const archivedTrainingSchedule = Array.isArray((archive.snapshot as any)?.training_schedule)
          ? (archive.snapshot as any).training_schedule[0]
          : (archive.snapshot as any)?.training_schedule;
        startDate = archivedScheduleConfig?.start_date
          || archivedTrainingSchedule?.start_date
          || (archive.snapshot as any)?.schedule?.start_date
          || null;
        traineeCountry = traineeCountry || archivedScheduleConfig?.trainee_country || country;
      } else {
        const [r, scheduleConfig, s] = await Promise.all([
          supabase
            .from("attendance")
            .select("status")
            .eq("workspace_id", getWsId())
            .eq("trainee_id", trainee.id)
            .eq("day_number", day)
            .maybeSingle(),
          getSetting<ScheduleConfig>("schedule_config"),
          supabase
            .from("training_schedule")
            .select("start_date")
            .eq("workspace_id", getWsId())
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle(),
        ]);
        row = r.data;
        startDate = scheduleConfig?.start_date || (s.data as any)?.start_date || null;
        traineeCountry = traineeCountry || scheduleConfig?.trainee_country || country;
      }
      const status = String(row?.status || "").toLowerCase();
      // Mirror the Attendance/Report logic: a trainee with NO attendance row
      // for a day that is on/before today counts as absent too (synthetic).
      const todayDay = computeTrainingDay(startDate, traineeCountry);
      const syntheticAbsent = !row && (todayDay || 0) >= day;
      if (!cancelled) setIsAbsent(status === "absent" || syntheticAbsent);
    })();
    return () => { cancelled = true; };
  }, [trainee.id, day, archive?.snapshot, country]);

  // Realtime: refresh trainee submissions instantly when they upload/delete photos
  // or toggle checkboxes on their checklist.
  useEffect(() => {
    if (archive) return; // No realtime in archive view.
    const channel = supabase
      .channel(`eval-subs-${trainee.id}-${day}-${Math.random().toString(36).slice(2, 8)}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "task_submissions", filter: `trainee_id=eq.${trainee.id}` },
        async () => {
          const { data: subData } = await supabase
            .from("task_submissions")
            .select("*")
            .eq("workspace_id", getWsId())
            .eq("trainee_id", trainee.id)
            .eq("day_number", day);
          const m: Record<number, any> = {};
          (subData || []).forEach((s: any) => (m[s.task_index] = s));
          setSubs(m);
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "admin_evaluations", filter: `trainee_id=eq.${trainee.id}` },
        async (payload: any) => {
          const row: any = payload.new || payload.old;
          if (!row || row.day_number !== day) return;
          if (row.workspace_id && row.workspace_id !== getWsId()) return;
          // Don't clobber the coach's in-progress edits with an incoming
          // realtime update — the debounced auto-save will push our state.
          if (dirtyRef.current) return;
          const { data } = await supabase.from("admin_evaluations").select("*")
            .eq("workspace_id", getWsId()).eq("trainee_id", trainee.id).eq("day_number", day).maybeSingle();
          if (!data) return;
          setVerified((data.verified_tasks as any) || {});
          setCorrections((data.corrections as any) || []);
          const normalized = normalizeImages(data.mistake_images);
          const imgMap: Record<string, string[]> = {};
          const noteMap: Record<string, string> = {};
          let customTitle = "";
          for (const [k, arr] of Object.entries(normalized)) {
            if (k.endsWith("__note")) {
              const baseKey = k.slice(0, -"__note".length);
              if (arr[0]) noteMap[baseKey] = arr[0];
              continue;
            }
            if (k === "__custom_correction_title__") { customTitle = arr[0] || ""; continue; }
            imgMap[k] = arr;
          }
          setImages(imgMap);
          setNotes(noteMap);
          setCustomCorr({ title: customTitle, key: "__custom_correction__" });
          // Don't clobber what the coach is actively typing.
          setCustomDraft((cur) => (cur === customCorr.title ? customTitle : cur));
          setFinalized(!!(data as any).finalized_at);
          // dirtyRef stays as-is; we only refreshed non-dirty state.
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [trainee.id, day, archive]);

  // Debounce the custom-correction title draft into the persisted state
  // so typing stays smooth.
  useEffect(() => {
    if (customDraft === customCorr.title) return;
    const t = setTimeout(() => {
      setCustomCorr((c) => ({ ...c, title: customDraft }));
      markDirty();
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customDraft]);

  const addImage = async (mistake: string, source: File | Blob) => {
    if (archive) return; // No mistake-image uploads inside archive view.
    const url = await uploadImage("mistakes", source, "mistake");
    setImages((m) => ({ ...m, [mistake]: [...(m[mistake] || []), url] }));
    // Auto-check the matching correction when a photo is attached.
    if (mistake && mistake !== "__custom_correction__") {
      setCorrections((arr) => (arr.includes(mistake) ? arr : [...arr, mistake]));
    }
    markDirty();
  };
  const removeImage = (mistake: string, idx: number) => {
    setImages((m) => ({ ...m, [mistake]: (m[mistake] || []).filter((_, i) => i !== idx) }));
    markDirty();
  };
  const onPaste = async (mistake: string, e: React.ClipboardEvent) => {
    const items = Array.from(e.clipboardData.items).filter((i) => i.type.startsWith("image/"));
    for (const it of items) {
      const blob = it.getAsFile();
      if (blob) await addImage(mistake, blob);
    }
  };

  const buildMistakePayload = () => {
    const merged: Record<string, string[]> = { ...images };
    if (customCorr.title.trim()) {
      merged["__custom_correction_title__"] = [customCorr.title.trim()];
    }
    for (const [k, v] of Object.entries(notes)) {
      const text = (v || "").trim();
      if (text) merged[`${k}__note`] = [text];
    }
    return merged;
  };

  const persist = async () => {
    if (archive) {
      // Route the write into the archive draft; Save happens in the batch viewer header.
      archive.updateEvaluation(trainee.id, day, {
        verified_tasks: verified,
        corrections,
        mistake_images: buildMistakePayload(),
      });
      dirtyRef.current = false;
      return;
    }
    await withUndo(`Evaluate ${trainee.full_name} — Day ${day}`, () =>
      supabase.from("admin_evaluations").upsert(
        {
          workspace_id: getWsId(),
          trainee_id: trainee.id,
          day_number: day,
          verified_tasks: verified,
          corrections,
          mistake_images: buildMistakePayload(),
          checked_at: new Date().toISOString(),
        },
        { onConflict: "workspace_id,trainee_id,day_number" },
      ),
    );
    dirtyRef.current = false;
  };

  // Keep a ref to the latest persist so the unmount cleanup never uses a stale closure
  // (otherwise closing the modal would save the initial empty state and wipe prior work).
  const persistRef = useRef(persist);
  useEffect(() => { persistRef.current = persist; });

  const save = async (advance: boolean) => {
    await persist();
    savedNormallyRef.current = true;
    if (advance && hasNext) {
      bodyRef.current?.querySelectorAll(":scope > div").forEach((el) => {
        (el as HTMLElement).scrollTop = 0;
      });
      onNext();
    } else onClose();
  };

  // Explicit finalize: sets finalized_at so the trainee's MY MISTAKES button
  // appears. Un-finalize clears it so the button hides again.
  const setFinalizedAt = async (mark: boolean) => {
    if (archive) return;
    // Make sure any in-flight edits are saved before flipping the flag.
    await persist();
    const ws = getWsId();
    const nowIso = new Date().toISOString();
    // 1) Persist the currently-open trainee with the latest edits.
    await supabase.from("admin_evaluations").upsert(
      {
        workspace_id: ws,
        trainee_id: trainee.id,
        day_number: day,
        verified_tasks: verified,
        corrections,
        mistake_images: buildMistakePayload(),
        finalized_at: mark ? nowIso : null,
        checked_at: nowIso,
      },
      { onConflict: "workspace_id,trainee_id,day_number" },
    );
    // 2) Bulk-apply the same finalized flag to ALL active trainees for this day.
    //    Marking done: create a placeholder eval row for any trainee without one
    //    so their MY MISTAKES button appears too. Unmarking: only clear rows
    //    that already exist (do not create empty ones).
    const { data: allTrainees } = await supabase
      .from("trainees")
      .select("id")
      .eq("workspace_id", ws)
      .is("removed_at", null);
    const otherIds = (allTrainees || [])
      .map((r: any) => r.id as string)
      .filter((id) => id !== trainee.id);
    if (otherIds.length) {
      if (mark) {
        const { data: existing } = await supabase
          .from("admin_evaluations")
          .select("trainee_id")
          .eq("workspace_id", ws)
          .eq("day_number", day)
          .in("trainee_id", otherIds);
        const existingSet = new Set((existing || []).map((r: any) => r.trainee_id));
        // Update existing rows in place (preserve their verified_tasks/corrections).
        if (existingSet.size) {
          await supabase
            .from("admin_evaluations")
            .update({ finalized_at: nowIso, checked_at: nowIso })
            .eq("workspace_id", ws)
            .eq("day_number", day)
            .in("trainee_id", Array.from(existingSet));
        }
        // Create empty finalized rows for trainees with no eval yet.
        const missing = otherIds.filter((id) => !existingSet.has(id));
        if (missing.length) {
          await supabase.from("admin_evaluations").insert(
            missing.map((id) => ({
              workspace_id: ws,
              trainee_id: id,
              day_number: day,
              verified_tasks: {},
              corrections: [],
              mistake_images: {},
              finalized_at: nowIso,
              checked_at: nowIso,
            })),
          );
        }
      } else {
        await supabase
          .from("admin_evaluations")
          .update({ finalized_at: null })
          .eq("workspace_id", ws)
          .eq("day_number", day)
          .in("trainee_id", otherIds);
      }
    }
    setFinalized(mark);
  };

  // Auto-persist on every change (debounced) so the Evaluation Score tab and
  // popup always show the same record without waiting for DONE.
  useEffect(() => {
    if (!dirtyRef.current) return;
    const t = setTimeout(() => { persistRef.current(); }, 400);
    return () => clearTimeout(t);
  }, [saveTick]);

  // Auto-save draft when modal closes / unmounts / page hides.
  useEffect(() => {
    const handleHide = () => { if (dirtyRef.current) persistRef.current(); };
    window.addEventListener("beforeunload", handleHide);
    document.addEventListener("visibilitychange", handleHide);
    return () => {
      window.removeEventListener("beforeunload", handleHide);
      document.removeEventListener("visibilitychange", handleHide);
      if (dirtyRef.current && !savedNormallyRef.current) persistRef.current();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trainee.id]);

  const showTuPair = day >= 3;
  const TraineeMarkLabel = ({ s }: { s: any }) => {
    if (!s) return <>Trainee marked: —</>;
    const Box = ({ b }: { b: boolean }) => (
      <span className={b ? "text-purple-600 font-bold" : "text-muted-foreground"}>
        {b ? "☑" : "☐"}
      </span>
    );
    if (showTuPair) {
      const tu1 = s.tu1_checked || (s.done_checked && !s.tu2_checked);
      const tu2 = s.tu2_checked || (s.done_checked && !s.tu1_checked);
      return <>Trainee marked: TU1<Box b={!!tu1} /> | TU2<Box b={!!tu2} /></>;
    }
    return <>Trainee marked: TU1<Box b={!!s.done_checked} /></>;
  };

  const copy = (key: string, v: string | null | undefined) => {
    if (!v) return;
    navigator.clipboard.writeText(v);
    setCopied(key);
    setTimeout(() => setCopied((c) => (c === key ? null : c)), 700);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-gradient-to-br from-slate-950/80 via-slate-900/70 to-slate-900/80 backdrop-blur-md p-2 md:p-4">
      <div className="relative w-full max-w-[1400px] max-h-[95vh] flex flex-col glass-panel overflow-hidden text-foreground ring-1 ring-white/40">
        {/* Decorative glow */}
        <div aria-hidden className="pointer-events-none absolute -top-24 -left-24 h-72 w-72 rounded-full bg-primary/30 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-24 -right-24 h-72 w-72 rounded-full bg-accent/25 blur-3xl" />
        {/* HEADER — prominent name on its own row */}
        <div className="relative shrink-0 border-b border-white/30 px-5 py-3 bg-gradient-to-b from-white/40 to-transparent space-y-2">
          {/* Row 1: full-width big name + day/time/close */}
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-3 min-w-0">
                <h2 className="font-normal tracking-tight text-3xl md:text-5xl truncate" style={{ background: "linear-gradient(180deg, oklch(0.18 0.04 258) 0%, oklch(0.40 0.16 258) 100%)", WebkitBackgroundClip: "text", backgroundClip: "text", WebkitTextFillColor: "transparent", color: "transparent", letterSpacing: "-0.01em" }}>
                  {trainee.full_name}
                </h2>
                {isAbsent && (
                  <span
                    className="shrink-0 inline-flex items-center gap-2 rounded-md border border-rose-300 bg-rose-600 px-3 py-1.5 text-xs font-black uppercase text-white shadow-lg shadow-rose-950/30"
                    aria-label="Marked absent"
                  >
                    <span className="h-2 w-2 rounded-full bg-white" />
                    ABSENT
                  </span>
                )}
              </div>
              <div className="text-xs font-mono text-muted-foreground truncate">
                {trainee.source_id} · {trainee.claiming_email}
              </div>
            </div>
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide shrink-0">Day
              <select value={day} onChange={(e) => setDay(Number(e.target.value))}
                className="rounded-md glass-chip px-2 py-1 font-bold cursor-pointer text-sm">
                {[1, 2, 3, 4, 5, 6].map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </label>
            <span className="hidden sm:inline rounded-md glass-chip px-2.5 py-1.5 text-xs font-mono whitespace-nowrap shrink-0">
              <span className="font-bold">{recordNow.date} {recordNow.time}</span>
            </span>
            <button onClick={onClose} aria-label="Close" className="shrink-0 rounded-full glass-chip p-2 hover:bg-white/90 transition"><X className="h-5 w-5" /></button>
          </div>
          {/* Row 2: TU credentials side by side */}
          <div className="grid grid-cols-2 gap-2">
            <BigCred label="TU1" email={trainee.tu1_email} password={trainee.tu1_password}
              onCopy={(v) => copy(`tu1-${v}`, v)} copiedKey={copied} keyPrefix="tu1" />
            <BigCred label="TU2" email={trainee.tu2_email} password={trainee.tu2_password}
              onCopy={(v) => copy(`tu2-${v}`, v)} copiedKey={copied} keyPrefix="tu2" />
          </div>
          {/* Row 3: section labels */}
          <div className="grid grid-cols-2 gap-2 text-xl md:text-2xl font-extrabold uppercase tracking-wide">
            <div className="flex items-center gap-2">
              <span className="h-6 w-1.5 rounded-full bg-primary" />
              <span className="bg-gradient-to-r from-slate-800 to-primary bg-clip-text text-transparent">EVALUATION</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="h-6 w-1.5 rounded-full bg-primary" />
              <span className="bg-gradient-to-r from-slate-800 to-primary bg-clip-text text-transparent">CORRECTIONS</span>
              <button
                type="button"
                onClick={() => {
                  const titles = [...allCorrections, ...corrections.filter((c) => !allCorrections.includes(c))].join("\n");
                  copy("all-correction-titles", titles);
                }}
                title="Copy all correction titles"
                className={`ml-2 rounded-md glass-chip px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide transition-all duration-150 active:scale-95 ${copied === "all-correction-titles" ? "scale-110 bg-green-100 text-green-700" : "hover:bg-white/90"}`}
              >
                {copied === "all-correction-titles" ? "Copied!" : "Copy titles"}
              </button>
            </div>
          </div>
        </div>

        {/* PAIRED BODY — one scroll, each checklist row aligns with its mirror correction */}
        <div ref={bodyRef} className="relative flex-1 overflow-auto min-h-0 p-2 sm:p-4">
          {(() => {
            const orderedCorr = [...allCorrections, ...corrections.filter((c) => !allCorrections.includes(c))];
            const { pairForTask, pairForCorr } = pairCorrectionsToTasks(
              tasks.map((t) => t.title),
              orderedCorr,
            );
            const unpaired = orderedCorr.filter((c) => !pairForCorr.has(c));
            const rowCount = Math.max(tasks.length, tasks.length + unpaired.length);
            const cells: React.ReactNode[] = [];
            for (let i = 0; i < rowCount; i++) {
              const t = tasks[i];
              const m = i < tasks.length ? pairForTask.get(i) : unpaired[i - tasks.length];
              cells.push(
                <div key={`L-${i}`} style={{ gridColumn: 1, gridRow: i + 1 }} className="min-w-0 pr-2 border-r border-white/30">
                  {t ? (() => {
                    const cols = expandTaskColumns(t);
                    const isTuPair = t.kind === "tu1tu2";
                    const s = subs[t.index];
                    const allDone = cols.every((c) => !!verified[c]);
                    return (
                <div className={`relative glass-card p-3 min-h-[120px] h-full flex flex-col transition hover:shadow-md overflow-hidden ${allDone ? "ring-1 ring-green-500/40" : ""}`}>
                  <span aria-hidden className={`absolute left-0 top-0 bottom-0 w-1 ${allDone ? "bg-gradient-to-b from-green-400 to-green-600" : "bg-gradient-to-b from-primary/60 to-primary/60"}`} />
                  {/* Single dense row: title + confirm + trainee mark */}
                  <div className="flex items-center justify-between gap-3 pl-2 flex-wrap">
                    <p className="text-sm font-medium leading-snug min-w-0 flex-1">
                      <span className="text-primary">{t.index}.</span> {t.title}
                    </p>
                    <div className="flex items-center gap-2 shrink-0">
                      {isTuPair ? (
                        <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                          <input
                            type="checkbox"
                            className="h-6 w-6 accent-primary"
                            checked={cols.every((c) => !!verified[c])}
                            onChange={(e) => {
                              const next = { ...verified };
                              cols.forEach((c) => { next[c] = e.target.checked; });
                              setVerified(next);
                              markDirty();
                            }}
                          />
                          TU1&amp;TU2
                        </label>
                      ) : (
                        cols.map((col) => (
                          <label key={col} className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              className="h-6 w-6 accent-primary"
                              checked={!!verified[col]}
                              onChange={(e) => {
                                setVerified({ ...verified, [col]: e.target.checked });
                                markDirty();
                              }}
                            />
                            <span className={`px-2 py-0.5 rounded-md text-xs font-extrabold tracking-wide ${verified[col] ? "bg-green-500/15 text-green-700 ring-1 ring-green-500/30" : "bg-red-500/10 text-red-700 ring-1 ring-red-500/30"}`}>
                              {verified[col] ? "YES" : "NO"}
                            </span>
                          </label>
                        ))
                      )}
                      <span className="text-[11px] font-mono rounded-md glass-chip px-2 py-1 whitespace-nowrap">
                        <TraineeMarkLabel s={s} />
                      </span>
                    </div>
                  </div>

                  {s?.screenshot_urls?.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-2 pl-2">
                      {s.screenshot_urls.map((u: string, i: number) => (
                        <button key={i} type="button" onClick={() => setLightbox(u)} className="block shrink-0">
                          <StoredImage src={u} alt="" className="h-16 w-16 object-cover rounded border cursor-zoom-in hover:opacity-90" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                    );
                  })() : null}
                </div>
              );
              cells.push(
                <div key={`R-${i}`} style={{ gridColumn: 2, gridRow: i + 1 }} className="min-w-0 pl-2">
                  {m ? (() => {
                    const list = images[m] || [];
                    const isChecked = corrections.includes(m);
                    return (
                <div className={`relative glass-card p-3 space-y-2 min-h-[120px] h-full flex flex-col transition hover:shadow-md overflow-hidden ${isChecked ? "ring-1 ring-accent/50" : ""}`}>
                  <span aria-hidden className={`absolute left-0 top-0 bottom-0 w-1 ${isChecked ? "bg-gradient-to-b from-red-400 to-accent" : "bg-gradient-to-b from-slate-300 to-slate-400"}`} />
                  <div className="flex items-center gap-2 pl-2 flex-wrap">
                    <label className="flex items-center gap-2 text-sm font-medium cursor-pointer min-w-0 flex-1">
                      <input type="checkbox" className="h-5 w-5 shrink-0" checked={corrections.includes(m)}
                        onChange={(e) => {
                          setCorrections((arr) => e.target.checked ? [...arr, m] : arr.filter((x) => x !== m));
                          markDirty();
                        }} />
                      <span className="leading-snug">{m}</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => copy(`corr-${m}`, m)}
                      title="Copy this correction title"
                      className={`shrink-0 rounded-md glass-chip px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide transition-all duration-150 active:scale-95 ${copied === `corr-${m}` ? "scale-110 bg-green-100 text-green-700" : "hover:bg-white/90"}`}
                    >
                      {copied === `corr-${m}` ? "Copied!" : "Copy"}
                    </button>
                  </div>
                  {list.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-2 pl-2">
                      {list.map((u, i) => (
                        <button key={i} type="button" onClick={() => setLightbox(u)} className="block shrink-0">
                          <StoredImage src={u} alt="" className="h-16 w-16 object-cover rounded border cursor-zoom-in hover:opacity-90" />
                        </button>
                      ))}
                    </div>
                  )}

                </div>
                    );
                  })() : null}
                </div>
              );
            }
            cells.push(
              <div key="custom" style={{ gridColumn: 2, gridRow: rowCount + 1 }} className="min-w-0 pl-2">
                <div className="relative rounded-xl border-2 border-dashed border-primary/40 bg-gradient-to-br from-primary/10 via-white/30 to-accent/5 p-3 space-y-2">
              <p className="text-[10px] uppercase tracking-[0.18em] font-extrabold text-primary">✦ Custom correction (optional)</p>
              <input
                value={customDraft}
                onChange={(e) => setCustomDraft(e.target.value)}
                placeholder="Type a custom mistake title…"
                className="w-full rounded-md glass-chip px-3 py-1.5 text-sm hover:bg-white/90 font-semibold placeholder:text-muted-foreground/70 focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => {
                    const title = customDraft.trim();
                    if (!title) return;
                    setCorrections((arr) => (arr.includes(title) ? arr : [...arr, title]));
                    setCustomDraft("");
                    setCustomCorr({ title: "", key: "__custom_correction__" });
                    markDirty();
                  }}
                  disabled={!customDraft.trim()}
                  className="btn-glossy rounded-md px-3 py-1 text-xs font-extrabold uppercase tracking-wide disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  Save & add another
                </button>
              </div>
              <p className="text-[10px] text-muted-foreground italic">When saved, this is sent to the trainee's MY MISTAKES.</p>
                </div>
              </div>
            );
            return (
              <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 items-stretch">
                {cells}
              </div>
            );
          })()}
        </div>

        {/* FOOTER */}
        <div className="relative shrink-0 border-t border-white/30 p-4 flex gap-3 bg-gradient-to-t from-white/40 to-transparent">
          <button
            onClick={async () => { await persist(); savedNormallyRef.current = true; onPrev(); }}
            disabled={!hasPrev}
            className="flex-1 btn-glossy rounded-xl px-4 py-2.5 text-sm font-extrabold uppercase tracking-wide disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2"
          >
            ← Previous
          </button>
          <button
            onClick={() => setFinalizedAt(!finalized)}
            disabled={!!archive}
            title={finalized
              ? "Evaluation for this day is finalized — trainees can now see their evaluation result and mistakes via ALL MISTAKES. Click to unlock and hide again."
              : "Finalize evaluation for this day so trainees can see their results and mistakes via the ALL MISTAKES button."}
            className={`flex-[1.4] rounded-xl px-4 py-2.5 text-sm font-extrabold uppercase tracking-wide inline-flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed ${
              finalized
                ? "bg-amber-500 text-white hover:bg-amber-600"
                : "bg-emerald-600 text-white hover:bg-emerald-700"
            }`}
          >
            {finalized ? "✓ EVALUATION IS DONE" : "✓ DONE EVALUATING ALL"}
          </button>
          <button onClick={() => save(true)} disabled={!hasNext}
            className="flex-1 btn-glossy rounded-xl px-4 py-2.5 text-sm font-extrabold uppercase tracking-wide disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2">
            Next →
          </button>
        </div>
      </div>
      <Lightbox src={lightbox} onClose={() => setLightbox(null)} />
    </div>
  );
}

function BigCred({ label, email, password, onCopy, copiedKey, keyPrefix }: {
  label: string; email: string | null; password: string | null;
  onCopy: (v: string | null | undefined) => void;
  copiedKey?: string | null;
  keyPrefix?: string;
}) {
  const wasCopied = (v: string | null) =>
    !!copiedKey && !!v && copiedKey === `${keyPrefix}-${v}`;
  return (
    <div className="rounded-md border border-primary/40 bg-primary/5 px-2 py-1.5 flex items-start gap-2">
      <span className="text-[11px] font-extrabold tracking-wide uppercase text-primary shrink-0 mt-0.5">{label}</span>
      <div className="flex flex-col gap-1 min-w-0 flex-1">
        <CredLine value={email} placeholder="email" onCopy={() => onCopy(email)} copied={wasCopied(email)} />
        <CredLine value={password} placeholder="password" onCopy={() => onCopy(password)} copied={wasCopied(password)} />
      </div>
    </div>
  );
}

function CredLine({ value, placeholder, onCopy, copied }: {
  value: string | null; placeholder: string; onCopy: () => void; copied: boolean;
}) {
  return (
    <div className="flex items-center gap-1.5 min-w-0">
      <span className="font-mono text-xs font-semibold truncate flex-1" title={value || ""}>{value || `— ${placeholder} —`}</span>
      <button
        onClick={onCopy}
        title={`Copy ${placeholder}`}
        aria-label={`Copy ${placeholder}`}
        className={`shrink-0 inline-flex h-6 w-6 items-center justify-center rounded-md border text-[11px] font-bold ${
          copied
            ? "bg-green-500 border-green-600 text-white"
            : "bg-white/80 border-primary/30 text-primary hover:bg-primary hover:text-primary-foreground"
        }`}
        style={{ transition: "background-color 80ms linear, color 80ms linear, border-color 80ms linear" }}
      >
        {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3 w-3" />}
      </button>
    </div>
  );
}

function CredRow({ label, email, password, onCopy }: {
  label: string; email: string | null; password: string | null; onCopy: (v: string | null | undefined) => void;
}) {
  return (
    <div className="rounded border bg-muted/40 px-2 py-1">
      <p className="font-bold">{label}</p>
      <div className="flex items-center gap-1">
        <span className="font-mono truncate flex-1">{email || "—"}</span>
        <button onClick={() => onCopy(email)} title="Copy email"><Copy className="h-3 w-3" /></button>
      </div>
      <div className="flex items-center gap-1">
        <span className="font-mono truncate flex-1">{password || "—"}</span>
        <button onClick={() => onCopy(password)} title="Copy password"><Copy className="h-3 w-3" /></button>
      </div>
    </div>
  );
}

// ---------------- EVALUATION SCORE TAB (was Daily Mistakes) ----------------

function EvaluationScoreTab({ country }: { country: string }) {
  const archive = useArchive();
  const [startDate, setStartDate] = useState<string | null>(null);
  const [trainees, setTrainees] = useState<any[]>([]);
  const [allEvals, setAllEvals] = useState<any[]>([]);

  const load = async () => {
    if (archive) {
      const sched = (archive.snapshot.training_schedule || []);
      const s = sched.length ? sched[sched.length - 1] : null;
      setStartDate(s?.start_date ?? null);
      setTrainees(archive.snapshot.trainees || []);
      setAllEvals(archive.snapshot.admin_evaluations || []);
      return;
    }
    const ws = getWsId();
    const [s, t, e] = await Promise.all([
      supabase.from("training_schedule").select("*").eq("workspace_id", ws).order("created_at", { ascending: false }).limit(1).maybeSingle(),
      supabase.from("trainees").select("*").eq("workspace_id", ws).is("removed_at", null).order("sort_order").order("created_at"),
      supabase.from("admin_evaluations").select("*").eq("workspace_id", ws),
    ]);
    setStartDate(s.data?.start_date ?? null);
    setTrainees(t.data || []);
    setAllEvals(e.data || []);
  };
  useEffect(() => {
    load();
    if (archive) return; // No realtime in archive view.
    const ws = getWsId();
    // Auto-sync: refresh whenever evaluations, trainees, schedule, or
    // trainee submissions change anywhere — no manual refresh needed.
    const ch = supabase
      .channel(`eval-score-tab-${ws}:${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "admin_evaluations" }, (p: any) => { const w = p.new?.workspace_id ?? p.old?.workspace_id; if (!w || w === ws) load(); })
      .on("postgres_changes", { event: "*", schema: "public", table: "trainees" }, (p: any) => { const w = p.new?.workspace_id ?? p.old?.workspace_id; if (!w || w === ws) load(); })
      .on("postgres_changes", { event: "*", schema: "public", table: "training_schedule" }, (p: any) => { const w = p.new?.workspace_id ?? p.old?.workspace_id; if (!w || w === ws) load(); })
      .on("postgres_changes", { event: "*", schema: "public", table: "task_submissions" }, (p: any) => { const w = p.new?.workspace_id ?? p.old?.workspace_id; if (!w || w === ws) load(); })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [archive?.snapshot]);

  return (
    <div className="space-y-4">
      <div className="rounded-lg bg-muted p-3 text-sm">
        Coach timezone: <span className="font-mono">{nowInCountry(country).tz}</span>. Each day card has a <strong>Lock/Unlock</strong> button — unlock to edit score cells (toggle 0/1). Name and Source ID are always read-only.
      </div>
      {[1, 2, 3, 4, 5, 6].map((d) => (
        <DayScoreCard
          key={d}
          day={d}
          startDate={startDate}
          trainees={trainees}
          evals={allEvals.filter((e) => e.day_number === d)}
          reload={load}
        />
      ))}
      <FinalIbNfScoreCard trainees={trainees} allEvals={allEvals} />
    </div>
  );
}

function FinalIbNfScoreCard({ trainees, allEvals }: { trainees: any[]; allEvals: any[] }) {
  const days = [1, 2, 3, 4, 5, 6];
  const rows = trainees.map((t) => {
    const dayScores = days.map((d) => {
      const ev = allEvals.find((e) => e.trainee_id === t.id && e.day_number === d);
      const v = ev?.verified_tasks || {};
      const ib = v["Ice for chat on moderation"] && v["Ice for mail on moderation"] ? 1 : 0;
      const nf = v["Newsfeed on moderation"] && v["Newsfeed posted"] ? 1 : 0;
      return ib + nf;
    });
    const total = dayScores.reduce((a, b) => a + b, 0);
    return { sid: t.source_id, name: t.full_name, total, dayScores };
  });

  const downloadCsv = () => {
    const headers = ["Source id", "Name", "Total", ...days.map((d) => `Day${d}`)];
    const data = rows.map((r) => [r.sid, r.name, r.total, ...r.dayScores]);
    const csv = [headers, ...data].map((r) =>
      r.map((c) => {
        const s = String(c ?? "");
        return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
      }).join(","),
    ).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `final-ib-nf-score.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="glass-card p-4 shadow-sm">
      <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
        <p className="text-sm font-bold uppercase">FINAL IB &amp; NF SCORE</p>
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-muted-foreground italic">
            IB = Ice chat + Ice mail (both 1). NF = Newsfeed on mod + posted (both 1). Day = IB + NF (max 2). Auto-synced.
          </span>
          <button onClick={downloadCsv}
            className="inline-flex items-center gap-1 rounded bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground hover:bg-primary/90 transition">
            <Download className="h-3 w-3" /> Download CSV
          </button>
        </div>
      </div>
      {!rows.length ? (
        <p className="text-sm text-muted-foreground italic">No trainees yet.</p>
      ) : (
        <div className="overflow-auto rounded border bg-white text-black" style={{ maxHeight: "60vh" }}>
          <table className="border-separate text-xs" style={{ minWidth: "max-content", borderSpacing: 0 }}>
            <thead className="bg-[#1f6e3b] text-white sticky top-0">
              <tr>
                {["Source id", "Name", "Total", ...days.map((d) => `Day${d}`)].map((h, i) => (
                  <th key={i} className="border border-[#0f4322] px-2 py-1 text-left font-semibold whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri} style={{ background: ri % 2 ? "#f7f7f7" : "#ffffff" }}>
                  <td className="border border-[#cfcfcf] px-2 py-1 whitespace-nowrap">{r.sid}</td>
                  <td className="border border-[#cfcfcf] px-2 py-1 whitespace-nowrap">{r.name}</td>
                  <td className="border border-[#cfcfcf] px-2 py-1 text-center font-bold">{r.total}</td>
                  {r.dayScores.map((s, i) => (
                    <td key={i} className={`border border-[#cfcfcf] px-2 py-1 text-center ${s === 0 ? "text-red-600" : ""}`}>{s}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function DayScoreCard({ day, startDate, trainees, evals, reload }: {
  day: number; startDate: string | null; trainees: any[]; evals: any[]; reload: () => void;
}) {
  const archive = useArchive();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [locked, setLocked] = useState(true);
  const fileRef = useRef<HTMLInputElement>(null);
  const snapshot = useMemo(
    () => buildScoreSnapshot(day, startDate, trainees, evals),
    [day, startDate, trainees, evals],
  );
  const [announced, setAnnounced] = useSetting<any>(`announcement_day_${day}`, null);
  const announcedAt = announced?.announced_at as string | undefined;

  const flash = (m: string) => { setMsg(m); setTimeout(() => setMsg(""), 3500); };

  const announce = async () => {
    const payload = { ...snapshot, announced_at: new Date().toISOString() };
    // Unannounce all other days first — only one day may be announced at a time.
    try {
      const ws = getWsId();
      await supabase
        .from("app_settings")
        .delete()
        .eq("workspace_id", ws)
        .like("key", "announcement_day_%")
        .neq("key", `announcement_day_${day}`);
    } catch {}
    // Per-day key (new): only shows on that day's trainee checklist
    await setAnnounced(payload);
    // Keep legacy key in sync for compatibility
    await setSetting("announcement", payload);
    flash(`Day ${day} announced to trainees. Previous announcements cleared.`);
  };


  const unannounce = async () => {
    if (!window.confirm(`Cancel the Day ${day} evaluation announcement? Trainees will no longer see it.`)) return;
    await setAnnounced(null as any);
    await setSetting("announcement", null);
    flash(`Day ${day} announcement cancelled.`);
  };

  const downloadCsv = () => {
    const rows = [snapshot.headers, ...snapshot.rows];
    const csv = rows.map((r) =>
      r.map((c) => {
        const s = String(c ?? "");
        return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
      }).join(","),
    ).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `evaluation-day-${day}-${snapshot.date || ""}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const toggleCell = async (rowIndex: number, colIndex: number, nextValue: 0 | 1) => {
    const colName = snapshot.headers[colIndex];
    const trainee = trainees[rowIndex];
    if (!trainee || !colName) return;
    const ev = evals.find((e) => e.trainee_id === trainee.id);
    const verified = { ...(ev?.verified_tasks || {}), [colName]: !!nextValue };
    if (archive) {
      archive.updateEvaluation(trainee.id, day, {
        verified_tasks: verified,
        corrections: ev?.corrections || [],
        mistake_images: ev?.mistake_images || {},
      });
      await reload();
      return;
    }
    await supabase.from("admin_evaluations").upsert(
      {
        workspace_id: getWsId(),
        trainee_id: trainee.id,
        day_number: day,
        verified_tasks: verified,
        corrections: ev?.corrections || [],
        mistake_images: ev?.mistake_images || {},
      },
      { onConflict: "workspace_id,trainee_id,day_number" },
    );
    await reload();
  };

  const importCsv = async (file: File) => {
    setBusy(true);
    try {
      let text = await file.text();
      if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
      const firstLine2 = text.split(/\r?\n/, 1)[0] || "";
      const counts2 = { ",": 0, ";": 0, "\t": 0 } as Record<string, number>;
      let inQ2 = false;
      for (const ch of firstLine2) {
        if (ch === '"') inQ2 = !inQ2;
        else if (!inQ2 && (ch === "," || ch === ";" || ch === "\t")) counts2[ch]++;
      }
      const D2 =
        counts2["\t"] > counts2[","] && counts2["\t"] >= counts2[";"] ? "\t" :
        counts2[";"] > counts2[","] ? ";" : ",";
      const parseCsv = (value: string): string[][] => {
        const rows: string[][] = [];
        let row: string[] = [];
        let cur = "";
        let q = false;
        for (let i = 0; i < value.length; i++) {
          const ch = value[i];
          if (q) {
            if (ch === '"' && value[i + 1] === '"') { cur += '"'; i++; }
            else if (ch === '"') q = false;
            else cur += ch;
          } else {
            if (ch === '"') q = true;
            else if (ch === D2) { row.push(cur); cur = ""; }
            else if (ch === "\n") {
              row.push(cur);
              if (row.some((cell) => cell.trim())) rows.push(row);
              row = [];
              cur = "";
            }
            else if (ch !== "\r") cur += ch;
          }
        }
        row.push(cur);
        if (row.some((cell) => cell.trim())) rows.push(row);
        return rows;
      };
      const rows = parseCsv(text);
      if (rows.length < 2) throw new Error("Empty CSV.");
      const rawHeaders = rows[0].map((h) => h.replace(/\s+/g, " ").trim());
      // find Source id column
      const sourceIdx = rawHeaders.findIndex((h) => /source\s*id/i.test(h));
      if (sourceIdx < 0) throw new Error('CSV must include a "Source id" column.');
      // pick task columns: skip Source id, Name, weekday/date "total" col
      const skip = new Set<number>([sourceIdx]);
      rawHeaders.forEach((h, i) => {
        if (/^name$/i.test(h)) skip.add(i);
        if (/^batch\s*#?$/i.test(h)) skip.add(i);
        if (/^total\s*(pts?|points?|score)?$/i.test(h)) skip.add(i);
        if (/^(monday|tuesday|wednesday|thursday|friday|saturday|sunday|day\s*\d+)$/i.test(h)) skip.add(i);
      });
      // Canonical task columns we accept for this day
      const canonicalCols = snapshot.headers.slice(3); // after Source id, Name, weekday
      const taskCols: { idx: number; name: string }[] = [];
      rawHeaders.forEach((h, i) => {
        if (skip.has(i)) return;
        // Fuzzy match the header to one of our canonical columns
        const matched = matchHeader(h, canonicalCols);
        if (!matched) return;
        if (EXCLUDED_SCORE_COLUMNS.has(matched)) return;
        taskCols.push({ idx: i, name: matched });
      });
      let updated = 0;
      for (let li = 1; li < rows.length; li++) {
        const row = rows[li];
        const sid = (row[sourceIdx] || "").trim();
        if (!sid) continue;
        const trainee = trainees.find((t) => String(t.source_id).trim() === sid);
        if (!trainee) continue;
        const ev = evals.find((e) => e.trainee_id === trainee.id);
        const verified: Record<string, boolean> = { ...(ev?.verified_tasks || {}) };
        for (const c of taskCols) {
          const raw = (row[c.idx] || "").trim();
          verified[c.name] = raw === "1" || /^true$/i.test(raw) || /^yes$/i.test(raw) || /^✓$/.test(raw);
        }
        await supabase.from("admin_evaluations").upsert(
          {
            workspace_id: getWsId(),
            trainee_id: trainee.id,
            day_number: day,
            verified_tasks: verified,
            corrections: ev?.corrections || [],
            mistake_images: ev?.mistake_images || {},
          },
          { onConflict: "workspace_id,trainee_id,day_number" },
        );
        updated++;
      }
      await reload();
      flash(`Imported ${updated} trainee scores from CSV.`);
    } catch (e: any) {
      alert(`CSV import failed: ${e.message || e}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="glass-card p-4 shadow-sm">
      <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
        <p className="text-sm font-bold uppercase">
          DAY {day} EVALUATION RESULT {snapshot.date && <span className="font-mono text-xs text-muted-foreground ml-2">{snapshot.date}</span>}
        </p>
        <div className="flex items-center gap-2 flex-wrap">
          <button onClick={() => setLocked((l) => !l)}
            className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-xs font-semibold ${locked ? "bg-muted" : "bg-amber-100 border-amber-400 text-amber-900"}`}
            title={locked ? "Cells are read-only — click to enable editing" : "Cells are editable — click to lock"}>
            {locked ? <><Lock className="h-3 w-3" /> Locked</> : <><Unlock className="h-3 w-3" /> Unlocked</>}
          </button>
          {!archive && (
            <>
              <button onClick={announce}
                className="inline-flex items-center gap-1 rounded bg-green-600 px-3 py-1 text-xs font-semibold text-white">
                <Megaphone className="h-3 w-3" /> {announced ? "Re-announce" : "Announce to trainees"}
              </button>
              {announced && (
                <>
                  <span
                    className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-800"
                    title={announcedAt ? `Announced ${new Date(announcedAt).toLocaleString()}` : "Currently announced"}>
                    ● ANNOUNCED{announcedAt ? ` · ${new Date(announcedAt).toLocaleString()}` : ""}
                  </span>
                  <button onClick={unannounce}
                    className="inline-flex items-center gap-1 rounded border border-red-300 bg-red-50 px-3 py-1 text-xs font-semibold text-red-700 hover:bg-red-100">
                    <X className="h-3 w-3" /> Cancel announcement
                  </button>
                </>
              )}
              <button onClick={() => fileRef.current?.click()} disabled={busy}
                className="inline-flex items-center gap-1 rounded bg-yellow-400 px-3 py-1 text-xs font-bold text-black hover:bg-yellow-300">
                <Upload className="h-3 w-3" /> Import CSV
              </button>
              <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) importCsv(f); e.currentTarget.value = ""; }} />
            </>
          )}
          <button onClick={downloadCsv}
            className="inline-flex items-center gap-1 rounded bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground hover:bg-primary/90 transition">
            <Download className="h-3 w-3" /> Download evaluation record
          </button>
        </div>
      </div>
      {msg && <p className="text-xs text-green-700 mb-2">{msg}</p>}
      <ScoreTable snapshot={snapshot} height="none" onToggleCell={locked ? undefined : toggleCell} />
    </div>
  );
}

// ---------------- ATTENDANCE REPORT TAB ----------------

function AttendanceReportTab({ country }: { country: string }) {
  const archive = useArchive();
  const [startDate, setStartDate] = useState<string>("");
  const [today, setToday] = useState<number | null>(null);
  const [attendance, setAttendance] = useState<AttendanceRow[]>([]);
  const [allEvals, setAllEvals] = useState<any[]>([]);
  const [trainees, setTrainees] = useState<any[]>([]);
  const [manual, setManualState] = useSetting<Record<string, Record<string, string[]>>>(
    "attendance_report_manual",
    {},
  );
  const [overrides, setOverridesState] = useSetting<
    Record<string, Record<string, { add: string[]; remove: string[] }>>
  >("attendance_report_overrides", {});
  const [finalizeDay, setFinalizeDay] = useState<number | null>(null);
  const [finalizeSelected, setFinalizeSelected] = useState<Set<string>>(new Set());
  const [finalizeBusy, setFinalizeBusy] = useState(false);
  const [schedule, setSchedule] = useState<ScheduleConfig | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [shiftAssignment, setShiftAssignment] = useState<AssignmentDef | null>(null);
  const [shiftPicks, setShiftPicks] = useState<Record<string, string | null>>({});
  // Frozen per-day snapshots keyed by day_number. A day with a snapshot is
  // rendered from the snapshot payload verbatim — never recomputed — so
  // finalized reports stay a permanent record.
  const [snapshots, setSnapshots] = useState<
    Record<number, { payload: any; finalized_at: string }>
  >({});

  useEffect(() => {
    (async () => {
      const sched = await getSetting<ScheduleConfig>("schedule_config");
      setSchedule(sched);
      if (archive) {
        const sched = (archive.snapshot.training_schedule || []);
        const s = sched.length ? sched[sched.length - 1] : null;
        setStartDate(s?.start_date || "");
        setToday(computeTrainingDay(s?.start_date ?? null, country));
        setAllEvals(archive.snapshot.admin_evaluations || []);
        setTrainees(archive.snapshot.trainees || []);
        setAttendance((archive.snapshot as any).attendance || []);
        return;
      }
      const ws = getWsId();
      const { data: s } = await supabase.from("training_schedule").select("*").eq("workspace_id", ws).order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (s) setStartDate((s as any).start_date);
      setToday(computeTrainingDay((s as any)?.start_date ?? null, country));
      const [{ data: e }, { data: tr }, { data: a }] = await Promise.all([
        supabase.from("admin_evaluations").select("*").eq("workspace_id", ws),
        supabase.from("trainees").select("*").eq("workspace_id", ws).order("sort_order").order("created_at"),
        supabase.from("attendance").select("*").eq("workspace_id", ws),
      ]);
      setAllEvals(e || []);
      // Recover orphan trainees (hard-deleted in the past) from attendance
      // snapshots so their historical rows still surface in the report.
      const trList = (tr as any[]) || [];
      const known = new Set(trList.map((t) => t.id));
      const orphans = new Map<string, any>();
      for (const row of ((a as any[]) || [])) {
        if (!row.trainee_id || known.has(row.trainee_id) || orphans.has(row.trainee_id)) continue;
        orphans.set(row.trainee_id, {
          id: row.trainee_id,
          full_name: row.snapshot_full_name || "(removed trainee)",
          country: row.snapshot_country || null,
          removed_at: row.created_at || new Date().toISOString(),
        });
      }
      setAttendance((a as AttendanceRow[]) || []);
      // Load the shift assignment definition and per-trainee picks so the
      // bottom WORKING/REMOVED block can group active trainees by shift.
      const allTrainees = [...trList, ...Array.from(orphans.values())];
      // Dedupe accidental duplicates by full_name so a stray copy without
      // any attendance row does NOT silently show up as ABSENT on every day.
      const attCountByTid = new Map<string, number>();
      for (const r of ((a as any[]) || [])) {
        attCountByTid.set(r.trainee_id, (attCountByTid.get(r.trainee_id) || 0) + 1);
      }
      const dedupedByName = new Map<string, any>();
      for (const t of allTrainees) {
        const nm = String(t.full_name || "").trim().toLowerCase();
        if (!nm) { dedupedByName.set(t.id, t); continue; }
        const prev = dedupedByName.get(nm);
        if (!prev) { dedupedByName.set(nm, t); continue; }
        const prevN = attCountByTid.get(prev.id) || 0;
        const curN = attCountByTid.get(t.id) || 0;
        if (curN > prevN) dedupedByName.set(nm, t);
      }
      const uniqueTrainees = Array.from(dedupedByName.values());
      setTrainees(uniqueTrainees);
      const picksKeys = allTrainees.map((t: any) => assignmentsSettingKey(t.id));
      const [mgmtRes, picksRes] = await Promise.all([
        supabase.from("app_settings").select("value").eq("workspace_id", ws).eq("key", MANAGE_ASSIGNMENTS_KEY).maybeSingle(),
        picksKeys.length
          ? supabase.from("app_settings").select("key,value").eq("workspace_id", ws).in("key", picksKeys)
          : Promise.resolve({ data: [] as any[] } as any),
      ]);
      const defs: AssignmentDef[] = Array.isArray((mgmtRes as any)?.data?.value)
        ? ((mgmtRes as any).data.value as AssignmentDef[])
        : DEFAULT_ASSIGNMENTS;
      const shiftDef = defs.find((a) => a.id === SHIFT_ASSIGNMENT_ID) || null;
      setShiftAssignment(shiftDef);
      const byKey = new Map<string, any>();
      ((picksRes as any).data || []).forEach((s: any) => byKey.set(s.key, s.value));
      const picksMap: Record<string, string | null> = {};
      for (const t of allTrainees) {
        const picks = (byKey.get(assignmentsSettingKey(t.id)) as AssignmentPicks) || {};
        if (!shiftDef) { picksMap[t.id] = null; continue; }
        const pick = getSlotPick(picks, shiftDef.id, shiftDef.slots[0]?.id || "shift");
        picksMap[t.id] = resolveAssignmentPickTitle(shiftDef, pick);
      }
      setShiftPicks(picksMap);
      // Load frozen per-day snapshots for this workspace.
      const { data: snaps } = await supabase
        .from("attendance_report_snapshots")
        .select("day_number, payload, finalized_at")
        .eq("workspace_id", ws);
      const snapMap: Record<number, { payload: any; finalized_at: string }> = {};
      for (const r of (snaps as any[]) || []) {
        const payload = r.payload || {};
        if (Array.isArray(payload.sections)) {
          payload.sections = payload.sections.filter((s: any) => s?.key !== "LACK_IMPROVEMENT");
        }
        snapMap[r.day_number] = { payload, finalized_at: r.finalized_at };
      }
      setSnapshots(snapMap);
    })();
  }, [country, archive?.snapshot, reloadTick]);

  useEffect(() => {
    if (archive) return;
    const ws = getWsId();
    const ch = supabase
      .channel(`attendance-report:${ws}:${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "attendance", filter: `workspace_id=eq.${ws}` }, () => {
        setReloadTick((n) => n + 1);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "trainees", filter: `workspace_id=eq.${ws}` }, () => {
        setReloadTick((n) => n + 1);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "attendance_report_snapshots", filter: `workspace_id=eq.${ws}` }, () => {
        setReloadTick((n) => n + 1);
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [archive]);

  const nameOf = (id: string) => trainees.find((t) => t.id === id)?.full_name || "—";

  // Attendance status per (trainee, day)
  const attByTraineeDay = useMemo(() => {
    const m = new Map<string, "present" | "late" | "absent">();
    for (const r of attendance) {
      if (!r.day_number) continue;
      // Use the current status only. `original_status` preserves history for
      // the Attendance tab's LATE/ABSENT badges, but this report must reflect
      // the coach's latest edit — a trainee reclassified to present should no
      // longer appear in the absent list.
      let st = r.status as "present" | "late" | "absent";
      // A declined login-screenshot approval demotes present/late to absent
      // for the purpose of the daily attendance report.
      if ((r as any).login_screenshot_approval === "declined" && (st === "present" || st === "late")) {
        st = "absent";
      }
      m.set(`${r.trainee_id}:${r.day_number}`, st);
    }
    return m;
  }, [attendance]);

  // (trainee, day) -> whether the trainee uploaded their TalkyTimes login
  // screenshot. Used to surface the "Present But did not provide Login
  // screenshot" bucket for present/late trainees who skipped the upload.
  const loginScreenshotByTraineeDay = useMemo(() => {
    const m = new Map<string, boolean>();
    for (const r of attendance) {
      if (!r.day_number) continue;
      // Considered "provided" if: they uploaded a URL AND the coach hasn't
      // declined it, OR the coach approved via the Approval tab.
      const url = !!(r as any).login_screenshot_url;
      const approval = (r as any).login_screenshot_approval as string | null;
      const provided = approval === "approved" || (url && approval !== "declined");
      m.set(`${r.trainee_id}:${r.day_number}`, provided);
    }
    return m;
  }, [attendance]);
  const missingLoginScreenshot = (tid: string, d: number) => {
    const st = attByTraineeDay.get(`${tid}:${d}`);
    if (st !== "present" && st !== "late") return false;
    return !loginScreenshotByTraineeDay.get(`${tid}:${d}`);
  };

  // Score per (trainee, day) — verified task count. Mirrors the score
  // table shown to the coach by excluding Login/Logout ice-breaker columns,
  // so "low activity" thresholds match the number the coach actually sees.
  const scoreByTraineeDay = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of allEvals) {
      const v = e.verified_tasks || {};
      let n = 0;
      for (const [k, val] of Object.entries(v)) {
        if (!val) continue;
        if (EXCLUDED_SCORE_COLUMNS.has(k)) continue;
        n++;
      }
      m.set(`${e.trainee_id}:${e.day_number}`, n);
    }
    return m;
  }, [allEvals]);

  // A trainee counts as absent for day D if:
  //  - Their attendance row is marked absent, OR
  //  - They have no attendance row for that day and D is on/before today
  //    (mirrors the Attendance tab's synthetic-absent behaviour).
  const hasAnyRow = (tid: string, d: number) => attByTraineeDay.has(`${tid}:${d}`);
  const isAbsent = (tid: string, d: number) => {
    if (attByTraineeDay.get(`${tid}:${d}`) === "absent") return true;
    if (!hasAnyRow(tid, d) && (today || 0) >= d) return true;
    return false;
  };
  const attendedButZero = (tid: string, d: number) => {
    const st = attByTraineeDay.get(`${tid}:${d}`);
    if (st !== "present" && st !== "late") return false;
    return (scoreByTraineeDay.get(`${tid}:${d}`) || 0) === 0;
  };
  // "Low activity" = attended (present/late) but scored below the day's
  // threshold. Day 1 has fewer tasks, so low = 1 or 0; Days 2–6 = 4 or below.
  const lowThresholdForDay = (d: number) => (d === 1 ? 1 : 4);
  const attendedLow = (tid: string, d: number) => {
    const st = attByTraineeDay.get(`${tid}:${d}`);
    if (st !== "present" && st !== "late") return false;
    return (scoreByTraineeDay.get(`${tid}:${d}`) || 0) <= lowThresholdForDay(d);
  };
  // A day is considered "done evaluating" once the coach has clicked
  // ✓ DONE EVALUATING ALL for that day — which stamps finalized_at on the
  // admin_evaluations rows for every trainee that day.
  const finalizedDays = useMemo(() => {
    const s = new Set<number>();
    for (const e of allEvals) if (e?.finalized_at && e?.day_number) s.add(e.day_number);
    return s;
  }, [allEvals]);
  const isDayFinalized = (d: number) => finalizedDays.has(d);

  // ❌ badge lookup (3+ consecutive days same correction) — reused rule.
  const evalsByDay = useMemo(() => {
    const m: Record<number, any[]> = {};
    allEvals.forEach((e) => { (m[e.day_number] ||= []).push(e); });
    return m;
  }, [allEvals]);

  const days = useMemo(() => {
    const t = today || 0;
    if (!t || !startDate) return [];
    // A day appears in the report as soon as its scheduled start time has
    // passed in the trainee timezone. (Auto-absent still runs on its own
    // +5h timer — this gate only controls when the day card is visible.)
    const tzCountry = schedule?.trainee_country || country;
    const tz = (tzCountry ? countryByCode(tzCountry)?.tz : null)
      || Intl.DateTimeFormat().resolvedOptions().timeZone;
    // When the coach's time simulator is on, its date/time is authored as
    // trainee-local wall time already — don't run it through another tz shift.
    let todayDate: string;
    let curMin: number;
    const sim = (useTimeSimStore ? useTimeSimStore.getState() : null) as any;
    if (sim?.enabled && sim?.date) {
      todayDate = sim.date;
      const [sh, sm] = (sim.time || "00:00").split(":").map(Number);
      curMin = (sh || 0) * 60 + (sm || 0);
    } else {
      const now = getCurrentSystemTime();
      todayDate = localDateStringInTz(now, tz);
      const parts = new Intl.DateTimeFormat("en-US", {
        timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false,
      }).formatToParts(now);
      const hh = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
      const mm = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
      curMin = (hh === 24 ? 0 : hh) * 60 + mm;
    }
    let maxDay = 0;
    for (let d = 1; d <= t; d++) {
      const dayDate = dayDateString(startDate, d);
      if (todayDate > dayDate) { maxDay = d; continue; }
      if (todayDate < dayDate) break;
      const startStr = schedule?.trainee_times?.[d] || "09:00";
      const [sh, sm] = startStr.split(":").map(Number);
      const threshold = (sh || 0) * 60 + (sm || 0);
      if (curMin >= threshold) maxDay = d;
      break;
    }
    return Array.from({ length: maxDay }, (_, i) => i + 1);
  }, [today, startDate, schedule, country]);

  // Manual coach-filled buckets: QUIT, LEFT THE GC, VIOLATION, REBATCH
  const MANUAL_BUCKETS = ["QUIT", "LEFT THE GC", "REMOVED (Violation)", "REQUESTS TO REBATCH"] as const;
  const getManual = (day: number, bucket: string) => manual?.[String(day)]?.[bucket] || [];
  const setManual = async (day: number, bucket: string, list: string[]) => {
    const next = { ...(manual || {}) };
    next[String(day)] = { ...(next[String(day)] || {}), [bucket]: list };
    await setManualState(next);
  };

  // Manual overrides for auto-computed sections (coach can add/remove any
  // trainee from any auto section — coach edits always win over detection).
  const getOverride = (day: number, key: string) =>
    overrides?.[String(day)]?.[key] || { add: [] as string[], remove: [] as string[] };
  const applyOverride = (day: number, key: string, base: string[]) => {
    const o = getOverride(day, key);
    const rem = new Set(o.remove);
    const out = base.filter((id) => !rem.has(id));
    for (const id of o.add) if (!out.includes(id)) out.push(id);
    return out;
  };
  const toggleOverride = async (day: number, key: string, id: string, currentlyIn: boolean) => {
    const next = { ...(overrides || {}) };
    next[String(day)] = { ...(next[String(day)] || {}) };
    const cur = next[String(day)][key] || { add: [], remove: [] };
    let add = [...(cur.add || [])];
    let remove = [...(cur.remove || [])];
    if (currentlyIn) {
      if (add.includes(id)) add = add.filter((x) => x !== id);
      else if (!remove.includes(id)) remove.push(id);
    } else {
      if (remove.includes(id)) remove = remove.filter((x) => x !== id);
      else if (!add.includes(id)) add.push(id);
    }
    next[String(day)][key] = { add, remove };
    await setOverridesState(next);
  };

  const SECTIONS: Array<{ key: string; label: string; onDay1?: "only" | "hide" }> = [
    { key: "DAY1_NOT_ATTEND", label: "DID NOT ATTEND THE DAY 1 ZOOM MEETING", onDay1: "only" },
    { key: "ABSENT", label: "ABSENT", onDay1: "hide" },
    { key: "NO_LOGIN_SCREENSHOT", label: "Present But did not provide Login screenshot" },
    { key: "REMOVED_2_ABSENT", label: "REMOVED (2 Days ABSENT)" },
    { key: "REMOVED_NO_ACT_YEST_ABS_TODAY", label: "REMOVED (No activity yesterday & Absent today)" },
    { key: "REMOVED_2_LOW_ACT", label: "REMOVED (2 Days No/Low Activity)" },
    { key: "REMOVED_1_NO_1_ABS", label: "REMOVED (1 Day No activity & 1 Day Absent)" },
    
    { key: "QUIT", label: "QUIT" },
    { key: "LEFT THE GC", label: "LEFT THE GC" },
    { key: "REMOVED (Violation)", label: "REMOVED (Violation)" },
    { key: "REQUESTS TO REBATCH", label: "REQUESTS TO REBATCH" },
  ];
  const REMOVED_KEYS = new Set<string>([
    "REMOVED_2_ABSENT", "REMOVED_NO_ACT_YEST_ABS_TODAY", "REMOVED_2_LOW_ACT",
    "REMOVED_1_NO_1_ABS",
    "DAY1_NOT_ATTEND",
    "QUIT", "LEFT THE GC", "REMOVED (Violation)", "REQUESTS TO REBATCH",
  ]);
  const REMOVAL_SECTION_KEYS = Array.from(REMOVED_KEYS);

  // Track cumulatively removed trainees so they never appear again on later days.
  const removedByEndOfDay = new Map<number, Set<string>>();
  const perDay = days.map((d) => {
    const priorRemoved = new Set<string>();
    for (let p = 1; p < d; p++) {
      const s = removedByEndOfDay.get(p);
      if (s) s.forEach((x) => priorRemoved.add(x));
    }
    const isActive = (tid: string) => !priorRemoved.has(tid);

    const absentToday = trainees.filter((t) => isActive(t.id) && isAbsent(t.id, d)).map((t) => t.id);
    const zeroToday = trainees.filter((t) => isActive(t.id) && attendedButZero(t.id, d)).map((t) => t.id);
    const lowToday = trainees.filter((t) => isActive(t.id) && attendedLow(t.id, d)).map((t) => t.id);

    const wasAbsentBefore = (tid: string) => {
      // Only count days with an explicit `absent` attendance row. A missing
      // row for a prior day (e.g. a mis-numbered / duplicated day_number in
      // the data) must NOT be treated as absent here — otherwise trainees
      // get flagged as "2 Days Absent" for data gaps they never caused.
      for (let p = 1; p < d; p++) {
        if (attByTraineeDay.get(`${tid}:${p}`) === "absent") return true;
      }
      return false;
    };
    const wasZeroBefore = (tid: string) => {
      for (let p = 1; p < d; p++) if (attendedButZero(tid, p)) return true;
      return false;
    };
    const zeroYesterday = (tid: string) => d > 1 && attendedButZero(tid, d - 1);
    // "Low activity yesterday" — attended yesterday but scored at/under the
    // day's low threshold (Day 1: ≤1; Days 2–6: ≤4). Uses whatever scores
    // the coach has entered for yesterday; no need to wait for the
    // ✓ DONE EVALUATING ALL button.
    const lowYesterday = (tid: string) => d > 1 && attendedLow(tid, d - 1);
    const wasLowBefore = (tid: string) => {
      for (let p = 1; p < d; p++) if (attendedLow(tid, p)) return true;
      return false;
    };
    const absentYesterday = (tid: string) =>
      d > 1 && attByTraineeDay.get(`${tid}:${d - 1}`) === "absent";

    const evaluated = isDayFinalized(d);
    // Red-text IDs for entries that only surface AFTER the coach clicks
    // ✓ DONE EVALUATING ALL and a fresh low score is detected today.
    const redThisDay: Record<string, Set<string>> = {
      REMOVED_2_LOW_ACT: new Set<string>(),
      REMOVED_1_NO_1_ABS: new Set<string>(),
      NO_LOGIN_SCREENSHOT: new Set<string>(),
    };
    // Deferred (post-evaluation) portions.
    const lowLowAfterEval = evaluated
      ? lowToday.filter((id) => wasLowBefore(id))
      : [];
    lowLowAfterEval.forEach((id) => redThisDay.REMOVED_2_LOW_ACT.add(id));
    const lowTodayAbsentBeforeAfterEval = evaluated
      ? lowToday.filter((id) => wasAbsentBefore(id) || absentYesterday(id))
      : [];
    lowTodayAbsentBeforeAfterEval.forEach((id) => redThisDay.REMOVED_1_NO_1_ABS.add(id));

    // Auto-detected base sets for this day.
    const baseAuto: Record<string, string[]> = {
      
      REMOVED_2_ABSENT: absentToday.filter((id) => wasAbsentBefore(id)),
      REMOVED_NO_ACT_YEST_ABS_TODAY: absentToday.filter(
        (id) => zeroYesterday(id) || lowYesterday(id),
      ),
      // 2 Days No/Low Activity — only surfaces after DONE EVALUATING ALL.
      REMOVED_2_LOW_ACT: lowLowAfterEval,
      // 1 Day No activity & 1 Day Absent —
      //   • Absent today + prior low activity → surfaces immediately.
      //   • Low today + prior absent → surfaces only after DONE EVALUATING ALL (red).
      REMOVED_1_NO_1_ABS: [
        ...absentToday.filter((id) => wasLowBefore(id)),
        ...lowTodayAbsentBeforeAfterEval,
      ],
      ABSENT: d === 1 ? [] : absentToday,
      DAY1_NOT_ATTEND: d === 1 ? absentToday : [],
      NO_LOGIN_SCREENSHOT: trainees
        .filter((t) => isActive(t.id) && missingLoginScreenshot(t.id, d))
        .map((t) => t.id),
    };
    // Every trainee listed in the "Present But did not provide Login
    // screenshot" bucket is rendered red.
    (baseAuto.NO_LOGIN_SCREENSHOT || []).forEach((id) =>
      redThisDay.NO_LOGIN_SCREENSHOT.add(id),
    );

    // Apply coach overrides on top of every section (auto + manual).
    // Drop IDs that no longer resolve to a known trainee — otherwise deleted
    // trainees still referenced in a coach override's `add` list render as
    // blank "—" bullets and would be counted for finalize/removal.
    const knownIds = new Set(trainees.map((t) => t.id));
    const final: Record<string, string[]> = {};
    for (const s of SECTIONS) {
      const base = baseAuto[s.key] ?? getManual(d, s.key);
      final[s.key] = applyOverride(d, s.key, base).filter(
        (id) => isActive(id) && knownIds.has(id),
      );
    }
    // Dedupe among AUTO sections only (removal sections claim IDs before the
    // generic ABSENT / NO_LOGIN_SCREENSHOT / DAY1_NOT_ATTEND buckets). Manual
    // coach-filled buckets (QUIT / LEFT THE GC / VIOLATION / REBATCH) do NOT
    // participate in dedupe — a trainee who is coach-marked as "Left GC" will
    // still appear in ABSENT with a small tag so the coach sees both facts.
    const priorityOrder = [
      "QUIT",
      "LEFT THE GC",
      "REMOVED (Violation)",
      "REQUESTS TO REBATCH",
      "REMOVED_2_ABSENT",
      "REMOVED_NO_ACT_YEST_ABS_TODAY",
      "REMOVED_2_LOW_ACT",
      "REMOVED_1_NO_1_ABS",
      
      "DAY1_NOT_ATTEND",
      "ABSENT",
      "NO_LOGIN_SCREENSHOT",
    ];
    const seen = new Set<string>();
    for (const key of priorityOrder) {
      if (!final[key]) continue;
      final[key] = Array.from(new Set(final[key])).filter((id) => !seen.has(id));
      final[key].forEach((id) => seen.add(id));
    }

    // Build a per-trainee tag from manual buckets so their name shows a small
    // "(Left GC)" / "(Rebatch)" / "(Quit)" / "(Violation)" badge everywhere
    // else they appear in this day's report.
    const MANUAL_SHORT: Record<string, string> = {
      "QUIT": "Quit",
      "LEFT THE GC": "Left GC",
      "REMOVED (Violation)": "Violation",
      "REQUESTS TO REBATCH": "Rebatch",
    };
    const tagsById: Record<string, string[]> = {};
    for (const k of MANUAL_BUCKETS) {
      const short = MANUAL_SHORT[k];
      for (const id of final[k] || []) {
        (tagsById[id] ||= []).push(short);
      }
    }

    // All REMOVED / QUIT / LEFT / REBATCH sections end the trainee's participation.
    const removedThisDay = new Set<string>();
    for (const k of REMOVED_KEYS) (final[k] || []).forEach((id) => removedThisDay.add(id));
    removedByEndOfDay.set(d, removedThisDay);

    // Everyone listed in ANY section this day except the plain ABSENT list is
    // subject for removal in the Finalize popup.
    const ABSENT_KEYS = new Set(["ABSENT", "NO_LOGIN_SCREENSHOT"]);
    const finalizeIds: string[] = [];
    const seenFin = new Set<string>();
    for (const s of SECTIONS) {
      if (ABSENT_KEYS.has(s.key)) continue;
      for (const id of final[s.key] || []) {
        if (!seenFin.has(id)) { seenFin.add(id); finalizeIds.push(id); }
      }
    }

    return { day: d, final, removedIds: Array.from(removedThisDay), finalizeIds, redBySection: redThisDay, tagsById };
  });


  // Freeze the current computed report for a day into the snapshots table.
  // Called when the coach presses Finalize (Save or Save-and-remove). After
  // this, the day's card renders from the snapshot payload verbatim and
  // never recomputes — later attendance edits / trainee removals do not
  // change a finalized day's report.
  const saveSnapshot = async (day: number) => {
    const info = perDay.find((x) => x.day === day);
    if (!info) return;
    const ws = getWsId();
    const dateStr = startDate ? dayDateString(startDate, day) : null;
    const tagsById = (info as any).tagsById as Record<string, string[]> | undefined;
    const sections = SECTIONS.map((s) => {
      const ids = info.final[s.key] || [];
      const red = (info as any).redBySection?.[s.key] as Set<string> | undefined;
      const isManual = (MANUAL_BUCKETS as readonly string[]).includes(s.key);
      return {
        key: s.key,
        label: s.label,
        onDay1: s.onDay1 || null,
        entries: ids.map((id) => ({
          id,
          name: nameOf(id),
          red: !!red?.has(id),
          tags: isManual ? [] : (tagsById?.[id] || []),
        })),
      };
    });

    const payload = { day, date: dateStr, sections };
    const stamp = new Date().toISOString();
    const { error } = await supabase.from("attendance_report_snapshots").upsert(
      {
        workspace_id: ws,
        day_number: day,
        day_date: dateStr,
        payload: payload as any,
        finalized_at: stamp,
      } as any,
      { onConflict: "workspace_id,day_number" },
    );
    if (error) {
      console.error("saveSnapshot failed", error);
      return;
    }
    setSnapshots((prev) => ({ ...prev, [day]: { payload, finalized_at: stamp } }));
  };
  const deleteSnapshot = async (day: number) => {
    const ws = getWsId();
    const { error } = await supabase
      .from("attendance_report_snapshots")
      .delete()
      .eq("workspace_id", ws)
      .eq("day_number", day);
    if (error) {
      console.error("deleteSnapshot failed", error);
      return;
    }
    setSnapshots((prev) => {
      const next = { ...prev };
      delete next[day];
      return next;
    });
  };

  const isStillInAnyRemovalSection = (
    traineeId: string,
    changed?: { day: number; sectionKey: string; nextIds: string[] },
  ) => {
    for (const info of perDay) {
      for (const key of REMOVAL_SECTION_KEYS) {
        const list = changed && info.day === changed.day && key === changed.sectionKey
          ? changed.nextIds
          : (info.final[key] || []);
        if (list.includes(traineeId)) return true;
      }
    }
    return false;
  };

  const clearRemovedStatus = async (traineeId: string) => {
    const t = trainees.find((x) => x.id === traineeId) as any;
    if (!t?.removed_at) return;
    const ws = getWsId();
    const { error } = await supabase.from("trainees")
      .update({ removed_at: null, removal_reason: null } as any)
      .eq("workspace_id", ws)
      .eq("id", traineeId);
    if (error) {
      console.error("restore trainee failed", error);
      return;
    }
    setTrainees((prev) => prev.map((x) => x.id === traineeId
      ? { ...x, removed_at: null, removal_reason: null } as any
      : x));
  };

  const clearRemovedStatusIfNoRemovalLeft = async (
    traineeId: string,
    changed: { day: number; sectionKey: string; nextIds: string[] },
  ) => {
    if (!isStillInAnyRemovalSection(traineeId, changed)) {
      await clearRemovedStatus(traineeId);
    }
  };

  const restoreTraineeToBatch = async (traineeId: string) => {
    const nextManual: Record<string, Record<string, string[]>> = { ...(manual || {}) };
    let manualChanged = false;
    for (const dayKey of Object.keys(nextManual)) {
      const per = { ...(nextManual[dayKey] || {}) };
      for (const key of MANUAL_BUCKETS) {
        const cur = per[key] || [];
        if (cur.includes(traineeId)) {
          per[key] = cur.filter((id) => id !== traineeId);
          manualChanged = true;
        }
      }
      nextManual[dayKey] = per;
    }

    const nextOverrides: Record<string, Record<string, { add: string[]; remove: string[] }>> = { ...(overrides || {}) };
    let overridesChanged = false;
    const overrideDayKeys = new Set([...days.map(String), ...Object.keys(nextOverrides)]);
    for (const dayKey of overrideDayKeys) {
      const per = { ...(nextOverrides[dayKey] || {}) };
      for (const key of REMOVAL_SECTION_KEYS) {
        const cur = per[key] || { add: [], remove: [] };
        const add = (cur.add || []).filter((id) => id !== traineeId);
        const remove = Array.from(new Set([...(cur.remove || []), traineeId]));
        if (add.length !== (cur.add || []).length || remove.length !== (cur.remove || []).length) {
          overridesChanged = true;
        }
        per[key] = { add, remove };
      }
      nextOverrides[dayKey] = per;
    }

    await Promise.all([
      manualChanged ? setManualState(nextManual) : Promise.resolve(),
      overridesChanged ? setOverridesState(nextOverrides) : Promise.resolve(),
    ]);
    await clearRemovedStatus(traineeId);
  };

  const BucketBlock = ({ day, sectionKey, label, ids, redIds, tagsById }: { day: number; sectionKey: string; label: string; ids: string[]; redIds?: Set<string>; tagsById?: Record<string, string[]> }) => {
    const [open, setOpen] = useState(false);
    const inBucket = new Set(ids);
    const isManual = (MANUAL_BUCKETS as readonly string[]).includes(sectionKey);
    const toggle = async (id: string) => {
      if (isManual) {
        const cur = getManual(day, sectionKey);
        const wasIn = cur.includes(id);
        const next = wasIn ? cur.filter((x) => x !== id) : [...cur, id];
        await setManual(day, sectionKey, next);
        if (wasIn) {
          await clearRemovedStatusIfNoRemovalLeft(id, { day, sectionKey, nextIds: next });
        }
      } else {
        const wasIn = inBucket.has(id);
        const next = wasIn ? ids.filter((x) => x !== id) : [...ids, id];
        await toggleOverride(day, sectionKey, id, wasIn);
        if (wasIn && REMOVED_KEYS.has(sectionKey)) {
          await clearRemovedStatusIfNoRemovalLeft(id, { day, sectionKey, nextIds: next });
        }
      }
    };
    return (
      <div>
        <div className="flex items-baseline gap-2">
          <p className="text-sm font-bold uppercase tracking-wide">{label}</p>
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            className="text-[11px] text-muted-foreground underline"
          >
            {open ? "close" : "edit"}
          </button>
        </div>
        {ids.length > 0 && (
          <ul className="mt-1 ml-4 list-disc text-sm">
            {ids.map((id) => {
              const tags = isManual ? [] : (tagsById?.[id] || []);
              return (
                <li key={id} className={redIds?.has(id) ? "text-red-600 font-semibold" : ""}>
                  {nameOf(id)}
                  {tags.map((t) => (
                    <span
                      key={t}
                      className="ml-2 inline-flex items-center rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide align-middle"
                    >
                      {t}
                    </span>
                  ))}
                </li>
              );
            })}
          </ul>
        )}
        {open && (
          <div className="mt-2 rounded border p-2 bg-muted/40 max-h-48 overflow-auto space-y-1">
            {trainees.length === 0 && (
              <p className="text-xs text-muted-foreground">No trainees.</p>
            )}
            {trainees.map((t) => {
              const checked = inBucket.has(t.id);
              return (
                <label key={t.id} className="flex items-center gap-2 text-xs">
                  <input type="checkbox" checked={checked} onChange={() => toggle(t.id)} />
                  {t.full_name}
                </label>
              );
            })}
          </div>
        )}
      </div>
    );
  };


  return (
    <div className="space-y-4">
      <div className="rounded-lg bg-muted p-3 text-sm">
        Daily attendance report from Day 1 to today. "Removed" categories are computed automatically from attendance and evaluation scores; QUIT, LEFT THE GC, REMOVED (Violation), and REQUESTS TO REBATCH are coach-filled per day. Every section has a small "edit" link — the coach can add or remove any trainee, and coach edits always win. Once a trainee is removed, they stop appearing on later days.
      </div>
      {perDay.length === 0 && (
        <div className="rounded-lg bg-card p-4 shadow-sm border text-sm text-muted-foreground">
          No day is available yet. Each day appears in the report as soon as its scheduled start time has passed in the trainee's timezone.
        </div>
      )}
      {perDay.map((d) => {
        const date = startDate ? dayDateString(startDate, d.day) : "";
        const snap = snapshots[d.day];
        if (snap) {
          // Frozen day — render straight from the snapshot payload. No edit
          // links, no Finalize button. Adding an Unfinalize button lets the
          // coach unlock the day and go back to the live computed view.
          const secs = (snap.payload?.sections || []) as Array<{
            key: string; label: string; onDay1: "only" | "hide" | null;
            entries: Array<{ id: string; name: string; red?: boolean; tags?: string[] }>;
          }>;

          const visible = secs.filter((s) => {
            if (s.key === "LACK_IMPROVEMENT") return false;
            if (s.onDay1 === "only" && d.day !== 1) return false;
            if (s.onDay1 === "hide" && d.day === 1) return false;
            return true;
          });
          const withItems = visible.filter((s) => s.entries.length > 0);
          const empty = visible.filter((s) => s.entries.length === 0);
          const ordered = [...withItems, ...empty];
          const anything = withItems.length > 0;
          return (
            <div key={d.day} className="rounded-lg bg-card p-4 shadow-sm border">
              <div className="flex items-start justify-between gap-3">
                <p className="font-bold text-lg">DAY {d.day}{date ? ` — ${date}` : ""}</p>
                <span
                  className="shrink-0 inline-flex items-center gap-1 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide"
                  title={`Finalized at ${new Date(snap.finalized_at).toLocaleString()}`}
                >
                  🔒 Finalized
                </span>
              </div>
              <div className="mt-3 space-y-3">
                {!anything && (
                  <p className="text-sm font-bold uppercase tracking-wide text-muted-foreground">NO ABSENT</p>
                )}
                {ordered.map((s) => (
                  <div key={s.key}>
                    <p className="text-sm font-bold uppercase tracking-wide">{s.label}</p>
                    {s.entries.length > 0 ? (
                      <ul className="mt-1 ml-4 list-disc space-y-0.5">
                        {s.entries.map((e) => (
                          <li key={e.id} className={`text-sm ${e.red ? "text-destructive" : ""}`}>
                            {e.name}
                            {(e.tags || []).map((t) => (
                              <span
                                key={t}
                                className="ml-2 inline-flex items-center rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide align-middle"
                              >
                                {t}
                              </span>
                            ))}
                          </li>
                        ))}

                      </ul>
                    ) : (
                      <p className="ml-4 text-xs text-muted-foreground italic">None.</p>
                    )}
                  </div>
                ))}
              </div>
              <div className="mt-4 flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    if (!confirm(`Unfinalize DAY ${d.day}? The report will start recomputing from live data again.`)) return;
                    void deleteSnapshot(d.day);
                  }}
                  className="rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-muted"
                >
                  Unfinalize
                </button>
              </div>
            </div>
          );
        }
        const anything = SECTIONS.reduce((n, s) => n + (d.final[s.key]?.length || 0), 0);
        return (
          <div key={d.day} className="rounded-lg bg-card p-4 shadow-sm border">
            <p className="font-bold text-lg">DAY {d.day}{date ? ` — ${date}` : ""}</p>
            <div className="mt-3 space-y-3">
              {anything === 0 && (
                <p className="text-sm font-bold uppercase tracking-wide text-muted-foreground">NO ABSENT</p>
              )}
              {(() => {
                const visible = SECTIONS.filter((s) => {
                  if (s.onDay1 === "only" && d.day !== 1) return false;
                  if (s.onDay1 === "hide" && d.day === 1) return false;
                  return true;
                });
                // Sections with entries float to the top; empty ones drop below.
                // Relative order within each group is preserved.
                const withItems = visible.filter((s) => (d.final[s.key]?.length || 0) > 0);
                const empty = visible.filter((s) => (d.final[s.key]?.length || 0) === 0);
                return [...withItems, ...empty];
              })().map((s) => (
                <BucketBlock
                  key={s.key}
                  day={d.day}
                  sectionKey={s.key}
                  label={s.label}
                  ids={d.final[s.key] || []}
                  redIds={(d as any).redBySection?.[s.key]}
                  tagsById={(d as any).tagsById}
                />

              ))}
            </div>
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setFinalizeDay(d.day);
                  const removedIdSet = new Set(trainees.filter((t: any) => t.removed_at).map((t: any) => t.id));
                  setFinalizeSelected(new Set(d.finalizeIds.filter((id) => !removedIdSet.has(id))));
                }}
                className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow hover:bg-primary/90"
              >
                Finalize
              </button>
            </div>
          </div>
        );
      })}
      {(() => {
        // Bottom summary: WORKING (active trainees grouped by preferred
        // shift) + REMOVED (soft-removed trainees).
        const working = trainees.filter((t: any) => !t.removed_at);
        const removed = trainees
          .filter((t: any) => !!t.removed_at)
          .sort((a: any, b: any) => (a.full_name || "").localeCompare(b.full_name || ""));
        const sortByName = (arr: any[]) =>
          [...arr].sort((a, b) => (a.full_name || "").localeCompare(b.full_name || ""));
        const anyAnswer = working.some((t: any) => !!shiftPicks[t.id]);
        const shiftOrder = shiftAssignment?.choices.map((c) => c.title) || [];
        const grouped = new Map<string, any[]>();
        for (const label of shiftOrder) grouped.set(label, []);
        const noAnswer: any[] = [];
        for (const t of working) {
          const label = shiftPicks[t.id];
          if (!label) { noAnswer.push(t); continue; }
          if (!grouped.has(label)) grouped.set(label, []);
          grouped.get(label)!.push(t);
        }
        const SEP = "⌁ɷ⌁ɷ⌁ɷ⌁ɷ⌁ɷ⌁ɷ⌁ɷ⌁ɷ⌁ɷ⌁ɷ⌁ɷ⌁ɷ⌁ɷ";
        return (
          <div className="rounded-lg bg-primary/10 border-2 border-primary/40 p-4 shadow-sm font-mono text-sm whitespace-pre-wrap">
            <p className="font-bold text-lg text-primary mb-3">FINAL REPORT</p>
            <p className="font-bold">WORKING</p>
            {"\n"}
            {anyAnswer ? (
              <div className="space-y-3 mt-2">
                {Array.from(grouped.entries())
                  .filter(([, list]) => list.length > 0)
                  .map(([label, list]) => (
                    <div key={label}>
                      <p className="font-bold">{label}</p>
                      {sortByName(list).map((t: any) => (
                        <p key={t.id} className="pl-4">{t.full_name}</p>
                      ))}
                    </div>
                  ))}
                {noAnswer.length > 0 && (
                  <div>
                    <p className="font-bold">(no shift chosen)</p>
                    {sortByName(noAnswer).map((t: any) => (
                      <p key={t.id} className="pl-4">{t.full_name}</p>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-2">
                {sortByName(working).map((t: any) => (
                  <p key={t.id} className="pl-4">{t.full_name}</p>
                ))}
                {working.length === 0 && <p className="pl-4 text-muted-foreground italic">No active trainees.</p>}
              </div>
            )}
            <p className="mt-4 text-center tracking-widest">{SEP}</p>
            <p className="mt-4 font-bold">REMOVED</p>
            <div className="mt-1">
              {removed.length === 0 && <p className="pl-4 text-muted-foreground italic">None.</p>}
              {removed.map((t: any) => (
                <div key={t.id} className="flex flex-wrap items-center gap-2 py-0.5">
                  <span>{t.full_name}</span>
                  <button
                    type="button"
                    onClick={() => {
                      if (!confirm(`Restore ${t.full_name} to the active trainee list?`)) return;
                      void restoreTraineeToBatch(t.id);
                    }}
                    className="rounded border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-700 hover:bg-emerald-500/20"
                  >
                    Restore to batch
                  </button>
                </div>
              ))}
            </div>
          </div>
        );
      })()}
      {finalizeDay !== null && (() => {
        const day = finalizeDay;
        const dayInfo = perDay.find((x) => x.day === day);
        const removedIdSet = new Set(trainees.filter((t: any) => t.removed_at).map((t: any) => t.id));
        const ids = (dayInfo?.finalizeIds || []).filter((id) => !removedIdSet.has(id));
        // Group finalize names under their section (reason for removal).
        const groups = SECTIONS
          .filter((s) => s.key !== "ABSENT")
          .filter((s) => {
            if (s.onDay1 === "only" && day !== 1) return false;
            if (s.onDay1 === "hide" && day === 1) return false;
            return true;
          })
          .map((s) => ({ label: s.label, ids: (dayInfo?.final[s.key] || []).filter((id) => !removedIdSet.has(id)) }))
          .filter((g) => g.ids.length > 0);
        const close = () => { setFinalizeDay(null); setFinalizeSelected(new Set()); };
        const toggle = (id: string) => {
          const next = new Set(finalizeSelected);
          if (next.has(id)) next.delete(id); else next.add(id);
          setFinalizeSelected(next);
        };
        const saveOnly = async () => {
          if (finalizeBusy) return;
          setFinalizeBusy(true);
          try {
            await saveSnapshot(day);
          } finally {
            setFinalizeBusy(false);
            close();
          }
        };
        const deleteSelected = async () => {
          if (finalizeBusy) return;
          const targets = Array.from(finalizeSelected);
          if (targets.length === 0) { await saveOnly(); return; }
          setFinalizeBusy(true);
          try {
            const ws = getWsId();
            // Soft-remove: keep the trainee record (and their attendance
            // history) intact, just flag them as removed so they drop out of
            // the active roster / evaluation lists. The Attendance Report
            // continues to show their historical rows.
            const stamp = new Date().toISOString();
            // Map each selected trainee to their group label (the reason
            // section they were listed under, e.g. "DID NOT JOIN DAY 1
            // MEETING", "LEFT GC", "REBATCHED"). Persist that as the
            // removal_reason so it can be surfaced in the Attendance tab.
            const reasonById = new Map<string, string>();
            for (const g of groups) {
              for (const id of g.ids) if (finalizeSelected.has(id)) reasonById.set(id, g.label);
            }
            const byReason = new Map<string, string[]>();
            for (const id of targets) {
              const reason = reasonById.get(id) || "REMOVED";
              const arr = byReason.get(reason) || [];
              arr.push(id);
              byReason.set(reason, arr);
            }
            await Promise.all(
              Array.from(byReason.entries()).map(([reason, ids]) =>
                supabase.from("trainees")
                  .update({ removed_at: stamp, removal_reason: reason } as any)
                  .eq("workspace_id", ws).in("id", ids),
              ),
            );
            setTrainees((prev) => prev.map((t) => {
              if (!finalizeSelected.has(t.id)) return t;
              return { ...t, removed_at: stamp, removal_reason: reasonById.get(t.id) || "REMOVED" };
            }));
            // Freeze the report AFTER the removals are applied so the
            // snapshot names/sections match the state the coach approved.
            await saveSnapshot(day);
          } finally {
            setFinalizeBusy(false);
            close();
          }
        };
        return (
          <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4" onClick={close}>
            <div className="w-full max-w-md rounded-lg bg-card p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
              <p className="font-semibold text-base">
                I detected a record of REMOVED trainees, do you want to delete them from the system?
              </p>
              {ids.length === 0 ? (
                <p className="mt-3 text-sm text-muted-foreground">No removed trainees for DAY {day}.</p>
              ) : (
                <div className="mt-3 max-h-64 overflow-auto rounded border p-2 space-y-3">
                  {groups.map((g) => (
                    <div key={g.label}>
                      <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                        {g.label}
                      </p>
                      <div className="mt-1 ml-1 space-y-1">
                        {g.ids.map((id) => (
                          <label key={id} className="flex items-center gap-2 text-sm">
                            <input
                              type="checkbox"
                              checked={finalizeSelected.has(id)}
                              onChange={() => toggle(id)}
                            />
                            {nameOf(id)}
                          </label>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <div className="mt-5 flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={saveOnly}
                  disabled={finalizeBusy}
                  className="rounded-md border px-4 py-2 text-sm font-medium hover:bg-muted"
                >
                  {finalizeBusy ? "Saving…" : "Save (freeze report)"}
                </button>
                <button
                  type="button"
                  onClick={deleteSelected}
                  disabled={finalizeBusy || finalizeSelected.size === 0}
                  className="rounded-md bg-destructive px-4 py-2 text-sm font-semibold text-destructive-foreground shadow hover:bg-destructive/90 disabled:opacity-50"
                >
                  {finalizeBusy ? "Removing…" : "Save and remove them"}
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

// ---------------- REPORTS TAB ----------------

function ReportsTab({ country, day: _selectedDay, setDay: _setDay, mode = "mistakes" }: { country: string; day: number; setDay: (d: number) => void; mode?: "mistakes" | "explanations" }) {
  const archive = useArchive();
  const [startDate, setStartDate] = useState<string>("");
  const [today, setToday] = useState<number | null>(null);
  const [allEvals, setAllEvals] = useState<any[]>([]);
  const [trainees, setTrainees] = useState<any[]>([]);
  const [explanations, setExplanations] = useState<Array<{ trainee_id: string; date: string; day_number: number | null; explanation: string }>>([]);

  useEffect(() => {
    (async () => {
      if (archive) {
        const sched = (archive.snapshot.training_schedule || []);
        const s = sched.length ? sched[sched.length - 1] : null;
        setStartDate(s?.start_date || "");
        setToday(computeTrainingDay(s?.start_date ?? null, country));
        setAllEvals(archive.snapshot.admin_evaluations || []);
        setTrainees(archive.snapshot.trainees || []);
        const att = archive.snapshot.attendance || [];
        setExplanations(att
          .filter((r: any) => r.repeated_mistakes_explanation)
          .map((r: any) => ({ trainee_id: r.trainee_id, date: r.date, day_number: r.day_number, explanation: r.repeated_mistakes_explanation })));
        return;
      }
      const ws = getWsId();
      const { data: s } = await supabase.from("training_schedule").select("*").eq("workspace_id", ws).order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (s) setStartDate(s.start_date);
      setToday(computeTrainingDay(s?.start_date ?? null, country));
      const { data: e } = await supabase.from("admin_evaluations").select("*").eq("workspace_id", ws);
      setAllEvals(e || []);
      const { data: tr } = await supabase.from("trainees").select("*").eq("workspace_id", ws).order("sort_order").order("created_at");
      setTrainees(tr || []);
      const { data: att } = await supabase
        .from("attendance")
        .select("trainee_id, date, day_number, repeated_mistakes_explanation")
        .eq("workspace_id", ws)
        .not("repeated_mistakes_explanation", "is", null);
      setExplanations((att || []).map((r: any) => ({ trainee_id: r.trainee_id, date: r.date, day_number: r.day_number, explanation: r.repeated_mistakes_explanation })));
    })();
  }, [country, archive?.snapshot]);

  const evalsByDay = useMemo(() => {
    const m: Record<number, any[]> = {};
    allEvals.forEach((e) => { (m[e.day_number] ||= []).push(e); });
    return m;
  }, [allEvals]);

  const computeRepeatBadge = (sourceId: string, day: number, correction: string): string => {
    let consec = 0;
    for (let d = day; d >= 1; d--) {
      const evs = evalsByDay[d] || [];
      const has = evs.some((e) => {
        const t = trainees.find((x) => x.id === e.trainee_id);
        return t?.source_id === sourceId && (e.corrections || []).includes(correction);
      });
      if (has) consec++;
      else break;
    }
    if (consec >= 3) return "❌";
    if (consec === 2) return "⚠️";
    return "";
  };

  // For a given trainee up to `day`, return every correction they've been
  // flagged on for 3+ consecutive days (ending on/before `day`), with the
  // consecutive count. This is what earns the ❌ badge.
  const repeatedMistakesFor = (traineeId: string, day: number): Array<{ correction: string; count: number }> => {
    const t = trainees.find((x) => x.id === traineeId);
    if (!t) return [];
    // Collect all corrections the trainee ever got, then compute the longest
    // consecutive streak ending at `day` for each.
    const seen = new Set<string>();
    allEvals.forEach((e) => {
      if (e.trainee_id !== traineeId) return;
      (e.corrections || []).forEach((c: string) => seen.add(c));
    });
    const out: Array<{ correction: string; count: number }> = [];
    seen.forEach((c) => {
      let consec = 0;
      for (let d = day; d >= 1; d--) {
        const evs = evalsByDay[d] || [];
        const has = evs.some((e) => e.trainee_id === traineeId && (e.corrections || []).includes(c));
        if (has) consec++;
        else break;
      }
      if (consec >= 3) out.push({ correction: c, count: consec });
    });
    return out.sort((a, b) => b.count - a.count);
  };

  const RepeatedList = ({ items }: { items: Array<{ correction: string; count: number }> }) => {
    if (items.length === 0) return null;
    return (
      <div className="mt-1 mb-1 rounded bg-red-50 border border-red-200 p-2">
        <p className="text-[11px] font-bold uppercase tracking-wide text-red-700">❌ Repeated mistakes (3+ days)</p>
        <ul className="mt-1 space-y-0.5">
          {items.map((it, i) => (
            <li key={i} className="text-xs text-red-900">
              • {it.correction} <span className="font-mono font-bold">×{it.count} days</span>
            </li>
          ))}
        </ul>
      </div>
    );
  };

  const renderDayCard = (day: number, isToday: boolean) => {
    const evs = evalsByDay[day] || [];
    const agg: Record<string, string[]> = {};
    evs.forEach((e) => {
      const t = trainees.find((x) => x.id === e.trainee_id);
      if (!t) return;
      (e.corrections || []).forEach((c: string) => {
        agg[c] = agg[c] || [];
        agg[c].push(t.source_id + computeRepeatBadge(t.source_id, day, c));
      });
    });
    const canonical = correctionsForDay(day);
    const orderedKeys = [
      ...canonical.filter((c) => agg[c]),
      ...Object.keys(agg).filter((c) => !canonical.includes(c)),
    ];
    const date = startDate ? dayDateString(startDate, day) : "";
    const dayExplanations = explanations.filter((r) => (r.day_number ?? 0) === day);
    return (
      <div key={day} className={`rounded-lg bg-card p-4 shadow-sm ${isToday ? "border-2 border-foreground" : "border"}`}>
        <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
          <p className="font-bold">{date} REPORT — DAY {day}{isToday ? " (TODAY)" : ""}</p>
        </div>
        {orderedKeys.length === 0 ? (
          <p className="text-sm text-muted-foreground">No mistakes recorded.</p>
        ) : (
          <div className="space-y-3">
            {orderedKeys.map((c) => (
              <div key={c}>
                <p className="text-sm font-bold">{c}</p>
                <p className="text-sm font-mono text-muted-foreground">{agg[c].join(" | ")}</p>
              </div>
            ))}
          </div>
        )}
        {dayExplanations.length > 0 && (
          <div className="mt-4 border-t pt-3 space-y-2">
            <p className="text-xs font-bold uppercase tracking-wide text-red-700">Repeated-Mistakes Explanations — Day {day}</p>
            {dayExplanations.map((r, i) => {
              const t = trainees.find((x) => x.id === r.trainee_id);
              const label = t ? `${t.source_id} — ${t.full_name}` : r.trainee_id;
              const repeats = repeatedMistakesFor(r.trainee_id, day);
              return (
                <div key={i} className="rounded border bg-background p-2">
                  <p className="text-xs font-mono font-bold">{label} <span className="text-muted-foreground font-normal">({r.date})</span></p>
                  <RepeatedList items={repeats} />
                  <p className="text-sm whitespace-pre-wrap mt-1">{r.explanation}</p>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const renderExplanationsCard = () => {
    // Group explanations by day_number, then by trainee.
    const byDay: Record<number, Array<{ trainee_id: string; date: string; explanation: string }>> = {};
    explanations.forEach((r) => {
      const d = r.day_number ?? 0;
      (byDay[d] ||= []).push({ trainee_id: r.trainee_id, date: r.date, explanation: r.explanation });
    });
    const days = Object.keys(byDay).map(Number).filter((d) => d >= 3).sort((a, b) => a - b);
    if (days.length === 0) {
      return (
        <div className="rounded-lg border bg-card p-4 shadow-sm">
          <p className="font-bold mb-2">REPEATED-MISTAKES EXPLANATIONS</p>
          <p className="text-sm text-muted-foreground">No trainee explanations recorded yet. This appears when a trainee with 3+ repeated mistakes (❌) types an explanation before joining the meeting.</p>
        </div>
      );
    }
    return (
      <div className="rounded-lg border bg-card p-4 shadow-sm space-y-4">
        <div>
          <p className="font-bold">REPEATED-MISTAKES EXPLANATIONS</p>
          <p className="text-xs text-muted-foreground">Written by trainees flagged with ❌ (same mistake 3+ days) before joining the meeting. Starts on Day 3.</p>
        </div>
        {days.map((d) => (
          <div key={d} className="space-y-2">
            <p className="text-sm font-bold">DAY {d}</p>
            <div className="space-y-2">
              {byDay[d].map((r, i) => {
                const t = trainees.find((x) => x.id === r.trainee_id);
                const label = t ? `${t.source_id} — ${t.full_name}` : r.trainee_id;
                const repeats = repeatedMistakesFor(r.trainee_id, d);
                return (
                  <div key={i} className="rounded border bg-background p-2">
                    <p className="text-xs font-mono font-bold">{label} <span className="text-muted-foreground font-normal">({r.date})</span></p>
                    <RepeatedList items={repeats} />
                    <p className="text-sm whitespace-pre-wrap mt-1">{r.explanation}</p>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    );
  };

  const days = [1, 2, 3, 4, 5, 6];
  const todayDay = today || 1;

  if (mode === "explanations") {
    return (
      <div className="space-y-3">
        <div className="rounded-lg bg-muted p-3 text-sm">
          Explanations written by trainees flagged with ❌ (same mistake 3+ days) before joining the meeting. Starts on Day 3.
        </div>
        {renderExplanationsCard()}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="rounded-lg bg-muted p-3 text-sm">
        Per-day mistake reports across the training, ordered Day 1 → Day 6. Repeat offenders are flagged: ⚠️ = same mistake twice, ❌ = three or more times. Today is Day {todayDay}.
      </div>
      {days.map((d) => renderDayCard(d, d === todayDay))}
    </div>
  );
}


// ---------------- SCHEDULE TAB ----------------

function ScheduleTab({ stackInside = false }: { stackInside?: boolean } = {}) {
  const [schedule, setSchedule] = useSetting<ScheduleConfig>("schedule_config", DEFAULT_SCHEDULE);
  const [editing, setEditing] = useState<{ side: "coach" | "trainee"; day: number } | null>(null);
  const [draft, setDraft] = useState("16:00");
  const [savedMsg, setSavedMsg] = useState("");

  // One-time backfill: if a start_date is configured but the legacy
  // training_schedule table has no row for this workspace, insert it so
  // trainee dashboards (which still read that table) unblock immediately.
  useEffect(() => {
    const sd = schedule.start_date;
    if (!sd) return;
    (async () => {
      const ws = getWsId();
      const { data } = await supabase.from("training_schedule")
        .select("id, start_date").eq("workspace_id", ws)
        .order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (!data) {
        await supabase.from("training_schedule").insert({ workspace_id: ws, start_date: sd });
      } else if ((data as any).start_date !== sd) {
        await supabase.from("training_schedule").update({ start_date: sd }).eq("id", (data as any).id);
      }
    })();
  }, [schedule.start_date]);

  const coachDays = schedule.coach_days || 6;
  const traineeDays = schedule.trainee_days || 6;

  const save = async (next: ScheduleConfig) => {
    await setSchedule(next);
    // keep admin_country in sync with the coach-set trainee country
    if (next.trainee_country) await setSetting("admin_country", next.trainee_country);
    // Legacy trainee dashboard reads start_date from the training_schedule
    // table. Mirror the start_date here so trainees can log in and see days.
    if (next.start_date) {
      try {
        const ws = getWsId();
        const { data: existing } = await supabase.from("training_schedule")
          .select("id, start_date").eq("workspace_id", ws)
          .order("created_at", { ascending: false }).limit(1).maybeSingle();
        if (!existing) {
          await supabase.from("training_schedule").insert({ workspace_id: ws, start_date: next.start_date });
        } else if ((existing as any).start_date !== next.start_date) {
          await supabase.from("training_schedule").update({ start_date: next.start_date }).eq("id", (existing as any).id);
        }
      } catch {}
    }
  };

  const openEdit = (side: "coach" | "trainee", day: number) => {
    const cur = side === "coach" ? schedule.coach_times?.[day] : schedule.trainee_times?.[day];
    setDraft(cur || "09:00");
    setEditing({ side, day });
  };

  const commitEdit = async () => {
    if (!editing) return;
    const key = editing.side === "coach" ? "coach_times" : "trainee_times";
    const next: ScheduleConfig = {
      ...schedule,
      [key]: { ...schedule[key], [editing.day]: draft },
    };
    setEditing(null);
    await save(next);
  };

  const setCountry = async (side: "coach" | "trainee", code: string) => {
    await save({ ...schedule, [side === "coach" ? "coach_country" : "trainee_country"]: code });
  };

  const setDate = async (key: "start_date" | "end_date", v: string) => {
    const next: ScheduleConfig = { ...schedule, [key]: v || null };
    const s = next.start_date;
    const e = next.end_date;
    if (s && e) {
      const sd = new Date(s + "T00:00:00");
      const ed = new Date(e + "T00:00:00");
      if (!isNaN(sd.getTime()) && !isNaN(ed.getTime()) && ed >= sd) {
        const days = Math.min(30, Math.max(1,
          Math.floor((ed.getTime() - sd.getTime()) / 86400000) + 1));
        const coachTimes = { ...(next.coach_times || {}) };
        const traineeTimes = { ...(next.trainee_times || {}) };
        for (let d = 1; d <= days; d++) {
          if (!coachTimes[d]) coachTimes[d] = "16:00";
          if (!traineeTimes[d]) traineeTimes[d] = "09:00";
        }
        for (const k of Object.keys(coachTimes)) if (Number(k) > days) delete coachTimes[Number(k)];
        for (const k of Object.keys(traineeTimes)) if (Number(k) > days) delete traineeTimes[Number(k)];
        next.coach_days = days;
        next.trainee_days = days;
        next.coach_times = coachTimes;
        next.trainee_times = traineeTimes;
      }
    }
    await save(next);
  };

  const column = (side: "coach" | "trainee") => {
    const title = side === "coach" ? "COACH" : "TRAINEES";
    const country = side === "coach" ? schedule.coach_country : schedule.trainee_country;
    const times = side === "coach" ? schedule.coach_times : schedule.trainee_times;
    const dayCount = side === "coach" ? coachDays : traineeDays;
    const resetTraineeCountries = async () => {
      if (!confirm("Clear the country for ALL trainees and reset the dropdown? Trainees will follow whatever country you pick next in Setup.")) return;
      // Clear per-trainee overrides
      await supabase
        .from("trainees")
        .update({ country: null })
        .eq("workspace_id", getWsId())
        .neq("id", "00000000-0000-0000-0000-000000000000");
      // Clear the dropdown selection in schedule config
      await save({ ...schedule, trainee_country: "" });
    };
    const setDayCount = async (n: number) => {
      const clamped = Math.max(1, Math.min(30, n));
      const key = side === "coach" ? "coach_days" : "trainee_days";
      const timesKey = side === "coach" ? "coach_times" : "trainee_times";
      const nextTimes = { ...(schedule[timesKey] || {}) };
      for (let d = 1; d <= clamped; d++) {
        if (!nextTimes[d]) nextTimes[d] = side === "coach" ? "16:00" : "09:00";
      }
      const next: ScheduleConfig = { ...schedule, [key]: clamped, [timesKey]: nextTimes };
      // When trainee day count changes, auto-update end_date based on start_date.
      if (side === "trainee" && schedule.start_date) {
        const start = new Date(schedule.start_date + "T00:00:00");
        if (!isNaN(start.getTime())) {
          start.setDate(start.getDate() + (clamped - 1));
          const y = start.getFullYear();
          const m = String(start.getMonth() + 1).padStart(2, "0");
          const d = String(start.getDate()).padStart(2, "0");
          next.end_date = `${y}-${m}-${d}`;
        }
      }
      await save(next);
    };
    return (
      <div className="glass-card p-5 shadow-sm flex flex-col gap-3 h-full">
        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 min-h-[48px]">
          <h2 className="text-3xl font-extrabold tracking-tight">{title}</h2>
          <CountryPicker value={country} onChange={(code) => setCountry(side, code)} />
        </div>
        {side === "trainee" && (
          <div className="flex justify-end">
            <button onClick={resetTraineeCountries}
              title="Clear the country dropdown above and remove per-trainee country overrides"
              className="inline-flex items-center gap-1.5 rounded-lg glass-chip px-2.5 py-1 text-[11px] hover:bg-white/80">
              Reset country
            </button>
          </div>
        )}
        <div className="flex items-center justify-end gap-1 h-7">
          <button onClick={() => setDayCount(dayCount - 1)} disabled={dayCount <= 1}
            aria-label="Remove day"
            className="rounded border bg-background px-2 py-0.5 text-xs disabled:opacity-40">− day</button>
          <span className="text-xs font-mono px-2">{dayCount} days</span>
          <button onClick={() => setDayCount(dayCount + 1)}
            aria-label="Add day"
            className="rounded border bg-background px-2 py-0.5 text-xs">+ day</button>
        </div>
        <div className="space-y-1.5">
          {Array.from({ length: dayCount }, (_, i) => i + 1).map((d) => (
            <div key={d} className="flex items-center justify-between rounded border bg-background px-3 h-11">
              <span className="font-mono text-sm font-semibold w-14 shrink-0">DAY {d}</span>
              <span className="font-mono text-sm flex-1 text-center">{formatTime12(times?.[d] || "09:00")}</span>
              <button
                onClick={() => openEdit(side, d)}
                className="rounded border px-2 py-1 text-xs inline-flex items-center gap-1 hover:bg-muted shrink-0"
              >
                <Edit2 className="h-3 w-3" /> set
              </button>
            </div>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <div className="glass-card p-4 shadow-sm space-y-3">
        <h2 className="text-3xl font-extrabold tracking-tight">Training schedule</h2>
        <p className="text-xs text-muted-foreground -mt-1">
          Set the first and last day of the batch. Day 1–6 timings below sync automatically to this range.
        </p>
        <div className="grid gap-3 md:grid-cols-2">
          <label className="block">
            <span className="text-sm font-bold tracking-wide text-foreground">START DATE (First day)</span>
            <div className="mt-2">
              <ThemedDatePicker value={schedule.start_date || ""} onChange={(v) => setDate("start_date", v)} size="lg" />
            </div>
          </label>
          <label className="block">
            <span className="text-sm font-bold tracking-wide text-foreground">END DATE (Last day)</span>
            <div className="mt-2">
              <ThemedDatePicker value={schedule.end_date || ""} onChange={(v) => setDate("end_date", v)} size="lg" />
            </div>
          </label>
        </div>
      </div>

      <div className={stackInside ? "space-y-4" : "grid gap-4 md:grid-cols-2"}>
        {column("coach")}
        {column("trainee")}
      </div>

      <div className="flex items-center gap-3 pt-2">
        <button
          onClick={async () => {
            await save(schedule);
            setSavedMsg("Saved to cloud — synced across all admin devices.");
            setTimeout(() => setSavedMsg(""), 4000);
          }}
          className="rounded bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground inline-flex items-center gap-2"
        >
          <Save className="h-4 w-4" /> Save schedule
        </button>
        {savedMsg && <span className="text-sm text-green-700">{savedMsg}</span>}
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setEditing(null)}>
          <div className="w-full max-w-sm rounded-lg bg-card p-5 space-y-3" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold">
              {editing.side === "coach" ? "COACH" : "TRAINEES"} — Day {editing.day} start time
            </h3>
            <input
              type="time"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              className="w-full rounded border bg-background px-3 py-2 text-lg"
            />
            <div className="flex gap-2">
              <button onClick={() => setEditing(null)} className="flex-1 rounded border px-3 py-2 text-sm">Cancel</button>
              <button onClick={commitEdit} className="flex-1 rounded-lg btn-glossy px-3 py-2 text-sm font-semibold">Save</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------- MANAGE TAB ----------------
function ManageTab({ view = "tasks" }: { view?: "tasks" | "assignments" } = {}) {
  const showTasks = view === "tasks";
  const showAssignments = view === "assignments";
  const [day, setDay] = useState(1);
  const days = [1, 2, 3, 4, 5, 6];

  // ---- Broadcast announcement (shown in trainee panel) ----
  const [broadcast, setBroadcast] = useSetting<string>("broadcast_message", "");
  const [draftBroadcast, setDraftBroadcast] = useState("");
  const [broadcastMsg, setBroadcastMsg] = useState("");
  const flashBroadcast = (m: string) => { setBroadcastMsg(m); setTimeout(() => setBroadcastMsg(""), 3000); };
  useEffect(() => { setDraftBroadcast(broadcast || ""); }, [broadcast]);
  const sendBroadcast = async () => {
    await setBroadcast(draftBroadcast.trim());
    flashBroadcast(draftBroadcast.trim() ? "Announcement sent to trainees." : "Announcement cleared.");
  };
  const clearBroadcast = async () => {
    setDraftBroadcast("");
    await setBroadcast("");
    flashBroadcast("Announcement cleared.");
  };

  // ---- Tasks override ----
  const [tasksMap, setTasksMap] = useSetting<Record<number, TaskOverride[]>>(MANAGE_TASKS_KEY, {});
  const currentTaskList: TaskOverride[] = useMemo(() => {
    const ov = tasksMap?.[day];
    if (ov && ov.length) return ov;
    return getDefaultTasksForDay(day).map((t) => ({
      title: t.title, link: t.link, kind: t.kind, upload: t.upload,
      instruction: instructionsForTitle(t.title) || "",
    }));
  }, [day, tasksMap]);

  // Local draft mirror so per-keystroke edits don't await a Supabase write
  // (which was causing visible typing lag / dropped letters).
  const [draftTasks, setDraftTasks] = useState<TaskOverride[] | null>(null);
  const editingTasks = draftTasks ?? currentTaskList;
  const taskSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => { setDraftTasks(null); }, [day]);
  useEffect(() => () => { if (taskSaveTimer.current) clearTimeout(taskSaveTimer.current); }, []);

  const saveTaskList = async (list: TaskOverride[]) => {
    await setTasksMap({ ...(tasksMap || {}), [day]: list });
  };
  const scheduleSaveTasks = (list: TaskOverride[]) => {
    if (taskSaveTimer.current) clearTimeout(taskSaveTimer.current);
    taskSaveTimer.current = setTimeout(() => { saveTaskList(list); }, 500);
  };
  const resetTaskList = async () => {
    if (taskSaveTimer.current) clearTimeout(taskSaveTimer.current);
    setDraftTasks(null);
    const next = { ...(tasksMap || {}) }; delete next[day]; await setTasksMap(next);
  };

  const updateTask = (i: number, patch: Partial<TaskOverride>) => {
    const next = editingTasks.map((t, idx) => idx === i ? { ...t, ...patch } : t);
    setDraftTasks(next);
    scheduleSaveTasks(next);
  };
  const addTask = () => {
    const next = [...editingTasks, { title: "New task", link: "", instruction: "", kind: "done" as const }];
    setDraftTasks(next);
    saveTaskList(next);
  };
  const removeTask = (i: number) => {
    const next = editingTasks.filter((_, idx) => idx !== i);
    setDraftTasks(next);
    saveTaskList(next);
  };
  const moveTask = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= editingTasks.length) return;
    const next = editingTasks.slice();
    [next[i], next[j]] = [next[j], next[i]];
    setDraftTasks(next);
    saveTaskList(next);
  };


  // ---- Corrections override ----
  const [corrMap, setCorrMap] = useSetting<Record<number, string[]>>(MANAGE_CORRECTIONS_KEY, {});
  const currentCorr: string[] = useMemo(() => {
    const ov = corrMap?.[day];
    if (ov && ov.length) return ov;
    return defaultCorrectionsForDay(day);
  }, [day, corrMap]);
  // Same debounced-draft pattern as tasks — keystroke edits stay local.
  const [draftCorr, setDraftCorr] = useState<string[] | null>(null);
  const editingCorr = draftCorr ?? currentCorr;
  const corrSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => { setDraftCorr(null); }, [day]);
  useEffect(() => () => { if (corrSaveTimer.current) clearTimeout(corrSaveTimer.current); }, []);

  const saveCorr = async (list: string[]) => { await setCorrMap({ ...(corrMap || {}), [day]: list }); };
  const scheduleSaveCorr = (list: string[]) => {
    if (corrSaveTimer.current) clearTimeout(corrSaveTimer.current);
    corrSaveTimer.current = setTimeout(() => { saveCorr(list); }, 500);
  };
  const resetCorr = async () => {
    if (corrSaveTimer.current) clearTimeout(corrSaveTimer.current);
    setDraftCorr(null);
    const next = { ...(corrMap || {}) }; delete next[day]; await setCorrMap(next);
  };
  const updateCorr = (i: number, v: string) => {
    const next = editingCorr.map((c, idx) => idx === i ? v : c);
    setDraftCorr(next);
    scheduleSaveCorr(next);
  };
  const addCorr = () => {
    const next = [...editingCorr, "New correction"];
    setDraftCorr(next);
    saveCorr(next);
  };
  const removeCorr = (i: number) => {
    const next = editingCorr.filter((_, idx) => idx !== i);
    setDraftCorr(next);
    saveCorr(next);
  };
  const moveCorr = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= editingCorr.length) return;
    const next = editingCorr.slice();
    [next[i], next[j]] = [next[j], next[i]];
    setDraftCorr(next);
    saveCorr(next);
  };

  // ---- Reorder modes (drag-and-drop) ----
  const [taskReorder, setTaskReorder] = useState(false);
  const [corrReorder, setCorrReorder] = useState(false);
  const dndSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 120, tolerance: 6 } }),
  );
  const onTaskDragEnd = (e: DragEndEvent) => {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const oldIdx = Number(String(active.id).split(":")[1]);
    const newIdx = Number(String(over.id).split(":")[1]);
    if (Number.isNaN(oldIdx) || Number.isNaN(newIdx)) return;
    const next = arrayMove(editingTasks, oldIdx, newIdx);
    setDraftTasks(next);
    saveTaskList(next);
  };
  const onCorrDragEnd = (e: DragEndEvent) => {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const oldIdx = Number(String(active.id).split(":")[1]);
    const newIdx = Number(String(over.id).split(":")[1]);
    if (Number.isNaN(oldIdx) || Number.isNaN(newIdx)) return;
    const next = arrayMove(editingCorr, oldIdx, newIdx);
    setDraftCorr(next);
    saveCorr(next);
  };

  // ---- Announcements ----
  const [announcements, setAnnouncements] = useSetting<Announcement[]>(MANAGE_ANNOUNCEMENTS_KEY, []);
  const updateAnn = (id: string, patch: Partial<Announcement>) =>
    setAnnouncements((announcements || []).map((a) => a.id === id ? { ...a, ...patch } : a));
  const addAnn = () =>
    setAnnouncements([...(announcements || []), { id: crypto.randomUUID(), day: 1, title: "New Assignment", instruction: "" }]);
  const removeAnn = (id: string) =>
    setAnnouncements((announcements || []).filter((a) => a.id !== id));
  const [editingAnnId, setEditingAnnId] = useState<string | null>(null);
  const editingAnn = (announcements || []).find((a) => a.id === editingAnnId) || null;

  return (
    <div className="space-y-8">
      {/* BROADCAST ANNOUNCEMENT */}
      <div className="glass-card p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-bold inline-flex items-center gap-2">
            <Megaphone className="h-4 w-4 text-blue-600" /> Broadcast announcement
          </h2>
          {broadcast && (
            <span className="text-xs text-emerald-700 inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" /> Live on trainee panel
            </span>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          Message shown to every trainee below the coach announcement bar. Leave blank and send to clear.
        </p>
        <textarea
          value={draftBroadcast}
          onChange={(e) => setDraftBroadcast(e.target.value)}
          placeholder="Type your announcement here…"
          rows={3}
          className="w-full rounded border bg-background px-3 py-2 text-sm"
        />
        <div className="flex items-center gap-2">
          <button
            onClick={sendBroadcast}
            className="rounded-md btn-glossy px-4 py-2 text-sm font-semibold inline-flex items-center gap-2"
          >
            <Megaphone className="h-4 w-4" /> Announce
          </button>
          {broadcast && (
            <button
              onClick={() => {
                if (window.confirm("Delete the current announcement? Trainees will no longer see it.")) {
                  clearBroadcast();
                }
              }}
              className="rounded-md px-3 py-2 text-xs font-semibold bg-red-600 text-white hover:bg-red-700"
            >
              Delete current announcement
            </button>
          )}
          {broadcastMsg && <span className="text-xs text-emerald-700">{broadcastMsg}</span>}
        </div>
        {broadcast && (
          <div className="rounded-md border border-blue-200 bg-blue-50/60 p-3 text-xs space-y-1">
            <div className="font-semibold text-blue-900 inline-flex items-center gap-1">
              <Megaphone className="h-3 w-3" /> Current announcement
            </div>
            <div className="whitespace-pre-wrap text-slate-800">{broadcast}</div>
            <div className="text-[10px] text-muted-foreground">{broadcast.length} characters</div>
          </div>
        )}
      </div>

      {/* DAY SELECTOR */}
      {showTasks && (
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-sm font-semibold">Day:</span>
        {days.map((d) => (
          <button key={d} onClick={() => setDay(d)}
            className={`rounded border px-3 py-1.5 text-sm ${day === d ? "bg-primary text-primary-foreground border-primary" : "bg-background"}`}>
            Day {d}
          </button>
        ))}
      </div>
      )}

      {showTasks && (<>
      {/* TASKS */}
      <details className="glass-card group" open>
        <summary className="flex items-center justify-between p-4 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
          <h2 className="text-lg font-bold inline-flex items-center gap-2">
            <ChevronRight className="h-4 w-4 transition-transform group-open:rotate-90 text-muted-foreground" />
            Day {day} — Checklist
              <span className="text-xs font-normal text-muted-foreground">({editingTasks.length} items)</span>
          </h2>
          <div className="flex gap-2" onClick={(e) => e.preventDefault()}>
            <button
              onClick={() => setTaskReorder((v) => !v)}
              className={`rounded px-3 py-1.5 text-xs font-semibold ${taskReorder ? "btn-glossy" : "border bg-background hover:bg-muted"}`}
              title="Drag rows to reorder"
            >
              {taskReorder ? "Done reordering" : "↕ Reorder"}
            </button>
            <button onClick={resetTaskList} className="rounded border px-3 py-1.5 text-xs">Reset to default</button>
            <button onClick={addTask} className="rounded-md btn-glossy px-3 py-1.5 text-xs font-semibold inline-flex items-center gap-1">
              <Plus className="h-3.5 w-3.5" /> Add task
            </button>
          </div>
        </summary>
        <div className="space-y-3 px-4 pb-4">
          <DndContext sensors={dndSensors} collisionDetection={closestCenter} onDragEnd={onTaskDragEnd} modifiers={[restrictToVerticalAxis, restrictToParentElement]}>
            <SortableContext items={editingTasks.map((_, i) => `task:${i}`)} strategy={verticalListSortingStrategy}>
              {editingTasks.map((t, i) => (
                <SortableManageRow key={i} id={`task:${i}`} enabled={taskReorder}>
                  <div className="rounded border bg-background p-3 space-y-2">
                    <div className="flex items-start gap-2">
                      {taskReorder ? (
                        <span data-drag-handle className="mt-1 inline-flex cursor-grab active:cursor-grabbing touch-none p-1 rounded hover:bg-muted text-muted-foreground">
                          <GripVertical className="h-4 w-4" />
                        </span>
                      ) : (
                        <div className="flex flex-col items-center gap-0.5 mt-1">
                          <button onClick={() => moveTask(i, -1)} disabled={i === 0}
                            className="p-0.5 rounded hover:bg-muted disabled:opacity-30" title="Move up">
                            <ChevronUp className="h-4 w-4" />
                          </button>
                          <span className="text-xs font-mono text-muted-foreground">#{i + 1}</span>
                          <button onClick={() => moveTask(i, 1)} disabled={i === editingTasks.length - 1}
                            className="p-0.5 rounded hover:bg-muted disabled:opacity-30" title="Move down">
                            <ChevronDown className="h-4 w-4" />
                          </button>
                        </div>
                      )}
                      <div className="flex-1 space-y-2">
                        <input value={t.title} onChange={(e) => updateTask(i, { title: e.target.value })}
                          placeholder="Task title" disabled={taskReorder}
                          className="w-full rounded border bg-background px-2 py-1.5 text-sm font-semibold disabled:opacity-70" />
                        <input value={t.link || ""} onChange={(e) => updateTask(i, { link: e.target.value })}
                          placeholder="Reference link (https://...)" disabled={taskReorder}
                          className="w-full rounded border bg-background px-2 py-1.5 text-xs font-mono text-muted-foreground disabled:opacity-70" />
                        <textarea value={t.instruction || ""} onChange={(e) => updateTask(i, { instruction: e.target.value })}
                          placeholder="Trainee-facing instruction (shown under the task)"
                          rows={3} disabled={taskReorder}
                          className="w-full rounded border bg-background px-2 py-1.5 text-sm disabled:opacity-70" />
                        <label className="inline-flex items-center gap-2 text-xs text-muted-foreground">
                          <input type="checkbox" checked={!!t.upload} disabled={taskReorder} onChange={(e) => updateTask(i, { upload: e.target.checked })} />
                          Requires screenshot upload
                        </label>
                      </div>
                      {!taskReorder && (
                        <button onClick={() => removeTask(i)} className="text-destructive p-1" title="Remove">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                </SortableManageRow>
              ))}
            </SortableContext>
          </DndContext>
        </div>
      </details>

      {/* CORRECTIONS */}
      <details className="glass-card group" open>
        <summary className="flex items-center justify-between p-4 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
          <h2 className="text-lg font-bold inline-flex items-center gap-2">
            <ChevronRight className="h-4 w-4 transition-transform group-open:rotate-90 text-muted-foreground" />
            Day {day} — Corrections
              <span className="text-xs font-normal text-muted-foreground">({editingCorr.length} items)</span>
          </h2>
          <div className="flex gap-2" onClick={(e) => e.preventDefault()}>
            <button
              onClick={() => setCorrReorder((v) => !v)}
              className={`rounded px-3 py-1.5 text-xs font-semibold ${corrReorder ? "btn-glossy" : "border bg-background hover:bg-muted"}`}
              title="Drag rows to reorder"
            >
              {corrReorder ? "Done reordering" : "↕ Reorder"}
            </button>
            <button onClick={resetCorr} className="rounded border px-3 py-1.5 text-xs">Reset to default</button>
            <button onClick={addCorr} className="rounded-md btn-glossy px-3 py-1.5 text-xs font-semibold inline-flex items-center gap-1">
              <Plus className="h-3.5 w-3.5" /> Add correction
            </button>
          </div>
        </summary>
        <div className="space-y-2 px-4 pb-4">
          <DndContext sensors={dndSensors} collisionDetection={closestCenter} onDragEnd={onCorrDragEnd} modifiers={[restrictToVerticalAxis, restrictToParentElement]}>
            <SortableContext items={editingCorr.map((_, i) => `corr:${i}`)} strategy={verticalListSortingStrategy}>
              {editingCorr.map((c, i) => (
                <SortableManageRow key={i} id={`corr:${i}`} enabled={corrReorder}>
                  <div className="flex items-start gap-2">
                    {corrReorder ? (
                      <span data-drag-handle className="mt-1 inline-flex cursor-grab active:cursor-grabbing touch-none p-1 rounded hover:bg-muted text-muted-foreground">
                        <GripVertical className="h-4 w-4" />
                      </span>
                    ) : (
                      <div className="flex flex-col items-center gap-0.5 mt-1">
                        <button onClick={() => moveCorr(i, -1)} disabled={i === 0}
                          className="p-0.5 rounded hover:bg-muted disabled:opacity-30" title="Move up">
                          <ChevronUp className="h-4 w-4" />
                        </button>
                        <span className="text-xs font-mono text-muted-foreground">#{i + 1}</span>
                        <button onClick={() => moveCorr(i, 1)} disabled={i === editingCorr.length - 1}
                          className="p-0.5 rounded hover:bg-muted disabled:opacity-30" title="Move down">
                          <ChevronDown className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                    <textarea value={c} onChange={(e) => updateCorr(i, e.target.value)}
                      rows={2} disabled={corrReorder}
                      className="flex-1 rounded border bg-background px-2 py-1.5 text-sm disabled:opacity-70" />
                    {!corrReorder && (
                      <button onClick={() => removeCorr(i)} className="text-destructive p-1 mt-1" title="Remove">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </SortableManageRow>
              ))}
            </SortableContext>
          </DndContext>
        </div>
      </details>
      </>)}

      {/* ASSIGNMENTS MANAGER (generic; TU Persona is one preset entry) */}
      {showAssignments && <AssignmentsManager />}
    </div>
  );
}

// ============== ASSIGNMENTS MANAGER (generic) ==============
function AssignmentsManager() {
  const [list, setList, loaded] = useSetting<AssignmentDef[]>(
    MANAGE_ASSIGNMENTS_KEY,
    DEFAULT_ASSIGNMENTS,
  );
  const [openId, setOpenId] = React.useState<string | null>(null);
  const [answersFor, setAnswersFor] = React.useState<AssignmentDef | null>(null);

  const items = Array.isArray(list) && list.length ? list : DEFAULT_ASSIGNMENTS;
  const commit = React.useCallback(
    (next: AssignmentDef[], label = "Edit assignments") =>
      withUndo(label, () => setList(next)),
    [setList],
  );

  // Auto-inject any missing default presets (e.g. the Shift assignment
  // added after this workspace was first saved) so trainees always see them.
  React.useEffect(() => {
    if (!loaded) return;
    const { list: withChoiceIds, changed } = ensureAssignmentChoiceIds(items);
    // Migrate legacy user-created assignments whose titles match a preset
    // (e.g. "TU1 Persona", "TU 2 Persona", "Choose your preferred shift")
    // onto the preset id so they become the non-deletable preset row.
    let migrated = false;
    const seenPresetIds = new Set<string>();
    const remapped = withChoiceIds.map((a) => {
      if (PRESET_ASSIGNMENT_IDS.has(a.id)) {
        seenPresetIds.add(a.id);
        return a;
      }
      const presetId = presetIdForTitle(a.title);
      if (presetId && !seenPresetIds.has(presetId)) {
        seenPresetIds.add(presetId);
        migrated = true;
        return { ...a, id: presetId };
      }
      return a;
    });
    const missing = DEFAULT_ASSIGNMENTS.filter(
      (d) => !remapped.some((a) => a.id === d.id),
    );
    if (changed || migrated || missing.length) {
      commit(ensureAssignmentChoiceIds([...remapped, ...missing]).list);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);

  if (!loaded) return null;
  const patchAt = (i: number, patch: Partial<AssignmentDef>) =>
    commit(items.map((a, idx) => (idx === i ? { ...a, ...patch } : a)));
  const addAssignment = () => {
    const id = `a_${crypto.randomUUID().slice(0, 8)}`;
    const next: AssignmentDef = {
      id, title: "New assignment", instruction: "",
      startDay: 2, endDay: 4, maxChanges: 3, uniquePerSlot: false,
      slots: [{ id: `s_${crypto.randomUUID().slice(0, 6)}`, label: "Slot 1" }],
      choices: [{ id: createAssignmentChoiceId(), title: "Option 1", description: "" }],
      published: false,
    };
    commit([...items, next], "Add assignment");
    setOpenId(id);
  };
  const duplicateAt = (i: number) => {
    const src = items[i];
    const copy: AssignmentDef = {
      ...src,
      id: `a_${crypto.randomUUID().slice(0, 8)}`,
      title: `${src.title} (copy)`,
      slots: src.slots.map((s) => ({ ...s, id: `s_${crypto.randomUUID().slice(0, 6)}` })),
      published: false,
    };
    commit([...items.slice(0, i + 1), copy, ...items.slice(i + 1)], "Duplicate assignment");
  };
  const removeAt = (i: number) => {
    if (!confirm(`Delete "${items[i].title}"? Trainees' picks for this assignment will be hidden.`)) return;
    commit(items.filter((_, idx) => idx !== i), "Delete assignment");
  };
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= items.length) return;
    const next = items.slice();
    [next[i], next[j]] = [next[j], next[i]];
    commit(next, "Reorder assignments");
  };
  const togglePublish = (i: number) => {
    const a = items[i];
    const nextPublished = !(a.published !== false); // treat undefined as published
    if (!nextPublished && !confirm(`Unpublish "${a.title}"? Trainees will no longer see it.`)) return;
    withUndo(nextPublished ? "Publish assignment" : "Unpublish assignment", () =>
      Promise.resolve(patchAt(i, { published: nextPublished })),
    );
  };

  return (
    <section className="glass-card p-4 space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <h2 className="text-lg font-bold inline-flex items-center gap-2">
            <Megaphone className="h-5 w-5" /> Assignments
          </h2>
          <p className="text-xs text-muted-foreground">
            Create trainee assignments with slots, day windows, change limits, and choices. TU Persona is included as a preset.
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={addAssignment} className="rounded-md btn-glossy px-3 py-1.5 text-xs font-semibold inline-flex items-center gap-1">
            <Plus className="h-3.5 w-3.5" /> Add assignment
          </button>
        </div>
      </div>

      <div className="space-y-2">
        {items.map((a, i) => (
          <div key={a.id} className="rounded border bg-background">
            <div className="flex items-center gap-2 p-3">
              <div className="flex flex-col">
                <button onClick={() => move(i, -1)} disabled={i === 0} className="text-xs px-1 disabled:opacity-30">▲</button>
                <button onClick={() => move(i, 1)} disabled={i === items.length - 1} className="text-xs px-1 disabled:opacity-30">▼</button>
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold truncate inline-flex items-center gap-2">
                  <span className="truncate">{a.title || "(untitled)"}</span>
                  {a.published === false ? (
                    <span className="text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-700 dark:text-amber-300 shrink-0">Draft</span>
                  ) : (
                    <span className="text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 shrink-0">Published</span>
                  )}
                </p>
                <p className="text-[11px] text-muted-foreground truncate">
                  Days {a.startDay}–{a.endDay} · {a.slots.length} slot{a.slots.length === 1 ? "" : "s"} · {a.choices.length} choice{a.choices.length === 1 ? "" : "s"} · max changes {a.maxChanges}
                  {a.uniquePerSlot && a.slots.length > 1 ? " · unique per slot" : ""}
                  {PRESET_ASSIGNMENT_IDS.has(a.id) ? " · preset" : ""}
                </p>
              </div>
              <button
                onClick={() => togglePublish(i)}
                className={
                  a.published === false
                    ? "rounded-md btn-glossy px-3 py-1 text-xs font-bold"
                    : "rounded-md px-3 py-1 text-xs font-bold text-white shadow-sm bg-gradient-to-b from-emerald-500 to-emerald-600 hover:from-emerald-500 hover:to-emerald-700 ring-1 ring-emerald-700/30"
                }
                title={a.published === false ? "Publish so trainees can see it" : "Unpublish (hide from trainees)"}
              >
                {a.published === false ? "Publish" : "Published"}
              </button>
              <button onClick={() => setOpenId(openId === a.id ? null : a.id)} className="rounded border px-2 py-1 text-xs">
                {openId === a.id ? "Close" : "Edit"}
              </button>
              <button onClick={() => duplicateAt(i)} className="rounded border px-2 py-1 text-xs">Duplicate</button>
              <button
                onClick={() => setAnswersFor(a)}
                className="rounded border px-2 py-1 text-xs font-semibold text-sapphire-700"
                title="View trainees' answers for this assignment"
              >
                Answers
              </button>
              {PRESET_ASSIGNMENT_IDS.has(a.id) ? null : (
                <button onClick={() => removeAt(i)} className="text-destructive p-1" title="Delete">
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
            {openId === a.id && (
              <AssignmentEditor
                value={a}
                onChange={(patch) => patchAt(i, patch)}
              />
            )}
          </div>
        ))}
        {items.length === 0 && (
          <p className="text-xs text-muted-foreground text-center py-6">
            No assignments — click "Add assignment" to create one.
          </p>
        )}
      </div>
      {answersFor && (
        <AssignmentAnswersModal
          assignment={items.find((a) => a.id === answersFor.id) || answersFor}
          onClose={() => setAnswersFor(null)}
        />
      )}
    </section>
  );
}

function AssignmentAnswersModal({
  assignment,
  onClose,
}: {
  assignment: AssignmentDef;
  onClose: () => void;
}) {
  const [rows, setRows] = React.useState<
    Array<{ id: string; name: string; picks: Record<string, { value: string | null; changes: number }> }>
  >([]);
  const [loading, setLoading] = React.useState(true);

  const load = React.useCallback(async () => {
    setLoading(true);
    const ws = getWsId();
    const { data: trainees } = await supabase
      .from("trainees")
      .select("id, full_name")
      .eq("workspace_id", ws)
      .order("sort_order")
      .order("created_at");
    const list = trainees || [];
    const keys = list.flatMap((t: any) => [assignmentsSettingKey(t.id), personaSettingKey(t.id)]);
    const { data: settings } = await supabase
      .from("app_settings")
      .select("key, value")
      .eq("workspace_id", ws)
      .in("key", keys);
    const byKey = new Map<string, any>();
    (settings || []).forEach((s: any) => byKey.set(s.key, s.value));
    const out = list.map((t: any) => {
      const picks = (byKey.get(assignmentsSettingKey(t.id)) as AssignmentPicks) || {};
      const legacy = byKey.get(personaSettingKey(t.id)) as PersonaState | undefined;
      const merged = migrateLegacyPersona(legacy, picks);
      const slotPicks: Record<string, { value: string | null; changes: number }> = {};
      // Detect if this assignment maps to a legacy TU1/TU2 persona pick
      // (admins created assignments called "TU1 Persona" / "TU2 Persona").
      const title = (assignment.title || "").toLowerCase();
      const legacyTU: "tu1" | "tu2" | null =
        /tu\s*1/.test(title) ? "tu1" : /tu\s*2/.test(title) ? "tu2" : null;
      assignment.slots.forEach((s, idx) => {
        const current = getSlotPick(merged, assignment.id, s.id);
        const slotLabel = (s.label || "").toLowerCase();
        const slotLegacyTU: "tu1" | "tu2" | null =
          /tu\s*1/.test(slotLabel) ? "tu1" : /tu\s*2/.test(slotLabel) ? "tu2" : null;
        const legacyField = (idx === 0 ? legacyTU : null) || slotLegacyTU;
        if (!current.value && legacyField && legacy) {
          const val = legacy[legacyField] || null;
          const changes = legacy[`${legacyField}_changes` as "tu1_changes" | "tu2_changes"] || 0;
          slotPicks[s.id] = { value: val, changes };
        } else {
          slotPicks[s.id] = current;
        }
      });
      return { id: t.id, name: t.full_name || "(unnamed)", picks: slotPicks };
    });
    setRows(out);
    setLoading(false);
  }, [assignment]);

  React.useEffect(() => {
    load();
    const ws = getWsId();
    const ch = supabase
      .channel(`answers:${assignment.id}:${Math.random().toString(36).slice(2)}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "app_settings", filter: `workspace_id=eq.${ws}` },
        (payload: any) => {
          const rowWs = payload.new?.workspace_id ?? payload.old?.workspace_id;
          if (rowWs && rowWs !== ws) return;
          const key: string = payload.new?.key ?? payload.old?.key ?? "";
          if (key.startsWith("assignments:") || key.startsWith("persona:")) load();
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [assignment, load]);

  const answered = rows.filter((r) =>
    assignment.slots.some((s) => r.picks[s.id]?.value),
  ).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
      <div
        className="glass-card w-full max-w-4xl max-h-[85vh] flex flex-col overflow-hidden animate-scale-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-4 border-b">
          <div className="min-w-0">
            <h3 className="text-lg font-bold truncate">Answers — {assignment.title}</h3>
            <p className="text-xs text-muted-foreground">
              {answered}/{rows.length} trainee{rows.length === 1 ? "" : "s"} answered
            </p>
          </div>
          <button onClick={onClose} className="rounded border px-2 py-1 text-xs inline-flex items-center gap-1">
            <X className="h-3.5 w-3.5" /> Close
          </button>
        </div>
        <div className="flex-1 overflow-auto p-3">
          {loading ? (
            <p className="text-sm text-muted-foreground text-center py-10">Loading…</p>
          ) : rows.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-10">No trainees in this workspace.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/40 text-xs uppercase tracking-wide">
                  <tr>
                    <th className="text-left p-2 sticky left-0 bg-muted/40">Trainee</th>
                    {assignment.slots.map((s) => (
                      <th key={s.id} className="text-left p-2">{s.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className="border-t">
                      <td className="p-2 font-semibold sticky left-0 bg-background">{r.name}</td>
                      {assignment.slots.map((s) => {
                        const pick = r.picks[s.id];
                        return (
                          <td key={s.id} className="p-2 align-top">
                            {pick?.value ? (
                              <div>
                                <div className="font-medium">{resolveAssignmentPickTitle(assignment, pick)}</div>
                                {pick.changes > 0 && (
                                  <div className="text-[10px] text-muted-foreground">
                                    changed {pick.changes}×
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="text-xs text-muted-foreground italic">—</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function AssignmentEditor({
  value,
  onChange,
}: {
  value: AssignmentDef;
  onChange: (patch: Partial<AssignmentDef>) => void;
}) {
  // Local draft so keystrokes don't round-trip through Supabase on every character.
  const [draft, setDraft] = React.useState<AssignmentDef>(value);
  const draftRef = React.useRef(draft);
  React.useEffect(() => { draftRef.current = draft; }, [draft]);
  // Re-sync when the underlying id changes (opening a different assignment).
  React.useEffect(() => { setDraft(value); }, [value.id]);
  // Debounced upstream commit.
  React.useEffect(() => {
    const t = setTimeout(() => {
      onChange({
        title: draft.title,
        instruction: draft.instruction,
        startDay: draft.startDay,
        endDay: draft.endDay,
        maxChanges: draft.maxChanges,
        uniquePerSlot: draft.uniquePerSlot,
        slots: draft.slots,
        choices: draft.choices,
      });
    }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft]);
  // Flush on unmount so closing the editor persists the latest keystrokes.
  React.useEffect(() => {
    return () => {
      const d = draftRef.current;
      onChange({
        title: d.title, instruction: d.instruction,
        startDay: d.startDay, endDay: d.endDay, maxChanges: d.maxChanges,
        uniquePerSlot: d.uniquePerSlot, slots: d.slots, choices: d.choices,
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const patch = (p: Partial<AssignmentDef>) => setDraft((d) => ({ ...d, ...p }));
  const updateSlot = (i: number, p: Partial<{ id: string; label: string }>) =>
    patch({ slots: draft.slots.map((s, idx) => (idx === i ? { ...s, ...p } : s)) });
  const addSlot = () => {
    const n = draft.slots.length + 1;
    patch({ slots: [...draft.slots, { id: `s_${crypto.randomUUID().slice(0, 6)}`, label: `Slot ${n}` }] });
  };
  const removeSlot = (i: number) => {
    if (draft.slots.length <= 1) return;
    patch({ slots: draft.slots.filter((_, idx) => idx !== i) });
  };
  const updateChoice = (i: number, field: "title" | "description", v: string) =>
    patch({ choices: draft.choices.map((c, idx) => (idx === i ? { ...c, [field]: v } : c)) });
  const addChoice = () => patch({ choices: [...draft.choices, { id: createAssignmentChoiceId(), title: "New choice", description: "" }] });
  const removeChoice = (i: number) => patch({ choices: draft.choices.filter((_, idx) => idx !== i) });

  return (
    <div className="border-t p-3 space-y-3 bg-card/40">
      <div className="grid gap-3 md:grid-cols-2">
        <label className="text-xs space-y-1">
          <span className="font-bold uppercase tracking-wide text-muted-foreground">Title</span>
          <input
            value={draft.title}
            onChange={(e) => patch({ title: e.target.value })}
            className="w-full rounded border bg-background px-2 py-1 text-sm font-semibold"
          />
        </label>
        <div className="grid grid-cols-3 gap-2 text-xs">
          <label className="space-y-1">
            <span className="font-bold uppercase tracking-wide text-muted-foreground">From day</span>
            <input type="number" min={1} max={30} value={draft.startDay}
              onChange={(e) => patch({ startDay: Math.max(1, parseInt(e.target.value || "1", 10)) })}
              className="w-full rounded border bg-background px-2 py-1 text-sm" />
          </label>
          <label className="space-y-1">
            <span className="font-bold uppercase tracking-wide text-muted-foreground">To day</span>
            <input type="number" min={1} max={30} value={draft.endDay}
              onChange={(e) => patch({ endDay: Math.max(1, parseInt(e.target.value || "1", 10)) })}
              className="w-full rounded border bg-background px-2 py-1 text-sm" />
          </label>
          <label className="space-y-1">
            <span className="font-bold uppercase tracking-wide text-muted-foreground">Max changes</span>
            <input type="number" min={0} max={20} value={draft.maxChanges}
              onChange={(e) => patch({ maxChanges: Math.max(0, parseInt(e.target.value || "0", 10)) })}
              className="w-full rounded border bg-background px-2 py-1 text-sm" />
          </label>
        </div>
      </div>

      <label className="text-xs space-y-1 block">
        <span className="font-bold uppercase tracking-wide text-muted-foreground">Instruction (shown on trainee card)</span>
        <textarea
          value={draft.instruction}
          onChange={(e) => patch({ instruction: e.target.value })}
          rows={3}
          className="w-full rounded border bg-background px-2 py-1 text-sm"
        />
      </label>

      {/* Slots */}
      <div className="rounded border bg-background">
        <div className="flex items-center justify-between p-2 border-b">
          <p className="text-xs font-bold uppercase tracking-wide">Slots ({draft.slots.length})</p>
          <div className="flex items-center gap-2">
            <label className="text-xs inline-flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={!!draft.uniquePerSlot}
                onChange={(e) => patch({ uniquePerSlot: e.target.checked })}
                disabled={draft.slots.length < 2}
              />
              <span>Trainee can't pick the same choice on two slots</span>
            </label>
            <button onClick={addSlot} className="rounded border px-2 py-1 text-xs inline-flex items-center gap-1">
              <Plus className="h-3 w-3" /> Add slot
            </button>
          </div>
        </div>
        <div className="p-2 space-y-1.5">
          {draft.slots.map((s, i) => (
            <div key={s.id} className="flex items-center gap-2">
              <span className="text-[11px] font-mono text-muted-foreground w-8">#{i + 1}</span>
              <input
                value={s.label}
                onChange={(e) => updateSlot(i, { label: e.target.value })}
                placeholder="Slot label (e.g. TU1)"
                className="flex-1 rounded border bg-background px-2 py-1 text-sm"
              />
              <button
                onClick={() => removeSlot(i)}
                disabled={draft.slots.length <= 1}
                className="text-destructive p-1 disabled:opacity-30"
                title={draft.slots.length <= 1 ? "At least one slot required" : "Remove slot"}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Choices */}
      <div className="rounded border bg-background">
        <div className="flex items-center justify-between p-2 border-b">
          <p className="text-xs font-bold uppercase tracking-wide">Choices ({draft.choices.length})</p>
          <button onClick={addChoice} className="rounded border px-2 py-1 text-xs inline-flex items-center gap-1">
            <Plus className="h-3 w-3" /> Add choice
          </button>
        </div>
        <div className="max-h-[380px] overflow-y-auto p-2 space-y-2">
          {draft.choices.map((c, i) => (
            <div key={c.id || i} className="flex items-start gap-2 rounded border bg-card p-2">
              <span className="mt-2 text-[11px] font-mono text-muted-foreground w-8 shrink-0">#{i + 1}</span>
              <div className="flex-1 space-y-1.5">
                <input
                  value={c.title}
                  onChange={(e) => updateChoice(i, "title", e.target.value)}
                  placeholder="Choice title"
                  className="w-full rounded border bg-background px-2 py-1 text-sm font-semibold"
                />
                <textarea
                  value={c.description}
                  onChange={(e) => updateChoice(i, "description", e.target.value)}
                  placeholder="Description shown to trainee"
                  rows={2}
                  className="w-full rounded border bg-background px-2 py-1 text-xs"
                />
              </div>
              <button onClick={() => removeChoice(i)} className="text-destructive p-1 mt-1" title="Remove">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
          {draft.choices.length === 0 && (
            <p className="text-xs text-muted-foreground text-center py-6">Add at least one choice so trainees can pick.</p>
          )}
        </div>
      </div>
    </div>
  );
}

// ============== ANNOUNCEMENT EDITOR (popup) ==============
function AnnouncementEditor({
  ann, days, onChange, onClose,
}: {
  ann: Announcement;
  days: number[];
  onChange: (patch: Partial<Announcement>) => void;
  onClose: () => void;
}) {
  // Local draft so typing is not interrupted by realtime echo from Supabase.
  const [draft, setDraft] = React.useState<Announcement>(ann);
  const draftRef = React.useRef(draft);
  React.useEffect(() => { draftRef.current = draft; }, [draft]);
  // Debounced upstream commit
  React.useEffect(() => {
    const t = setTimeout(() => {
      onChange({
        day: draft.day,
        title: draft.title,
        instruction: draft.instruction,
        blocks: draft.blocks,
        visibleDays: draft.visibleDays,
      });
    }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft]);
  // Flush on unmount
  React.useEffect(() => {
    return () => {
      const d = draftRef.current;
      onChange({
        day: d.day, title: d.title, instruction: d.instruction,
        blocks: d.blocks, visibleDays: d.visibleDays,
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const patchDraft = (patch: Partial<Announcement>) => setDraft((d) => ({ ...d, ...patch }));
  const blocks: AnnBlock[] = draft.blocks || [];
  const setBlocks = (next: AnnBlock[]) => patchDraft({ blocks: next });
  const updateBlock = (id: string, patch: Partial<AnnBlock>) =>
    setBlocks(blocks.map((b) => (b.id === id ? ({ ...b, ...patch } as AnnBlock) : b)));
  const removeBlock = (id: string) => setBlocks(blocks.filter((b) => b.id !== id));
  const addBlock = (type: AnnBlock["type"]) => {
    const id = crypto.randomUUID();
    if (type === "text") setBlocks([...blocks, { id, type: "text", text: "", visibleDays: [draft.day] }]);
    else if (type === "list") setBlocks([...blocks, { id, type: "list", items: [""], visibleDays: [draft.day] }]);
    else setBlocks([...blocks, { id, type: "checklist", items: [{ id: crypto.randomUUID(), text: "" }], visibleDays: [draft.day] }]);
  };

  const DayPicker = ({ b }: { b: AnnBlock }) => {
    const vd: number[] = (b as any).visibleDays || [];
    return (
      <div className="rounded border bg-background p-2">
        <p className="text-[11px] font-semibold text-muted-foreground mb-1">Visible on these days:</p>
        <div className="flex flex-wrap gap-1.5">
          {days.map((d) => {
            const on = vd.includes(d);
            return (
              <button key={d} onClick={() => updateBlock(b.id, {
                visibleDays: on ? vd.filter((x) => x !== d) : [...vd, d].sort((a, c) => a - c),
              } as any)}
                className={`rounded border px-2 py-0.5 text-xs ${on ? "bg-primary text-primary-foreground border-primary" : "bg-background"}`}>
                Day {d}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="bg-background rounded-lg border shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between border-b p-4">
          <h3 className="text-base font-bold inline-flex items-center gap-2"><Megaphone className="h-4 w-4" /> Edit announcement</h3>
          <button onClick={onClose} className="rounded p-1 hover:bg-muted"><X className="h-4 w-4" /></button>
        </div>

        <div className="p-4 space-y-4 overflow-auto">
          <div className="grid grid-cols-[100px_1fr] gap-2 items-center">
            <label className="text-xs text-muted-foreground">Primary day</label>
            <select value={draft.day} onChange={(e) => patchDraft({ day: Number(e.target.value) })}
              className="rounded border bg-background px-2 py-1.5 text-sm">
              {days.map((d) => <option key={d} value={d}>Day {d}</option>)}
            </select>
            <label className="text-xs text-muted-foreground">Title</label>
            <input value={draft.title} onChange={(e) => patchDraft({ title: e.target.value })}
              className="rounded border bg-background px-2 py-1.5 text-sm font-semibold" />
          </div>
          <div className="glass-card rounded-lg p-2">
            <p className="text-[11px] font-semibold text-muted-foreground mb-1">
              Also show this announcement on these days:
            </p>
            <div className="flex flex-wrap gap-1.5">
              {days.map((d) => {
                const vd = draft.visibleDays || [];
                const isPrimary = d === draft.day;
                const on = isPrimary || vd.includes(d);
                return (
                  <button key={d} disabled={isPrimary} onClick={() => patchDraft({
                    visibleDays: vd.includes(d) ? vd.filter((x) => x !== d) : [...vd, d].sort((a, c) => a - c),
                  })}
                    className={`rounded border px-2 py-0.5 text-xs ${on ? "bg-primary text-primary-foreground border-primary" : "bg-background"} ${isPrimary ? "opacity-70 cursor-not-allowed" : ""}`}
                    title={isPrimary ? "Primary day (always shown)" : ""}>
                    Day {d}{isPrimary ? " ★" : ""}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-3">
            {blocks.length === 0 && (
              <p className="text-xs text-muted-foreground italic">No blocks yet — add a Text, List, or Checklist below.</p>
            )}
            {blocks.map((b, idx) => (
              <div key={b.id} className="glass-card rounded-lg p-3 space-y-2">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] uppercase tracking-wide font-bold text-muted-foreground">
                    #{idx + 1} {b.type}
                  </span>
                  <button onClick={() => removeBlock(b.id)} className="ml-auto text-destructive p-1" title="Remove block">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                {b.type === "text" && (
                  <div className="space-y-2">
                    <textarea value={b.text} onChange={(e) => updateBlock(b.id, { text: e.target.value } as any)}
                      placeholder="Text content"
                      rows={3}
                      className="w-full rounded border bg-background px-2 py-1.5 text-sm" />
                    <DayPicker b={b} />
                  </div>
                )}

                {b.type === "list" && (
                  <div className="space-y-1.5">
                    {b.items.map((it, i) => (
                      <div key={i} className="flex items-center gap-2">
                        <span className="text-xs text-muted-foreground">•</span>
                        <input value={it} onChange={(e) => {
                          const items = b.items.slice(); items[i] = e.target.value;
                          updateBlock(b.id, { items } as any);
                        }} className="flex-1 rounded-md glass-chip px-2 py-1 text-sm hover:bg-white/80" />
                        <button onClick={() => updateBlock(b.id, { items: b.items.filter((_, j) => j !== i) } as any)}
                          className="text-destructive p-1"><Trash2 className="h-3.5 w-3.5" /></button>
                      </div>
                    ))}
                    <button onClick={() => updateBlock(b.id, { items: [...b.items, ""] } as any)}
                      className="text-xs rounded border px-2 py-1 inline-flex items-center gap-1">
                      <Plus className="h-3 w-3" /> Add item
                    </button>
                    <DayPicker b={b} />
                  </div>
                )}

                {b.type === "checklist" && (
                  <div className="space-y-2">
                    <div className="space-y-1.5">
                      {b.items.map((it) => (
                        <div key={it.id} className="flex items-center gap-2">
                          <input type="checkbox" disabled className="h-4 w-4" />
                          <input value={it.text} onChange={(e) => updateBlock(b.id, {
                            items: b.items.map((x) => x.id === it.id ? { ...x, text: e.target.value } : x),
                          } as any)} className="flex-1 rounded-md glass-chip px-2 py-1 text-sm hover:bg-white/80" />
                          <button onClick={() => updateBlock(b.id, {
                            items: b.items.filter((x) => x.id !== it.id),
                          } as any)} className="text-destructive p-1"><Trash2 className="h-3.5 w-3.5" /></button>
                        </div>
                      ))}
                      <button onClick={() => updateBlock(b.id, {
                        items: [...b.items, { id: crypto.randomUUID(), text: "" }],
                      } as any)}
                        className="text-xs rounded border px-2 py-1 inline-flex items-center gap-1">
                        <Plus className="h-3 w-3" /> Add checklist item
                      </button>
                    </div>
                    <div className="rounded border bg-background p-2">
                      <p className="text-[11px] font-semibold text-muted-foreground mb-1">
                        Visible under TU login on these days:
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {days.map((d) => {
                          const on = b.visibleDays.includes(d);
                          return (
                            <button key={d} onClick={() => updateBlock(b.id, {
                              visibleDays: on ? b.visibleDays.filter((x) => x !== d) : [...b.visibleDays, d].sort((a, c) => a - c),
                            } as any)}
                              className={`rounded border px-2 py-0.5 text-xs ${on ? "bg-primary text-primary-foreground border-primary" : "bg-background"}`}>
                              Day {d}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-2 pt-2 border-t">
            <span className="text-xs text-muted-foreground self-center mr-1">Add block:</span>
            <button onClick={() => addBlock("text")} className="rounded border px-3 py-1.5 text-xs inline-flex items-center gap-1">
              <Plus className="h-3 w-3" /> Text
            </button>
            <button onClick={() => addBlock("list")} className="rounded border px-3 py-1.5 text-xs inline-flex items-center gap-1">
              <Plus className="h-3 w-3" /> List
            </button>
            <button onClick={() => addBlock("checklist")} className="rounded border px-3 py-1.5 text-xs inline-flex items-center gap-1">
              <Plus className="h-3 w-3" /> Checklist
            </button>
          </div>
        </div>

        <div className="border-t p-3 flex justify-end">
          <button onClick={onClose} className="rounded bg-primary px-4 py-1.5 text-sm font-semibold text-primary-foreground">Done</button>
        </div>
      </div>
    </div>
  );
}

// ---------------- COACHES TAB (root admin only) ----------------

function CoachesTab() {
  const [workspaces, setWorkspaces] = useState<any[]>([]);
  const [profiles, setProfiles] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [nUsername, setNUsername] = useState("");
  const [nPassword, setNPassword] = useState("");
  const [nWsName, setNWsName] = useState("");
  const [editingUid, setEditingUid] = useState<string | null>(null);
  const [eUsername, setEUsername] = useState("");
  const [ePassword, setEPassword] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const load = async () => {
    const [{ data: ws }, { data: pr }] = await Promise.all([
      supabase.from("workspaces").select("*").order("created_at", { ascending: false }),
      supabase.from("coach_profiles").select("*"),
    ]);
    setWorkspaces(ws || []);
    setProfiles(pr || []);
  };
  useEffect(() => { load(); }, []);

  const createCoach = async () => {
    if (!nUsername.trim() || !nPassword.trim()) { alert("Enter username and password."); return; }
    setBusy(true);
    try {
      const res: any = await createCoachAccount({
        data: {
          username: nUsername.trim(),
          password: nPassword,
          workspaceName: nWsName.trim() || nUsername.trim(),
        },
      });
      const url = `https://checklist-evaluation.lovable.app/w/${res.slug}`;
      setMsg(`Created coach "${res.username}". Trainee login: ${url}`);
      setNUsername(""); setNPassword(""); setNWsName("");
      await load();
    } catch (e: any) {
      alert("Failed: " + (e.message || e));
    } finally { setBusy(false); }
  };

  const toggleDisable = async (ws: any) => {
    if (ws.is_root) return;
    if (!confirm(`${ws.disabled ? "Re-enable" : "Disable"} workspace "${ws.name}"?`)) return;
    await supabase.from("workspaces").update({ disabled: !ws.disabled } as any).eq("id", ws.id);
    await load();
  };

  const renameWorkspace = async (ws: any) => {
    const next = prompt(`Rename ${ws.is_root ? "root " : ""}workspace / display name:`, ws.name || "");
    if (next === null) return;
    const name = next.trim();
    if (!name) { alert("Name cannot be empty."); return; }
    const { error } = await supabase.from("workspaces").update({ name } as any).eq("id", ws.id);
    if (error) { alert("Failed: " + error.message); return; }
    setMsg(`Renamed to "${name}"`);
    await load();
  };

  const removeCoach = async (userId: string, name: string) => {
    if (!confirm(`Permanently delete coach "${name}" and their workspace (trainees, attendance, evaluations, chats)?\n\nThis CANNOT be undone.`)) return;
    if (!confirm(`FINAL CONFIRMATION\n\nReally delete "${name}" forever? All of their trainees and history will be erased permanently.`)) return;
    try {
      await deleteCoachAccount({ data: { userId } });
      setMsg(`Deleted coach "${name}"`);
      await load();
    } catch (e: any) { alert("Failed: " + (e.message || e)); }
  };

  const removeWorkspace = async (ws: any) => {
    if (ws.is_root) return;
    if (!confirm(`Permanently delete workspace "${ws.name}" and all its data (trainees, attendance, evaluations, chats)?\n\nThis CANNOT be undone.`)) return;
    if (!confirm(`FINAL CONFIRMATION\n\nReally delete workspace "${ws.name}" forever? All its data will be erased permanently.`)) return;
    const { error } = await supabase.from("workspaces").delete().eq("id", ws.id);
    if (error) { alert("Failed: " + error.message); return; }
    setMsg(`Deleted workspace "${ws.name}"`);
    await load();
  };

  const beginEdit = (owner: any) => {
    setEditingUid(owner.user_id);
    setEUsername(owner.username || "");
    setEPassword("");
  };
  const cancelEdit = () => { setEditingUid(null); setEUsername(""); setEPassword(""); };
  const saveEdit = async (owner: any) => {
    if (!eUsername.trim() && !ePassword) { alert("Change username or password (or both)."); return; }
    setBusy(true);
    try {
      await updateCoachAccount({
        data: {
          userId: owner.user_id,
          username: eUsername.trim() || undefined,
          password: ePassword || undefined,
        },
      });
      setMsg(`Updated coach "${eUsername.trim() || owner.username}"`);
      cancelEdit();
      await load();
    } catch (e: any) { alert("Failed: " + (e.message || e)); }
    finally { setBusy(false); }
  };

  const copyText = async (t: string) => {
    const flash = (ok: boolean) => {
      if (!ok) return;
      setCopiedKey(t);
      window.setTimeout(() => setCopiedKey((k) => (k === t ? null : k)), 1500);
    };
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(t);
        setMsg(`Copied: ${t}`);
        flash(true);
        return;
      }
      throw new Error("no clipboard api");
    } catch {
      // Fallback for sandboxed iframes / non-secure contexts where the async
      // Clipboard API is blocked by Permissions-Policy.
      try {
        const ta = document.createElement("textarea");
        ta.value = t;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        ta.style.pointerEvents = "none";
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        const ok = document.execCommand("copy");
        document.body.removeChild(ta);
        setMsg(ok ? `Copied: ${t}` : `Copy blocked — select and copy manually: ${t}`);
        flash(ok);
      } catch {
        setMsg(`Copy blocked — select and copy manually: ${t}`);
      }
    }
  };

  return (
    <div className="space-y-5">
      <div className="glass-card p-4">
        <h2 className="text-lg font-bold mb-3">Create Coach Account</h2>
        <div className="grid gap-2 md:grid-cols-2">
          <label className="block text-xs">
            <span className="font-semibold">Username</span>
            <input value={nUsername} onChange={(e) => setNUsername(e.target.value)}
              placeholder="e.g. chris"
              className="mt-1 w-full rounded-lg glass-chip px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring" />
          </label>
          <label className="block text-xs">
            <span className="font-semibold">Password</span>
            <input type="text" value={nPassword} onChange={(e) => setNPassword(e.target.value)}
              placeholder="min 6 chars"
              className="mt-1 w-full rounded-lg glass-chip px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring" />
          </label>
          <label className="block text-xs md:col-span-2">
            <span className="font-semibold">Workspace / site name</span>
            <input value={nWsName} onChange={(e) => setNWsName(e.target.value)}
              placeholder="e.g. Chris's Batch (defaults to username)"
              className="mt-1 w-full rounded-lg glass-chip px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring" />
          </label>
        </div>
        <div className="mt-3 flex justify-end">
          <button onClick={createCoach} disabled={busy}
            className="rounded-lg btn-glossy px-4 py-2 text-xs font-semibold disabled:opacity-50">
            <Plus className="inline h-3 w-3 mr-1" /> Create coach
          </button>
        </div>
        {msg && <p className="mt-3 text-xs text-emerald-700 break-all">{msg}</p>}
        <p className="mt-2 text-[11px] text-muted-foreground">
          The coach will sign in at <span className="font-mono">/auth</span> with this username & password.
          Their trainees log in at <span className="font-mono">/w/&lt;username&gt;</span>.
        </p>
      </div>

      <div className="glass-card p-4">
        <h2 className="text-lg font-bold mb-3">Workspaces</h2>
        <div className="space-y-2">
          {workspaces.map((ws) => {
            const owner = profiles.find((p) => p.workspace_id === ws.id);
            const traineeUrl = `https://checklist-evaluation.lovable.app/w/${ws.slug}`;
            return (
            <div key={ws.id} className="glass-chip px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{ws.name} {ws.is_root && <span className="ml-2 rounded bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary">ROOT</span>}</p>
                  <p className="text-[11px] text-muted-foreground">
                    coach: <span className="font-semibold">{owner?.username || owner?.display_name || "—"}</span>
                  </p>
                  {!ws.is_root && (
                    <div className="mt-1.5 flex items-center gap-2 flex-wrap">
                      <span className="text-[11px] font-semibold uppercase text-primary">{ws.name} link:</span>
                      <a href={traineeUrl} target="_blank" rel="noreferrer"
                        className="font-mono text-[11px] text-blue-700 hover:underline break-all">
                        {traineeUrl.replace(/^https?:\/\//, "")}
                      </a>
                      <button onClick={() => copyText(traineeUrl)}
                        className={`rounded-md px-2 py-0.5 text-[10px] font-semibold transition-colors inline-flex items-center gap-1 ${
                          copiedKey === traineeUrl
                            ? "bg-emerald-500 text-white"
                            : "glass-chip hover:bg-white/80"
                        }`}>
                        {copiedKey === traineeUrl ? (
                          <><Check className="h-3 w-3" /> Copied</>
                        ) : (
                          <><Copy className="h-3 w-3" /> Copy</>
                        )}
                      </button>
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {ws.disabled && <span className="text-[10px] rounded bg-red-100 text-red-700 px-2 py-0.5 font-semibold">DISABLED</span>}
                  <button onClick={() => renameWorkspace(ws)}
                    className="rounded-lg glass-chip px-3 py-1 text-xs hover:bg-white/80">
                    Rename
                  </button>
                  {!ws.is_root && (
                    <>
                      <button onClick={() => toggleDisable(ws)}
                        className="rounded-lg glass-chip px-3 py-1 text-xs hover:bg-white/80">
                        {ws.disabled ? "Enable" : "Disable"}
                      </button>
                      {owner && (
                        <>
                          <button onClick={() => beginEdit(owner)}
                            className="rounded-lg glass-chip px-3 py-1 text-xs hover:bg-white/80">
                            Edit
                          </button>
                          <button onClick={() => removeCoach(owner.user_id, owner.username || ws.name)}
                            className="rounded-lg btn-glossy-red px-3 py-1 text-xs">
                            Delete
                          </button>
                        </>
                      )}
                      {!owner && (
                        <button onClick={() => removeWorkspace(ws)}
                          className="rounded-lg btn-glossy-red px-3 py-1 text-xs">
                          Delete
                        </button>
                      )}
                    </>
                  )}
                </div>
                {owner && editingUid === owner.user_id && (
                  <div className="w-full mt-2 grid gap-2 md:grid-cols-2 border-t border-white/50 pt-2">
                    <label className="block text-xs">
                      <span className="font-semibold">Username</span>
                      <input value={eUsername} onChange={(e) => setEUsername(e.target.value)}
                        className="mt-1 w-full rounded-lg glass-chip px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring" />
                    </label>
                    <label className="block text-xs">
                      <span className="font-semibold">New password <span className="text-muted-foreground font-normal">(leave blank to keep)</span></span>
                      <input type="text" value={ePassword} onChange={(e) => setEPassword(e.target.value)}
                        placeholder="min 6 chars"
                        className="mt-1 w-full rounded-lg glass-chip px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring" />
                    </label>
                    <div className="md:col-span-2 flex justify-end gap-2">
                      <button onClick={cancelEdit}
                        className="rounded-lg glass-chip px-3 py-1.5 text-xs hover:bg-white/80">Cancel</button>
                      <button onClick={() => saveEdit(owner)} disabled={busy}
                        className="rounded-lg btn-glossy px-3 py-1.5 text-xs font-semibold disabled:opacity-50">Save changes</button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// -------------------- Attendance Check modal --------------------
// Read-only inspector: two side-by-side, individually scrollable cards
// (trainee's reason + login screenshots — successful & failed attempts).
function AttendanceCheckModal({
  row,
  traineeName,
  onZoom,
  onClose,
}: {
  row: AttendanceRow;
  traineeName: string;
  onZoom: (u: string) => void;
  onClose: () => void;
}) {
  const a = row as any;
  const reason: string | null = (row.reason || a.original_reason || null) as string | null;
  const currentScreenshot: string | null = (a.login_screenshot_url as string | null) || null;
  const approval = (a.login_screenshot_approval as string | null) || null;
  const declineNote = (a.login_screenshot_decline_note as string | null) || null;
  const attempts: Array<{ url?: string; at?: string; slot?: number; ok?: boolean; type?: string; detected?: string[]; matched?: string[] }> =
    Array.isArray(a.login_screenshot_attempts) ? a.login_screenshot_attempts : [];
  const attemptImages = attempts.filter((x) => !!x && !!x.url && x.type !== "reset");
  const successAttempts = attemptImages.filter((x) => x.ok);
  const failedAttempts = attemptImages.filter((x) => !x.ok);
  const fmt = (iso?: string | null) => iso ? new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "—";
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div
        className="glass-panel w-full max-w-5xl max-h-[90vh] flex flex-col p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-white/40">
          <div>
            <h3 className="text-lg font-bold">Check attendance</h3>
            <p className="text-xs text-muted-foreground">
              {traineeName} · {row.date}{row.day_number != null ? ` · Day ${row.day_number}` : ""}
            </p>
          </div>
          <button onClick={onClose} className="rounded glass-chip px-2 py-1 text-xs font-semibold">Close</button>
        </div>
        <div className="theme-invariant grid grid-cols-1 gap-4 pt-4 flex-1 min-h-0">
          {/* Reason card */}
          <div className="glass-panel flex flex-col min-h-0 p-4">
            <h4 className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground pb-2 border-b border-white/40">
              Trainee's explanation
            </h4>
            <div className="overflow-y-auto flex-1 pt-3 pr-1 text-sm whitespace-pre-wrap">
              {reason
                ? reason
                : <span className="italic text-muted-foreground">No reason submitted by the trainee.</span>}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function AppearanceSettingsTab() {
  return (
    <div className="max-w-2xl">
      <div className="rounded-2xl border border-white/60 bg-white/70 backdrop-blur-xl p-5 shadow-sm">
        <h2 className="text-lg font-bold tracking-tight">Appearance</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Choose a color theme for the admin panel. Your selection is saved to this browser.
        </p>
        <div className="mt-4 flex items-center gap-3">
          <ThemeSwitcher pro />
          <span className="text-xs text-muted-foreground">Click to browse themes.</span>
        </div>
      </div>
    </div>
  );
}

function BackupSettingsTab({ onSave, onPickRestore }: { onSave: () => void; onPickRestore: () => void }) {
  return (
    <div className="max-w-2xl space-y-4">
      <div className="rounded-2xl border border-white/60 bg-white/70 backdrop-blur-xl p-5 shadow-sm">
        <h2 className="text-lg font-bold tracking-tight">Save a restore point</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Export a backup file of the current batch (trainees, attendance, checklists, screenshots and settings).
        </p>
        <button
          onClick={onSave}
          className="mt-4 inline-flex items-center gap-2 rounded-lg btn-glossy px-4 py-2 text-sm font-semibold text-white shadow"
        >
          <Save className="h-4 w-4" /> Generate restore point
        </button>
      </div>
      <div className="rounded-2xl border border-white/60 bg-white/70 backdrop-blur-xl p-5 shadow-sm">
        <h2 className="text-lg font-bold tracking-tight">Restore from a backup</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Load a previously saved <span className="font-mono">.lvbackup</span> file. Existing data will be replaced.
        </p>
        <button
          onClick={onPickRestore}
          className="mt-4 inline-flex items-center gap-2 rounded-lg btn-glossy-red px-4 py-2 text-sm font-semibold text-white shadow"
        >
          <Archive className="h-4 w-4" /> Choose backup file…
        </button>
      </div>
    </div>
  );
}
