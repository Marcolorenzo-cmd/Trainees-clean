import { supabase } from "@/integrations/supabase/client";
import { getWsId } from "./workspace";
import { countryByCode } from "./tasks";
import { getCurrentSystemTime, getCurrentInstantInTz, localDateStringInTz } from "./time";
import { useTimeSim } from "@/stores/timeSim";
import type { ScheduleConfig } from "./schedule";
import { getSetting } from "./settings";

export type AttendanceStatus = "present" | "late" | "absent";

// -------------------- Intelligent event logging --------------------
// A single append-only journal writes into attendance_logs so the Admin
// > Logs tab can reconstruct exactly who did what, when, and why for
// every trainee/day. Each row uses the new event_type + actor + details
// columns; legacy rows (check-ins, too_early) still work unchanged.

export type LogEventType =
  | "check_in"                 // trainee arrived and was marked present/late/absent
  | "too_early"                // trainee opened the app before the window
  | "screenshot_upload"        // trainee uploaded a login screenshot
  | "screenshot_verify_pass"   // OCR verified an uploaded screenshot as valid
  | "screenshot_verify_fail"   // OCR rejected an uploaded screenshot
  | "screenshot_reset"         // screenshot state cleared (time-sim / coach reset)
  | "screenshot_auto_approved" // OCR matched the trainee's email → auto approved
  | "screenshot_pending"       // OCR could not confirm → sent for coach review
  | "coach_approve"            // coach approved a pending screenshot
  | "coach_decline"            // coach declined a screenshot
  | "coach_status_change"      // coach manually changed present/late/absent
  | "coach_reason_edit"        // coach edited the recorded reason
  | "coach_override"           // coach flipped coach_override flag
  | "coach_delete"             // coach deleted an attendance row / log
  | "coach_clear_logs"         // coach bulk-cleared attendance logs
  | "coach_import"             // coach imported attendance rows from CSV
  | "auto_absent"              // system moved trainee to absent (5h no screenshot)
  | "trainee_reason"           // trainee submitted a late/absent reason
  | "coach_meeting_link";      // coach changed meeting link used

export type ActorType = "trainee" | "coach" | "system";

export type LogEventInput = {
  traineeId: string | null;
  date: string;
  day?: number | null;
  eventType: LogEventType;
  actorType: ActorType;
  actorId?: string | null;
  actorName?: string | null;
  status?: string;               // stored in the existing status column for backwards-compat filters
  reason?: string | null;        // short human-readable summary
  meetingLink?: string | null;
  details?: Record<string, unknown> | null;
  snapshot?: {
    full_name?: string | null;
    email?: string | null;
    country?: string | null;
  } | null;
};

async function resolveSnapshot(traineeId: string | null): Promise<{ full_name: string | null; email: string | null; country: string | null }> {
  let snap: { full_name: string | null; email: string | null; country: string | null } = {
    full_name: null, email: null, country: null,
  };
  if (!traineeId) return snap;
  try {
    const { data: tr } = await supabase
      .from("trainees")
      .select("full_name, claiming_email, country")
      .eq("id", traineeId)
      .maybeSingle();
    if (tr) snap = { full_name: (tr as any).full_name ?? null, email: (tr as any).claiming_email ?? null, country: (tr as any).country ?? null };
  } catch { /* non-fatal */ }
  if (!snap.country) {
    try {
      const sched = await getSetting<ScheduleConfig>("schedule_config");
      if (sched?.trainee_country) snap.country = sched.trainee_country;
    } catch { /* non-fatal */ }
  }
  return snap;
}

export async function logEvent(input: LogEventInput): Promise<void> {
  try {
    const ws = getWsId();
    const snap = input.snapshot
      ? { full_name: input.snapshot.full_name ?? null, email: input.snapshot.email ?? null, country: input.snapshot.country ?? null }
      : await resolveSnapshot(input.traineeId);
    const traineeTz = snap.country ? countryByCode(snap.country)?.tz || null : null;
    const attemptedAt = getCurrentInstantInTz(traineeTz).toISOString();
    await supabase.from("attendance_logs").insert({
      workspace_id: ws,
      trainee_id: input.traineeId,
      date: input.date,
      day_number: input.day ?? null,
      status: input.status ?? input.eventType,
      attempted_at: attemptedAt,
      meeting_link_used: input.meetingLink ?? null,
      reason: input.reason ?? null,
      snapshot_full_name: snap.full_name,
      snapshot_email: snap.email,
      snapshot_country: snap.country,
      event_type: input.eventType,
      actor_type: input.actorType,
      actor_id: input.actorId ?? null,
      actor_name: input.actorName ?? null,
      details: input.details ?? null,
    } as any);
  } catch { /* non-fatal — logs must never break the primary flow */ }
}

// Best-effort helper: get the signed-in user's name so coach logs are attributed.
export async function getCurrentActor(): Promise<{ id: string | null; name: string | null }> {
  try {
    const { data } = await supabase.auth.getUser();
    const u = data?.user;
    if (!u) return { id: null, name: null };
    const md: any = u.user_metadata || {};
    const name = md.full_name || md.name || u.email || null;
    return { id: u.id, name };
  } catch {
    return { id: null, name: null };
  }
}

export type AttendanceRow = {
  id: string;
  workspace_id: string;
  trainee_id: string;
  date: string;
  day_number: number | null;
  status: AttendanceStatus;
  checked_in_at: string | null;
  reason: string | null;
  coach_override: boolean;
  meeting_link_used: string | null;
  snapshot_full_name?: string | null;
  snapshot_email?: string | null;
  snapshot_country?: string | null;
  original_status?: AttendanceStatus | null;
  original_reason?: string | null;
  login_screenshot_url?: string | null;
  login_screenshot_pending_approval?: boolean | null;
  login_screenshot_approval?: string | null; // 'approved' | 'declined' | null
  login_screenshot_detected_email?: string | null;
  login_screenshot_decline_note?: string | null;
};

export type AttendanceWindows = { onTimeMin: number; lateMin: number };
// Fixed policy: 1 hour on-time window, then 1 hour late window, then absent.
export const DEFAULT_WINDOWS: AttendanceWindows = { onTimeMin: 60, lateMin: 60 };

export const MEETING_LINKS_KEY = "meeting_links";
export const ATTENDANCE_WINDOWS_KEY = "attendance_windows";

export type MeetingLinks = Record<number, string>;

/** Per-day Google Drive video URL. When set for a day, trainees see a video
 *  watch-party player + live comments above their checklists instead of
 *  being pushed to a meeting link. */
export const DAY_VIDEOS_KEY = "day_videos";
export type DayVideos = Record<number, string>;

/** Extract a Google Drive file id from any of the common share URL shapes.
 *  Returns null when the URL is empty or not recognisable. */
export function extractDriveFileId(url: string): string | null {
  if (!url) return null;
  const s = url.trim();
  // /file/d/{id}/...
  const m1 = s.match(/\/file\/d\/([a-zA-Z0-9_-]{10,})/);
  if (m1) return m1[1];
  // /d/{id}
  const m2 = s.match(/\/d\/([a-zA-Z0-9_-]{10,})/);
  if (m2) return m2[1];
  // ?id={id} or &id={id}
  const m3 = s.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  if (m3) return m3[1];
  // Bare id
  if (/^[a-zA-Z0-9_-]{20,}$/.test(s)) return s;
  return null;
}

/** Build the Drive preview iframe URL for a file id. */
export function drivePreviewUrl(fileId: string): string {
  return `https://drive.google.com/file/d/${fileId}/preview`;
}

/** Same-origin video stream URL. Avoids Google Drive's preview iframe viewer limits. */
export function driveStreamUrl(fileId: string): string {
  return `/api/public/drive-video?fileId=${encodeURIComponent(fileId)}`;
}

function parseMin(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

function nowInfoForTrainee(schedule: ScheduleConfig | null, traineeCountry: string | null) {
  const sim = useTimeSim.getState();
  const c = traineeCountry ? countryByCode(traineeCountry) : null;
  const tz = c?.tz
    || (schedule?.trainee_country ? countryByCode(schedule.trainee_country)?.tz : null)
    || Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (sim.enabled && sim.date) {
    const [hh, mm] = (sim.time || "00:00").split(":").map(Number);
    return { curMin: (hh || 0) * 60 + (mm || 0), date: sim.date };
  }
  const now = getCurrentSystemTime();
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false,
  });
  const p = Object.fromEntries(fmt.formatToParts(now).map((x) => [x.type, x.value]));
  const h = Number(p.hour === "24" ? "0" : p.hour);
  const m = Number(p.minute);
  return { curMin: h * 60 + m, date: localDateStringInTz(now, tz) };
}

// Same as nowInfoForTrainee but sourced from a trusted server timestamp
// (ms since epoch). Bypasses the client's Date.now() so a wrong device clock
// cannot flip an on-time trainee to absent. Ignores the time simulator.
function nowInfoForTraineeFromServer(
  schedule: ScheduleConfig | null,
  traineeCountry: string | null,
  serverNowMs: number,
) {
  const c = traineeCountry ? countryByCode(traineeCountry) : null;
  const tz = c?.tz
    || (schedule?.trainee_country ? countryByCode(schedule.trainee_country)?.tz : null)
    || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const now = new Date(serverNowMs);
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false,
  });
  const p = Object.fromEntries(fmt.formatToParts(now).map((x) => [x.type, x.value]));
  const h = Number(p.hour === "24" ? "0" : p.hour);
  const m = Number(p.minute);
  return { curMin: h * 60 + m, date: localDateStringInTz(now, tz) };
}

export type AttendancePhase =
  | { phase: "before"; startsAt: string }
  | { phase: "ontime"; startsAt: string; endsAt: string }
  | { phase: "late"; endsAt: string }
  | { phase: "absent"; sinceMin: number }
  | { phase: "unscheduled" };

export function computeAttendancePhase(
  schedule: ScheduleConfig | null,
  day: number | null,
  traineeCountry: string | null,
  windows: AttendanceWindows,
): AttendancePhase {
  if (!schedule || !day) return { phase: "unscheduled" };
  const start = schedule.trainee_times?.[day];
  if (!start) return { phase: "unscheduled" };
  const { curMin, date } = nowInfoForTrainee(schedule, traineeCountry);
  if (schedule.start_date && date < schedule.start_date) return { phase: "before", startsAt: start };
  const startMin = parseMin(start);
  const onTimeEnd = startMin + (windows.onTimeMin || 60);
  const lateEnd = onTimeEnd + (windows.lateMin || 60);
  const fmt = (mins: number) => {
    const h = Math.floor(mins / 60) % 24;
    const m = mins % 60;
    const ap = h >= 12 ? "pm" : "am";
    const h12 = ((h + 11) % 12) + 1;
    return `${h12}:${String(m).padStart(2, "0")}${ap}`;
  };
  if (curMin < startMin) return { phase: "before", startsAt: fmt(startMin) };
  if (curMin < onTimeEnd) return { phase: "ontime", startsAt: fmt(startMin), endsAt: fmt(onTimeEnd) };
  if (curMin < lateEnd) return { phase: "late", endsAt: fmt(lateEnd) };
  return { phase: "absent", sinceMin: Math.max(0, curMin - lateEnd) };
}

// Server-authoritative variant. Same math, but reads "now" from the supplied
// server timestamp so a skewed device clock cannot change the phase.
export function computeAttendancePhaseFromServer(
  schedule: ScheduleConfig | null,
  day: number | null,
  traineeCountry: string | null,
  windows: AttendanceWindows,
  serverNowMs: number,
): AttendancePhase {
  if (!schedule || !day) return { phase: "unscheduled" };
  const start = schedule.trainee_times?.[day];
  if (!start) return { phase: "unscheduled" };
  const { curMin, date } = nowInfoForTraineeFromServer(schedule, traineeCountry, serverNowMs);
  if (schedule.start_date && date < schedule.start_date) return { phase: "before", startsAt: start };
  const startMin = parseMin(start);
  const onTimeEnd = startMin + (windows.onTimeMin || 60);
  const lateEnd = onTimeEnd + (windows.lateMin || 60);
  const fmt = (mins: number) => {
    const h = Math.floor(mins / 60) % 24;
    const m = mins % 60;
    const ap = h >= 12 ? "pm" : "am";
    const h12 = ((h + 11) % 12) + 1;
    return `${h12}:${String(m).padStart(2, "0")}${ap}`;
  };
  if (curMin < startMin) return { phase: "before", startsAt: fmt(startMin) };
  if (curMin < onTimeEnd) return { phase: "ontime", startsAt: fmt(startMin), endsAt: fmt(onTimeEnd) };
  if (curMin < lateEnd) return { phase: "late", endsAt: fmt(lateEnd) };
  return { phase: "absent", sinceMin: Math.max(0, curMin - lateEnd) };
}

export function todayDateForTrainee(schedule: ScheduleConfig | null, traineeCountry: string | null): string {
  return nowInfoForTrainee(schedule, traineeCountry).date;
}

// How many minutes have elapsed since the trainee's scheduled start time
// for `day`. Returns null when the day has no scheduled time. Negative
// values mean the start time is still in the future.
export function minutesSinceStart(
  schedule: ScheduleConfig | null,
  day: number | null,
  traineeCountry: string | null,
): number | null {
  if (!schedule || !day) return null;
  const start = schedule.trainee_times?.[day];
  if (!start) return null;
  const { curMin } = nowInfoForTrainee(schedule, traineeCountry);
  return curMin - parseMin(start);
}

export function todayDateForTraineeFromServer(
  schedule: ScheduleConfig | null,
  traineeCountry: string | null,
  serverNowMs: number,
): string {
  return nowInfoForTraineeFromServer(schedule, traineeCountry, serverNowMs).date;
}

export async function fetchAttendanceForDate(traineeId: string, date: string): Promise<AttendanceRow | null> {
  const ws = getWsId();
  const { data } = await supabase
    .from("attendance")
    .select("*")
    .eq("workspace_id", ws)
    .eq("trainee_id", traineeId)
    .eq("date", date)
    .maybeSingle();
  return (data as AttendanceRow) || null;
}

export async function recordAttendance(params: {
  traineeId: string;
  date: string;
  day: number | null;
  status: AttendanceStatus;
  reason?: string | null;
  meetingLink?: string | null;
}): Promise<AttendanceRow | null> {
  const ws = getWsId();
  // Snapshot the trainee's identity so the record survives future removal.
  let snap: { full_name: string | null; email: string | null; country: string | null } = {
    full_name: null, email: null, country: null,
  };
  try {
    const { data: tr } = await supabase
      .from("trainees")
      .select("full_name, claiming_email, country")
      .eq("id", params.traineeId)
      .maybeSingle();
    if (tr) snap = { full_name: (tr as any).full_name ?? null, email: (tr as any).claiming_email ?? null, country: (tr as any).country ?? null };
  } catch { /* non-fatal */ }
  // Fall back to the workspace's default trainee_country from Setup when the
  // trainee has no per-row override, so changing Setup applies everywhere.
  if (!snap.country) {
    try {
      const sched = await getSetting<ScheduleConfig>("schedule_config");
      if (sched?.trainee_country) snap.country = sched.trainee_country;
    } catch { /* non-fatal */ }
  }
  // Anchor the timestamp to the trainee's country tz so a spoofed 9:00 AM
  // reads back as 9:00 AM in that country regardless of the coach's browser tz.
  const traineeTz = snap.country ? countryByCode(snap.country)?.tz || null : null;
  const attemptedAt = getCurrentInstantInTz(traineeTz).toISOString();
  // Always log the attempt (every check-in), independent of the upserted daily row.
  try {
    await supabase.from("attendance_logs").insert({
      workspace_id: ws,
      trainee_id: params.traineeId,
      date: params.date,
      day_number: params.day,
      status: params.status,
      attempted_at: attemptedAt,
      meeting_link_used: params.meetingLink ?? null,
      reason: params.reason ?? null,
      snapshot_full_name: snap.full_name,
      snapshot_email: snap.email,
      snapshot_country: snap.country,
      event_type: "check_in",
      actor_type: "trainee",
      actor_id: params.traineeId,
      actor_name: snap.full_name,
      details: {
        status: params.status,
        meeting_link: params.meetingLink ?? null,
        reason: params.reason ?? null,
      },
    } as any);
  } catch { /* non-fatal */ }
  const { data } = await supabase
    .from("attendance")
    .upsert({
      workspace_id: ws,
      trainee_id: params.traineeId,
      date: params.date,
      day_number: params.day,
      status: params.status,
      checked_in_at: attemptedAt,
      reason: params.reason ?? null,
      meeting_link_used: params.meetingLink ?? null,
      snapshot_full_name: snap.full_name,
      snapshot_email: snap.email,
      snapshot_country: snap.country,
    } as any, { onConflict: "workspace_id,trainee_id,date" })
    .select("*")
    .maybeSingle();
  return (data as AttendanceRow) || null;
}

export async function updateAttendance(id: string, patch: Partial<Pick<AttendanceRow, "status" | "reason" | "coach_override">>): Promise<void> {
  // Preserve the original late/absent status + reason the first time a coach
  // reclassifies a record, so the historical entry (and the trainee's
  // submitted reason) never disappear from the LATE / ABSENT lists.
  const finalPatch: Record<string, any> = { ...patch };
  if (patch.status !== undefined) {
    const { data: current } = await supabase
      .from("attendance")
      .select("status, reason, original_status, original_reason")
      .eq("id", id)
      .maybeSingle();
    if (current && !current.original_status && current.status !== patch.status
        && (current.status === "late" || current.status === "absent")) {
      finalPatch.original_status = current.status;
      finalPatch.original_reason = current.reason ?? null;
    }
  }
  await supabase.from("attendance").update(finalPatch as any).eq("id", id);
}

// Record a "too early" attempt into attendance_logs without creating/updating
// the daily attendance row. Used when a trainee opens the app before their
// scheduled start time. The daily attendance record is only written once they
// actually check in during the on-time/late/absent window.
export async function logEarlyAttempt(params: {
  traineeId: string;
  date: string;
  day: number | null;
}): Promise<void> {
  const ws = getWsId();
  let snap: { full_name: string | null; email: string | null; country: string | null } = {
    full_name: null, email: null, country: null,
  };
  try {
    const { data: tr } = await supabase
      .from("trainees")
      .select("full_name, claiming_email, country")
      .eq("id", params.traineeId)
      .maybeSingle();
    if (tr) snap = { full_name: (tr as any).full_name ?? null, email: (tr as any).claiming_email ?? null, country: (tr as any).country ?? null };
  } catch { /* non-fatal */ }
  if (!snap.country) {
    try {
      const sched = await getSetting<ScheduleConfig>("schedule_config");
      if (sched?.trainee_country) snap.country = sched.trainee_country;
    } catch { /* non-fatal */ }
  }
  const traineeTz = snap.country ? countryByCode(snap.country)?.tz || null : null;
  const attemptedAt = getCurrentInstantInTz(traineeTz).toISOString();
  try {
    await supabase.from("attendance_logs").insert({
      workspace_id: ws,
      trainee_id: params.traineeId,
      date: params.date,
      day_number: params.day,
      status: "too_early" as any,
      attempted_at: attemptedAt,
      meeting_link_used: null,
      reason: null,
      snapshot_full_name: snap.full_name,
      snapshot_email: snap.email,
      snapshot_country: snap.country,
      event_type: "too_early",
      actor_type: "trainee",
      actor_id: params.traineeId,
      actor_name: snap.full_name,
    } as any);
  } catch { /* non-fatal */ }
}

export function formatCheckIn(iso: string | null, traineeCountry?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const c = traineeCountry ? countryByCode(traineeCountry) : null;
  const tz = c?.tz || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const label = d.toLocaleString([], {
    timeZone: tz,
    hour: "2-digit", minute: "2-digit", month: "short", day: "numeric",
  });
  const tzAbbr = new Intl.DateTimeFormat([], { timeZone: tz, timeZoneName: "short" })
    .formatToParts(d).find(p => p.type === "timeZoneName")?.value || "";
  return tzAbbr ? `${label} ${tzAbbr}` : label;
}