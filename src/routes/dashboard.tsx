import { createFileRoute, useNavigate } from "@tanstack/react-router";

import { StoredImage } from "@/components/StoredImage";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Copy, ExternalLink, Upload, X, Megaphone, Lock, LogOut, CalendarDays, UserCircle2, Check, AlertTriangle, Link as LinkIcon, Sparkles, Camera } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { clearTraineeWs, getCurrentSlug, getWsId, ROOT_WS_SLUG } from "@/lib/workspace";
import { tasksForDay, instructionsForTitle, countryByCode, type Task } from "@/lib/tasks";
import { computeTrainingDay, dayDateString } from "@/lib/time";
import { uploadImage } from "@/lib/uploads";

import { Lightbox } from "@/components/Lightbox";
import { ChatWidget, TRAINEE_CHAT_ENABLED_KEY } from "@/components/ChatWidget";
import { DosDontsModal } from "@/components/DosDontsModal";
import { OtherToolsModal } from "@/components/OtherToolsModal";
import { ThemeSwitcher } from "@/components/ThemeSwitcher";
import { useSetting, getSetting } from "@/lib/settings";
import { useHydrateManage, MANAGE_ANNOUNCEMENTS_KEY, type Announcement as AssignmentAnnouncement, type AnnChecklistBlock } from "@/lib/manage";
import { ScoreTable } from "@/components/ScoreTable";
import type { ScoreSnapshot } from "@/lib/scoreSnapshot";
import { checklistUnlockedNow, DEFAULT_SCHEDULE, type ScheduleConfig, logoutUnlockedNow, LOGOUT_ONLY_TASK_TITLES, formatLogoutWindow } from "@/lib/schedule";
import { useTimeSim } from "@/stores/timeSim";
import {
  DEFAULT_WINDOWS,
  MEETING_LINKS_KEY,
  DAY_VIDEOS_KEY,
  computeAttendancePhase,
  computeAttendancePhaseFromServer,
  fetchAttendanceForDate,
  formatCheckIn,
  recordAttendance,
  logEarlyAttempt,
  todayDateForTrainee,
  todayDateForTraineeFromServer,
  driveStreamUrl,
  extractDriveFileId,
  minutesSinceStart,
  type AttendanceRow,
  type MeetingLinks,
  type DayVideos,
} from "@/lib/attendance";
import { VideoWatchParty } from "@/components/VideoWatchParty";
import { getServerNowMs } from "@/lib/serverTime.functions";
import {
  PERSONAS,
  EMPTY_PERSONA_STATE,
  personaSettingKey,
  type PersonaState,
  MANAGE_ASSIGNMENTS_KEY,
  DEFAULT_ASSIGNMENTS,
  TU_PERSONA_ASSIGNMENT_ID,
  TU1_PERSONA_ASSIGNMENT_ID,
  TU2_PERSONA_ASSIGNMENT_ID,
  assignmentsSettingKey,
  ensureAssignmentChoiceIds,
  migrateLegacyPersona,
  getSlotPick,
  resolveAssignmentPickTitle,
  setSlotPick,
  type AssignmentDef,
  type AssignmentPicks,
  type AssignmentSlot,
} from "@/lib/personas";

type MistakeItem = { title: string; url: string | null; note?: string };
type Announcement = (ScoreSnapshot & { announced_at: string }) | null;

function normalizeMistakeImages(raw: any): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [k, v] of Object.entries(raw)) {
    if (Array.isArray(v)) out[k] = (v as any[]).filter((x) => typeof x === "string");
    else if (typeof v === "string" && v) out[k] = [v];
    else out[k] = [];
  }
  return out;
}


export const Route = createFileRoute("/dashboard")({
  head: () => ({ meta: [{ title: "My Tasks — CHECK LISTS" }] }),
  component: Dashboard,
});

type Trainee = {
  id: string;
  full_name: string;
  claiming_email?: string | null;
  source_id?: string | null;
  tu1_email: string | null;
  tu1_password: string | null;
  tu2_email: string | null;
  tu2_password: string | null;
};

type Submission = {
  task_index: number;
  day_number: number;
  tu1_checked: boolean;
  tu2_checked: boolean;
  login_checked: boolean;
  logout_checked: boolean;
  done_checked: boolean;
  screenshot_urls: string[];
};

export function Dashboard() {
  useHydrateManage();
  const [assignmentAnns] = useSetting<AssignmentAnnouncement[]>(MANAGE_ANNOUNCEMENTS_KEY, []);
  const navigate = useNavigate();
  const [trainee, setTrainee] = useState<Trainee | null>(null);
  const [day, setDay] = useState<number | null>(null);
  const [noSchedule, setNoSchedule] = useState(false);
  const [subs, setSubs] = useState<Record<number, Submission>>({});
  const [mistakesOpen, setMistakesOpen] = useState(false);
  const [mistakes, setMistakes] = useState<MistakeItem[] | null>(null);
  const [lightbox, setLightbox] = useState<string | null>(null);
  const [pastDay, setPastDay] = useState<number | null>(null);
  const [pastSubs, setPastSubs] = useState<Record<number, Submission>>({});
  const [pastMistakesOpen, setPastMistakesOpen] = useState(false);
  const [pastMistakes, setPastMistakes] = useState<MistakeItem[] | null>(null);
  // Days for which the coach has clicked "MARK EVALUATION DONE". Only those
  // days expose the MY MISTAKES button on the trainee side.
  const [finalizedDays, setFinalizedDays] = useState<Set<number>>(new Set());
  const [allMistakesOpen, setAllMistakesOpen] = useState(false);
  const [repeatedMistakesOpen, setRepeatedMistakesOpen] = useState(false);
  const [dosDontsOpen, setDosDontsOpen] = useState(false);
  const [otherToolsOpen, setOtherToolsOpen] = useState(false);
  const [announcement] = useSetting<Announcement>(
    day ? `announcement_day_${day}` : "announcement",
    null,
  );
  const [broadcastMsg] = useSetting<string>("broadcast_message", "");
  const [traineeChatEnabled] = useSetting<boolean>(TRAINEE_CHAT_ENABLED_KEY, true);
  const [schedule, , scheduleLoaded] = useSetting<ScheduleConfig>("schedule_config", DEFAULT_SCHEDULE);
  const [lockedDate] = useSetting<string | null>("checklist_locked_date", null);
  const [announcementOpen, setAnnouncementOpen] = useState(false);
  const [meetingWarn, setMeetingWarn] = useState(false);
  const [timesUpOpen, setTimesUpOpen] = useState(false);
  // Fixed policy — always 1h on-time + 1h late window; stored settings are ignored
  // so all trainees follow the same rule regardless of legacy values.
  const windows = DEFAULT_WINDOWS;
  const [meetingLinks] = useSetting<MeetingLinks>(MEETING_LINKS_KEY, {});
  
  const [dayVideos, , dayVideosLoaded] = useSetting<DayVideos>(DAY_VIDEOS_KEY, {});
  const [attendance, setAttendance] = useState<AttendanceRow | null>(null);
  const [attendanceLoaded, setAttendanceLoaded] = useState(false);
  const [attendanceOpen, setAttendanceOpen] = useState(false);
  const personaKey = trainee ? personaSettingKey(trainee.id) : "persona:__none";
  const [persona, setPersona, personaLoaded] = useSetting<PersonaState>(personaKey, EMPTY_PERSONA_STATE);
  // Generic assignments system
  const [assignments] = useSetting<AssignmentDef[]>(MANAGE_ASSIGNMENTS_KEY, DEFAULT_ASSIGNMENTS);
  const rawAssignments: AssignmentDef[] = ensureAssignmentChoiceIds(
    (Array.isArray(assignments) && assignments.length) ? assignments : DEFAULT_ASSIGNMENTS,
  ).list;
  // Only show assignments the admin has explicitly published. Legacy entries
  // without the flag default to published so nothing disappears silently.
  const assignmentList: AssignmentDef[] = rawAssignments.filter((a) => a.published !== false);
  const picksKey = trainee ? assignmentsSettingKey(trainee.id) : "assignments:__none";
  const [picks, setPicks, picksLoaded] = useSetting<AssignmentPicks>(picksKey, {});
  const [picker, setPicker] = useState<null | { assignment: AssignmentDef; slot: AssignmentSlot }>(null);
  const [choiceInfo, setChoiceInfo] = useState<null | { assignmentTitle: string; slotLabel: string; choiceTitle: string; choiceDescription: string }>(null);
  // Preset TU personas live in two separate assignments (tu1-persona /
  // tu2-persona). Fall back to the legacy single "tu-persona" id and to the
  // even-older PersonaState so previous picks keep displaying.
  const tu1PersonaAssignment =
    assignmentList.find((a) => a.id === TU1_PERSONA_ASSIGNMENT_ID) ??
    assignmentList.find((a) => a.id === TU_PERSONA_ASSIGNMENT_ID);
  const tu2PersonaAssignment =
    assignmentList.find((a) => a.id === TU2_PERSONA_ASSIGNMENT_ID) ??
    assignmentList.find((a) => a.id === TU_PERSONA_ASSIGNMENT_ID);
  // Resolve the currently picked persona title. Try, in order:
  //  1. The resolved assignment's actual id + its first slot (handles custom
  //     assignment ids created via Task Lists).
  //  2. The preset TU1/TU2 ids with slot "tu1"/"tu2".
  //  3. The legacy single-assignment id with slot "tu1"/"tu2".
  //  4. The oldest PersonaState fallback.
  const resolvePicked = (
    assignment: AssignmentDef | undefined,
    slotId: "tu1" | "tu2",
    presetId: string,
    legacyFallback: string | null,
  ): string | null => {
    if (assignment) {
      const slot =
        assignment.slots.find((s) => s.id === slotId) ??
        assignment.slots[0];
      if (slot) {
        const pick = getSlotPick(picks, assignment.id, slot.id);
        const resolved = resolveAssignmentPickTitle(assignment, pick);
        if (resolved) return resolved;
      }
    }
    return (
      getSlotPick(picks, presetId, slotId).value ??
      getSlotPick(picks, TU_PERSONA_ASSIGNMENT_ID, slotId).value ??
      legacyFallback
    );
  };
  const tu1PickedTitle = resolvePicked(tu1PersonaAssignment, "tu1", TU1_PERSONA_ASSIGNMENT_ID, persona.tu1);
  const tu2PickedTitle = resolvePicked(tu2PersonaAssignment, "tu2", TU2_PERSONA_ASSIGNMENT_ID, persona.tu2);
  const openChoiceInfo = (assignment: AssignmentDef, slot: AssignmentSlot, title: string | null) => {
    if (!title) return;
    const c = assignment.choices.find((x) => x.title === title);
    setChoiceInfo({
      assignmentTitle: assignment.title,
      slotLabel: slot.label,
      choiceTitle: title,
      choiceDescription: c?.description || "No description available.",
    });
  };
  const [, tick] = useState(0);
  useEffect(() => { const i = setInterval(() => tick((n) => n + 1), 60_000); return () => clearInterval(i); }, []);
  // Prefer the trainee's row country, then the current workspace schedule.
  // sessionStorage is only a last-resort fallback so stale login state cannot
  // make Nigerian trainees get classified with the old PH timezone.
  const traineeCountry =
    (trainee as any)?.country
    || schedule.trainee_country
    || (typeof window !== "undefined" ? sessionStorage.getItem("trainee_country") : null);
  const timeUnlocked = useMemo(
    () => (day ? checklistUnlockedNow(schedule, day, traineeCountry) : true),
    [schedule, day, traineeCountry],
  );
  // "TIME'S UP" day-lock removed — checklists follow the schedule only.
  void lockedDate;
  const coachLockedToday = false;

  const loginApproval = (attendance as any)?.login_screenshot_approval as string | null | undefined;
  const loginPending = !!(attendance as any)?.login_screenshot_pending_approval;
  const loginApproved = loginApproval === "approved";
  const loginDeclined = loginApproval === "declined";
  const loginDeclineNote = ((attendance as any)?.login_screenshot_decline_note as string | null | undefined) || null;
  const attendanceBlocks =
    !!attendance && attendance.status === "absent";
  // Button stays visible until the system has VERIFIED (approved) the
  // screenshot OR the trainee has escalated to the coach (pending review).
  // While pending, checklists unlock and the blinking upload button hides
  // until the coach either approves or declines. If the coach declines,
  // the button reappears (with the coach's note) so the trainee can upload
  // a fresh screenshot.
  const hasScreenshotOrCleared = loginApproved || loginPending;
  // Login screenshot flow was removed — checklists are no longer gated on it.
  const needsLoginScreenshot = false;
  const [screenshotOpen, setScreenshotOpen] = useState(false);
  const [meetingFirstOpen, setMeetingFirstOpen] = useState(false);
  const [tooLateOpen, setTooLateOpen] = useState(false);
  const [coachContactLink] = useSetting<string>("button_link_login_gc", "");


  // Checklists and the screenshot uploader are always available while the
  // trainee isn't coach-locked or explicitly absent. The old "attend the
  // meeting first" gate and the "must upload screenshot before checklists"
  // gate were removed at the coach's request.
  void timeUnlocked;
  // Checklists are gated behind the login screenshot upload — the upload
  // button itself remains available at all times (no meeting-first popup).
  const unlocked = !coachLockedToday && !attendanceBlocks && !needsLoginScreenshot;
  // Show the "You are marked absent" popup once per absent attendance row
  // per session. Trainee can dismiss it, but it reappears if they reload.
  const [absentPopupOpen, setAbsentPopupOpen] = useState(false);
  useEffect(() => {
    if (!attendance) return;
    if (attendance.status !== "absent") { setAbsentPopupOpen(false); return; }
    const key = `absent_popup_seen_${attendance.id}`;
    if (typeof window !== "undefined" && sessionStorage.getItem(key)) return;
    setAbsentPopupOpen(true);
  }, [attendance?.id, attendance?.status]);
  const isNoScreenshotAbsent = ((attendance as any)?.auto_absent_reason === "no_screenshot");
  const absentHeadline = isNoScreenshotAbsent
    ? "YOU ARE ALREADY RECORDED ABSENT"
    : "YOU ARE MARKED ABSENT";
  const absentReasonText = ((): string => {
    if (!attendance) return "";
    const a = attendance as any;
    if (a.auto_absent_reason === "no_screenshot") {
      return "YOU ARE ALREADY RECORDED ABSENT BECAUSE YOU DID NOT LOGIN ON TIME, NOT BECAUSE YOU ATTENDED THE MEETING DOESN'T MEAN YOU CAN WORK WHENEVER YOU JUST WANTED, WE FOLLOW A STRICT ATTENDACE SCHEDULE AND EVERYONE SHOULD FOLLOW, OR ELSE WE WILL REBATCH YOU";
    }
    if (!attendance.checked_in_at) {
      return "You did not check in on time.";
    }
    if (a.login_screenshot_approval === "declined") {
      return "Your coach marked you as absent after reviewing your login screenshot.";
    }
    if (a.coach_override === true) {
      return "Your coach marked you as absent.";
    }
    return "Your attendance was recorded as absent.";
  })();

  const today = day ? todayDateForTrainee(schedule, traineeCountry) : null;
  const phase = day ? computeAttendancePhase(schedule, day, traineeCountry, windows) : { phase: "unscheduled" as const };
  const meetingLink = day ? (meetingLinks?.[day] || "") : "";
  const hasVideoToday = !!(day && dayVideosLoaded && dayVideos?.[day]);
  // Once the trainee is past the "absent" cutoff (2h 30min after their
  // scheduled start time) the live video should disappear from their
  // screen — the day's session is effectively over.
  const minsSinceStart = minutesSinceStart(schedule, day, traineeCountry);
  const videoTimedOut = minsSinceStart !== null && minsSinceStart >= 150;
  const showTraineeVideo = hasVideoToday && !videoTimedOut;
  // On video days we skip the "attend the meeting first" popup entirely —
  // trainees land straight in the panel and watch the video at the top.
  const openLockPopup = () => {
    if (coachLockedToday) { setTimesUpOpen(true); return; }
    // Meeting-first gate removed — checklists and screenshot upload are
    // always accessible now.
  };

  // Login screenshot upload is only allowed once at least 1 hour has passed
  // since the day's scheduled start (i.e., after the meeting begins). If the
  // trainee taps the upload button earlier we show a "start after the
  // meeting" popup instead.
  // Only BLOCK when we can positively confirm we're still within the first
  // hour after start. If we don't know (schedule/day not yet loaded, or no
  // start time configured), let the trainee through instead of falsely
  // popping "you can only start the task after the meeting".
  const canUploadLoginScreenshot = minsSinceStart === null || minsSinceStart >= 60;
  const tryOpenScreenshot = () => {
    if (!canUploadLoginScreenshot) { setMeetingFirstOpen(true); return; }
    setScreenshotOpen(true);
  };


  const goToTraineeLogin = () => {
    const slug = getCurrentSlug();
    sessionStorage.removeItem("trainee_id");
    sessionStorage.removeItem("trainee_country");
    if (slug && slug !== ROOT_WS_SLUG) {
      navigate({ to: "/w/$slug" as any, params: { slug } as any });
      return;
    }
    clearTraineeWs();
    navigate({ to: "/" });
  };

  useEffect(() => {
    if (!scheduleLoaded) return;
    const id = sessionStorage.getItem("trainee_id");
    const country = sessionStorage.getItem("trainee_country");
    if (!id) {
      goToTraineeLogin();
      return;
    }
    (async () => {
      const activeWs = getWsId();
      const { data } = await supabase
        .from("trainees")
        .select("*")
        .eq("workspace_id", activeWs)
        .eq("id", id)
        .maybeSingle();
      if (!data) {
        goToTraineeLogin();
        return;
      }
      // Cache/confirm workspace id from the trainee row so all subsequent queries stay scoped
      // to the coach link that logged this trainee in.
      if (data && (data as any).workspace_id) {
        sessionStorage.setItem("trainee_workspace_id", (data as any).workspace_id);
      }
      if ((data as any).country) sessionStorage.setItem("trainee_country", (data as any).country);
      setTrainee(data as Trainee);
      const sched = await supabase.from("training_schedule").select("start_date").eq("workspace_id", getWsId()).order("created_at", { ascending: false }).limit(1).maybeSingle();
      // Fallback: also honor the schedule_config.start_date saved from the Schedule tab.
      const savedSchedule = (sched.data as any) || null;
      const startDate = savedSchedule?.start_date ?? schedule.start_date ?? null;
      const d = computeTrainingDay(startDate, (data as any).country || country || savedSchedule?.trainee_country || schedule.trainee_country);
      if (d === null) setNoSchedule(true);
      setDay(d);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigate, scheduleLoaded, schedule.start_date, schedule.trainee_country]);

  useEffect(() => {
    if (!trainee || !day) return;
    (async () => {
      const { data } = await supabase
        .from("task_submissions")
        .select("*")
        .eq("workspace_id", getWsId())
        .eq("trainee_id", trainee.id)
        .eq("day_number", day);
      const map: Record<number, Submission> = {};
      (data || []).forEach((s: any) => (map[s.task_index] = s));
      setSubs(map);
    })();
  }, [trainee, day]);

  // Load today's attendance + realtime updates.
  useEffect(() => {
    if (!trainee || !today || !scheduleLoaded) return;
    let alive = true;
    setAttendanceLoaded(false);
    (async () => {
      const row = await fetchAttendanceForDate(trainee.id, today);
      if (!alive) return;
      setAttendance(row);
      setAttendanceLoaded(true);
      // Show attendance card when there's no record yet for today.
      if (!row) setAttendanceOpen(true);
    })();
    const ws = getWsId();
    const ch = supabase
      .channel(`attendance:${ws}:${trainee.id}:${today}:${Math.random().toString(36).slice(2)}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "attendance", filter: `trainee_id=eq.${trainee.id}` },
        (payload: any) => {
          const row = (payload.new || payload.old) as AttendanceRow | null;
          if (!row || row.date !== today || row.workspace_id !== ws) return;
          if (payload.eventType === "DELETE") setAttendance(null);
          else setAttendance(row);
        },
      )
      .subscribe();
    return () => { alive = false; supabase.removeChannel(ch); };
  }, [trainee?.id, today, scheduleLoaded]);

  // Any interaction on the dashboard (checking a task, opening the chat
  // bubble, clicking a send/Telegram button, etc.) promotes the trainee's
  // attendance to PRESENT. Trainees no longer upload login screenshots, so
  // an in-panel action is the signal that they actually showed up.
  useEffect(() => {
    if (!attendance) return;
    if (attendance.status !== "present" && attendance.status !== "late") return;
    if ((attendance as any).login_screenshot_approval === "approved") return;
    let done = false;
    const promote = async () => {
      if (done) return;
      done = true;
      try {
        const { data } = await supabase
          .from("attendance")
          .update({
            login_screenshot_approval: "approved",
            login_screenshot_pending_approval: false,
          } as any)
          .eq("id", attendance.id)
          .select("*")
          .maybeSingle();
        if (data) setAttendance(data as AttendanceRow);
      } catch { /* non-fatal */ }
    };
    const handler = () => { void promote(); cleanup(); };
    const cleanup = () => {
      window.removeEventListener("pointerdown", handler, true);
      window.removeEventListener("keydown", handler, true);
    };
    window.addEventListener("pointerdown", handler, true);
    window.addEventListener("keydown", handler, true);
    return cleanup;
  }, [attendance?.id, attendance?.status, (attendance as any)?.login_screenshot_approval]);


  const tasks = useMemo(() => (day ? tasksForDay(day) : []), [day]);

  // Load + subscribe to finalized evaluations so MY MISTAKES only appears
  // after the coach clicks "MARK EVALUATION DONE" for that day.
  useEffect(() => {
    if (!trainee) return;
    let alive = true;
    const ws = getWsId();
    const load = async () => {
      const { data } = await supabase
        .from("admin_evaluations")
        .select("day_number, finalized_at")
        .eq("workspace_id", ws)
        .eq("trainee_id", trainee.id);
      if (!alive) return;
      const s = new Set<number>();
      (data || []).forEach((r: any) => { if (r.finalized_at) s.add(Number(r.day_number)); });
      setFinalizedDays(s);
    };
    load();
    const ch = supabase
      .channel(`eval-final:${ws}:${trainee.id}:${Math.random().toString(36).slice(2)}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "admin_evaluations", filter: `trainee_id=eq.${trainee.id}` },
        () => { load(); },
      )
      .subscribe();
    return () => { alive = false; supabase.removeChannel(ch); };
  }, [trainee?.id]);

  // Migrate legacy persona picks into the new assignments shape (once).
  const migratedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!trainee) return;
    if (!personaLoaded || !picksLoaded) return;
    if (migratedRef.current === trainee.id) return;
    migratedRef.current = trainee.id;
    const next = migrateLegacyPersona(persona, picks || {});
    if (next !== picks) {
      setPicks(next);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trainee?.id, personaLoaded, picksLoaded]);

  // Auto-pick: for each assignment whose window has ended, fill any empty
  // slot with a random choice (respecting uniquePerSlot). Once chosen,
  // permanent. Guarded by a ref so it runs at most once per trainee.
  const autoPickedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!trainee || !day) return;
    if (!picksLoaded) return;
    if (autoPickedRef.current === trainee.id) return;
    autoPickedRef.current = trainee.id;
    (async () => {
      const latest = (await getSetting<AssignmentPicks>(picksKey)) || picks || {};
      let working: AssignmentPicks = latest;
      let changed = false;
      for (const a of assignmentList) {
        if (day <= a.endDay) continue;
        const used = new Set<string>();
        for (const s of a.slots) {
          const v = getSlotPick(working, a.id, s.id).value;
          if (v) used.add(v);
        }
        for (const s of a.slots) {
          const cur = getSlotPick(working, a.id, s.id).value;
          if (cur) continue;
          const pool = a.choices.filter((c) => !(a.uniquePerSlot && used.has(c.title)));
          if (!pool.length) continue;
          const pick = pool[Math.floor(Math.random() * pool.length)].title;
          used.add(pick);
          working = setSlotPick(working, a.id, s.id, { value: pick, changes: 0 });
          changed = true;
        }
      }
      if (changed) {
        // Race guard: re-read before writing so a duplicate tab that just
        // filled a slot wins and we don't overwrite it with a fresh random.
        const nowLatest = (await getSetting<AssignmentPicks>(picksKey)) || {};
        for (const a of assignmentList) {
          for (const s of a.slots) {
            const other = getSlotPick(nowLatest, a.id, s.id).value;
            if (other) working = setSlotPick(working, a.id, s.id, { value: other, changes: 0 });
          }
        }
        await setPicks(working);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trainee?.id, day, picksLoaded]);

  const save = async (taskIndex: number, patch: Partial<Submission>) => {
    if (!trainee || !day) return;
    if (!unlocked) {
      if (attendanceBlocks) { setTooLateOpen(true); return; }
      if (needsLoginScreenshot) tryOpenScreenshot();
      else openLockPopup();
      return;
    }
    const cur = subs[taskIndex] || {
      task_index: taskIndex,
      day_number: day,
      tu1_checked: false,
      tu2_checked: false,
      login_checked: false,
      logout_checked: false,
      done_checked: false,
      screenshot_urls: [],
    };
    const next = { ...cur, ...patch };
    setSubs((s) => ({ ...s, [taskIndex]: next }));
    await supabase
      .from("task_submissions")
      .upsert(
        { workspace_id: getWsId(), trainee_id: trainee.id, day_number: day, task_index: taskIndex, ...patch, submitted_at: new Date().toISOString() },
        { onConflict: "workspace_id,trainee_id,day_number,task_index" },
      );
  };

  const openMistakes = async () => {
    setMistakesOpen(true);
    if (!trainee || !day) return;
    // Only show the CURRENT day's mistakes (corrections + photos),
    // and include items checked by the coach even with no photo attached.
    const { data } = await supabase
      .from("admin_evaluations")
      .select("corrections, mistake_images")
      .eq("workspace_id", getWsId())
      .eq("trainee_id", trainee.id)
      .eq("day_number", day);
    const items: MistakeItem[] = [];
    (data || []).forEach((row: any) => {
      const imgs = normalizeMistakeImages(row.mistake_images);
      const corr: string[] = Array.isArray(row.corrections) ? row.corrections : [];
      // Pull custom correction title (if any) and surface it.
      const customTitle = imgs["__custom_correction_title__"]?.[0];
      delete imgs["__custom_correction_title__"];
      const notesByTitle: Record<string, string> = {};
      Object.entries(imgs).forEach(([k, arr]) => {
        if (k.endsWith("__note") && arr[0]) notesByTitle[k.slice(0, -"__note".length)] = arr[0];
      });
      if (notesByTitle["__custom_correction__"] && customTitle) {
        notesByTitle[customTitle] = notesByTitle[customTitle]
          ? `${notesByTitle[customTitle]}\n${notesByTitle["__custom_correction__"]}`
          : notesByTitle["__custom_correction__"];
        delete notesByTitle["__custom_correction__"];
      }
      // Each marked correction → at least one record (even if no image).
      corr.forEach((title) => {
        const urls = imgs[title] || [];
        if (urls.length === 0) items.push({ title, url: null });
        else urls.forEach((u) => items.push({ title, url: u }));
      });
      // Stray image-only entries that aren't on the corrections list.
      Object.entries(imgs).forEach(([title, urls]) => {
        if (corr.includes(title)) return;
        if (title.endsWith("__note")) return; // legacy
        if (title === "__custom_correction__" && customTitle) {
          urls.forEach((u) => items.push({ title: customTitle, url: u }));
          return;
        }
        urls.forEach((u) => items.push({ title, url: u }));
      });
      if (customTitle && !imgs["__custom_correction__"] && !corr.includes(customTitle)) {
        items.push({ title: customTitle, url: null });
      }
      items.forEach((it) => { if (notesByTitle[it.title]) it.note = notesByTitle[it.title]; });
    });
    setMistakes(items);
  };

  const openPastDay = async (d: number) => {
    if (!trainee) return;
    setPastDay(d);
    setPastSubs({});
    setPastMistakesOpen(false);
    setPastMistakes(null);
    const { data } = await supabase
      .from("task_submissions")
      .select("*")
      .eq("workspace_id", getWsId())
      .eq("trainee_id", trainee.id)
      .eq("day_number", d);
    const map: Record<number, Submission> = {};
    (data || []).forEach((s: any) => (map[s.task_index] = s));
    setPastSubs(map);
  };

  const openPastMistakes = async () => {
    setPastMistakesOpen(true);
    if (!trainee || pastDay === null) return;
    const { data } = await supabase
      .from("admin_evaluations")
      .select("corrections, mistake_images")
      .eq("workspace_id", getWsId())
      .eq("trainee_id", trainee.id)
      .eq("day_number", pastDay);
    const items: MistakeItem[] = [];
    (data || []).forEach((row: any) => {
      const imgs = normalizeMistakeImages(row.mistake_images);
      const corr: string[] = Array.isArray(row.corrections) ? row.corrections : [];
      const customTitle = imgs["__custom_correction_title__"]?.[0];
      delete imgs["__custom_correction_title__"];
      const notesByTitle: Record<string, string> = {};
      Object.entries(imgs).forEach(([k, arr]) => {
        if (k.endsWith("__note") && arr[0]) notesByTitle[k.slice(0, -"__note".length)] = arr[0];
      });
      if (notesByTitle["__custom_correction__"] && customTitle) {
        notesByTitle[customTitle] = notesByTitle[customTitle]
          ? `${notesByTitle[customTitle]}\n${notesByTitle["__custom_correction__"]}`
          : notesByTitle["__custom_correction__"];
        delete notesByTitle["__custom_correction__"];
      }
      corr.forEach((title) => {
        const urls = imgs[title] || [];
        if (urls.length === 0) items.push({ title, url: null });
        else urls.forEach((u) => items.push({ title, url: u }));
      });
      Object.entries(imgs).forEach(([title, urls]) => {
        if (corr.includes(title)) return;
        if (title.endsWith("__note")) return;
        if (title === "__custom_correction__" && customTitle) {
          urls.forEach((u) => items.push({ title: customTitle, url: u }));
          return;
        }
        urls.forEach((u) => items.push({ title, url: u }));
      });
      if (customTitle && !imgs["__custom_correction__"] && !corr.includes(customTitle)) {
        items.push({ title: customTitle, url: null });
      }
      items.forEach((it) => { if (notesByTitle[it.title]) it.note = notesByTitle[it.title]; });
    });
    setPastMistakes(items);
  };

  if (!trainee || !scheduleLoaded) return <div className="p-8 text-center">Loading…</div>;
  if (!day) {
    return (
      <div className="min-h-screen flex items-center justify-center p-8">
        <div className="max-w-md text-center space-y-4">
          <h1 className="text-2xl font-bold">Training hasn't started yet</h1>
          <p className="text-sm text-muted-foreground">
            {noSchedule
              ? "Your admin hasn't set a training start date yet. Please check back later."
              : "Your training day couldn't be determined. Please contact your admin."}
          </p>
          <button
            onClick={goToTraineeLogin}
            className="rounded border px-4 py-2 text-sm"
          >
            Back to login
          </button>
        </div>
      </div>
    );
  }

  if (attendanceLoaded && !dayVideosLoaded) {
    return <div className="p-8 text-center">Loading…</div>;
  }

  // Attendance gate — show a dedicated screen until trainee checks in for today.
  if (attendanceLoaded && !attendance && attendanceOpen) {
    return (
      <AttendanceGate
        phase={phase}
        meetingLink={meetingLink}
        isVideoDay={hasVideoToday}
        traineeId={trainee.id}
        finalizedDays={finalizedDays}
        onEarly={async () => {
          try { await logEarlyAttempt({ traineeId: trainee.id, date: today!, day }); } catch { /* ignore */ }
        }}
        yesterdayAvailable={!!day && day > 1}
        loadYesterday={async () => {
          const d = (day ?? 1) - 1;
          let snapshot: ScoreSnapshot | null = null;
          try {
            const ann = await getSetting<Announcement>(`announcement_day_${d}`);
            if (ann) snapshot = ann as ScoreSnapshot;
          } catch { /* ignore */ }
          const items: MistakeItem[] = [];
          try {
            const { data } = await supabase
              .from("admin_evaluations")
              .select("corrections, mistake_images")
              .eq("workspace_id", getWsId())
              .eq("trainee_id", trainee.id)
              .eq("day_number", d);
            (data || []).forEach((row: any) => {
              const imgs = normalizeMistakeImages(row.mistake_images);
              const corr: string[] = Array.isArray(row.corrections) ? row.corrections : [];
              const customTitle = imgs["__custom_correction_title__"]?.[0];
              delete imgs["__custom_correction_title__"];
              const notesByTitle: Record<string, string> = {};
              Object.entries(imgs).forEach(([k, arr]) => {
                if (k.endsWith("__note") && arr[0]) notesByTitle[k.slice(0, -"__note".length)] = arr[0];
              });
              if (notesByTitle["__custom_correction__"] && customTitle) {
                notesByTitle[customTitle] = notesByTitle[customTitle]
                  ? `${notesByTitle[customTitle]}\n${notesByTitle["__custom_correction__"]}`
                  : notesByTitle["__custom_correction__"];
                delete notesByTitle["__custom_correction__"];
              }
              corr.forEach((title) => {
                const urls = imgs[title] || [];
                if (urls.length === 0) items.push({ title, url: null });
                else urls.forEach((u) => items.push({ title, url: u }));
              });
              Object.entries(imgs).forEach(([title, urls]) => {
                if (corr.includes(title)) return;
                if (title.endsWith("__note")) return;
                if (title === "__custom_correction__" && customTitle) {
                  urls.forEach((u) => items.push({ title: customTitle, url: u }));
                  return;
                }
                urls.forEach((u) => items.push({ title, url: u }));
              });
              if (customTitle && !imgs["__custom_correction__"] && !corr.includes(customTitle)) {
                items.push({ title: customTitle, url: null });
              }
              items.forEach((it) => { if (notesByTitle[it.title]) it.note = notesByTitle[it.title]; });
            });
          } catch { /* ignore */ }
          return { day: d, snapshot, mistakes: items, finalized: finalizedDays.has(d) };
        }}
        onSubmit={async (status, reason) => {
          // Trust the server clock so a wrong device clock/timezone can't
          // mark an on-time trainee absent (or an absent one on-time).
          let authoritativeStatus = status;
          let authoritativeDate = today!;
          try {
            const sim = useTimeSim.getState();
            if (!(sim.enabled && sim.date)) {
              const { nowMs } = await getServerNowMs();
              const serverPhase = computeAttendancePhaseFromServer(
                schedule, day, traineeCountry, windows, nowMs,
              );
              if (serverPhase.phase === "ontime") authoritativeStatus = "present";
              else if (serverPhase.phase === "late") authoritativeStatus = "late";
              else if (serverPhase.phase === "absent") authoritativeStatus = "absent";
              // "before" / "unscheduled": keep client status (edge case)
              const serverDate = todayDateForTraineeFromServer(schedule, traineeCountry, nowMs);
              if (serverDate) authoritativeDate = serverDate;
            }
          } catch { /* fall back to client-decided status on network error */ }
          const row = await recordAttendance({
            traineeId: trainee.id,
            date: authoritativeDate,
            day,
            status: authoritativeStatus,
            reason: reason || null,
            meetingLink: hasVideoToday ? null : meetingLink || null,
          });
          let finalRow = row;
          // When a super-late trainee submits an explanation, queue the row
          // for coach approval so it appears in the Approval tab. The coach
          // can then edit them to on-time/late instead of leaving them absent.
          if (row && authoritativeStatus === "absent" && (reason || "").trim().length > 0) {
            try {
              const { data: upd } = await supabase
                .from("attendance")
                .update({
                  login_screenshot_pending_approval: true,
                  login_screenshot_approval: null,
                } as any)
                .eq("id", row.id)
                .select("*")
                .maybeSingle();
              if (upd) finalRow = upd as AttendanceRow;
            } catch { /* non-fatal */ }
          }
          if (finalRow) setAttendance(finalRow);
          setAttendanceOpen(false);
          // Always let the trainee reach the meeting — even if the system marked
          // them absent, they should be able to join if the meeting is still live.
          if (!hasVideoToday && meetingLink) window.open(meetingLink, "_blank", "noopener,noreferrer");
        }}
        onLogout={goToTraineeLogin}
      />
    );
  }

  // Absent trainees still enter the dashboard — check-marking is gated by a popup in save().


  return (
    <div className="min-h-screen app-bg p-4 md:p-8 pb-40 md:pb-48">
      <div className="mx-auto max-w-4xl space-y-4">
        {showTraineeVideo && (
          <VideoWatchParty
            videoUrl={dayVideos[day]}
            day={day}
            authorName={trainee.full_name}
            authorRole="trainee"
            mode="trainee"
          />
        )}
        <div className="sticky top-0 z-30 -mx-4 md:-mx-8 px-3 md:px-8 pt-2 pb-2 sm:pt-4 sm:pb-3 backdrop-blur-xl bg-white/55 border-b border-white/60 shadow-[0_8px_24px_-16px_oklch(0.30_0.10_255_/_0.35)] space-y-2 sm:space-y-4">
        {attendance && (
          <AttendanceBanner
            attendance={attendance}
            meetingLink={meetingLink}
            videoUrl={day ? dayVideos?.[day] || "" : ""}
            absentBlocks={attendanceBlocks}
            traineeCountry={traineeCountry}
          />
        )}

        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0 flex items-center gap-2.5">
            <UserCircle2 className="h-8 w-8 shrink-0 text-primary" />
            <div className="min-w-0">
              <h1 className="text-xl md:text-2xl font-extrabold truncate leading-tight">
                <span className="bg-clip-text text-transparent bg-[image:var(--gradient-ink)]">{trainee.full_name}</span>
              </h1>
              <p className="text-[11px] font-mono text-muted-foreground truncate leading-tight">
                {(trainee as any).claiming_email || ""}
                {(trainee as any).source_id ? <span className="ml-2 opacity-70">· ID {(trainee as any).source_id}</span> : null}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <ThemeSwitcher />
            <div className="glass-chip rounded-lg px-2.5 py-1 inline-flex items-center gap-1.5">
              <CalendarDays className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="text-[10px] uppercase tracking-wider text-muted-foreground">Day</span>
              <span className="text-base font-extrabold leading-none bg-clip-text text-transparent bg-[image:var(--gradient-primary)]">{day}</span>
            </div>
            {day > 1 && (
              <select
                value=""
                onChange={(e) => e.target.value && openPastDay(Number(e.target.value))}
                className="glass-chip rounded-lg px-2 py-1 text-xs"
                title="View previous day"
              >
                <option value="">Previous…</option>
                {Array.from({ length: day - 1 }, (_, i) => i + 1).map((d) => (
                  <option key={d} value={d}>Day {d}</option>
                ))}
              </select>
            )}
            <button
              onClick={goToTraineeLogin}
              className="btn-glossy-ink rounded-lg px-2.5 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5"
              title="Logout"
            >
              <LogOut className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </div>

        <div className={`grid gap-2 sm:gap-3 ${day >= 3 ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1"}`}>
          <CredBox
            title="TU1 LOGIN"
            email={trainee.tu1_email}
            password={trainee.tu1_password}
            persona={tu1PickedTitle}
            loginUrl="https://talkytimes.com"
            loginLabel="Log in your TU1 on talkytimes.com"
            onPersonaClick={() => {
              if (!tu1PersonaAssignment || !tu1PickedTitle) return;
              const slot = tu1PersonaAssignment.slots.find((s) => s.id === "tu1") ?? tu1PersonaAssignment.slots[0];
              openChoiceInfo(tu1PersonaAssignment, slot, tu1PickedTitle);
            }}
          />
          {day >= 3 && (
            <CredBox
              title="TU2 LOGIN"
              email={trainee.tu2_email}
              password={trainee.tu2_password}
              persona={tu2PickedTitle}
              loginUrl="https://talkytimes.com"
              loginLabel="Log in TU2 on talkytimes.com incognito"
              loginIncognito
              onPersonaClick={() => {
                if (!tu2PersonaAssignment || !tu2PickedTitle) return;
                const slot = tu2PersonaAssignment.slots.find((s) => s.id === "tu2") ?? tu2PersonaAssignment.slots[0];
                openChoiceInfo(tu2PersonaAssignment, slot, tu2PickedTitle);
              }}
            />
          )}
        </div>
        </div>

        {trainee && day && (
          <AnnChecklists
            traineeId={trainee.id}
            day={day}
            anns={assignmentAnns || []}
          />
        )}
        <LoginGcButton />

        {useTimeSim.getState().enabled && attendance && hasScreenshotOrCleared && (
          <button
            type="button"
            onClick={async () => {
              if (!attendance) return;
              await supabase
                .from("attendance")
                .update({
                  login_screenshot_url: null,
                  login_screenshot_pending_approval: false,
                  login_screenshot_approval: null,
                  login_screenshot_detected_email: null,
                } as any)
                .eq("id", attendance.id);
              try {
                const { logEvent } = await import("@/lib/attendance");
                await logEvent({
                  traineeId: attendance.trainee_id,
                  date: attendance.date,
                  day: attendance.day_number ?? null,
                  eventType: "screenshot_reset",
                  actorType: "trainee",
                  actorId: attendance.trainee_id,
                  actorName: (attendance as any).snapshot_full_name || trainee?.full_name || null,
                  snapshot: {
                    full_name: (attendance as any).snapshot_full_name,
                    email: (attendance as any).snapshot_email,
                    country: (attendance as any).snapshot_country,
                  },
                  details: { source: "time_sim_reset" },
                });
              } catch { /* non-fatal */ }
              setAttendance((prev) => prev ? ({
                ...prev,
                login_screenshot_url: null,
                login_screenshot_pending_approval: false,
                login_screenshot_approval: null,
                login_screenshot_detected_email: null,
              } as any) : prev);
            }}
            className="w-full rounded-md border border-dashed border-amber-500 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
          >
            [Time Sim] Reset login screenshot for this day (re-test)
          </button>
        )}
        {day === 3 && (
          <p className="text-xs text-destructive">
            You have to login both accounts at the same time, not one by one. use incognito or another browser for your
            TU2 account. tasks should be applied to both TU account. otherwise you will get a zero score.
          </p>
        )}

        <div className="flex flex-wrap gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => setDosDontsOpen(true)}
            className="glass-chip rounded-lg px-2 py-1 sm:px-3 sm:py-2 text-xs sm:text-sm inline-flex items-center gap-1.5 hover:ring-glow transition"
          >
            <Sparkles className="h-3.5 w-3.5 text-primary" /> Do's & Don't's
          </button>
          <button
            type="button"
            onClick={() => setOtherToolsOpen(true)}
            className="glass-chip rounded-lg px-2 py-1 sm:px-3 sm:py-2 text-xs sm:text-sm inline-flex items-center gap-1.5 hover:ring-glow transition"
          >
            <LinkIcon className="h-3.5 w-3.5 text-primary" /> Other tools
          </button>
          <button
            type="button"
            onClick={() => setAllMistakesOpen(true)}
            className="glass-chip rounded-lg px-2 py-1 sm:px-3 sm:py-2 text-xs sm:text-sm inline-flex items-center gap-1.5 hover:ring-glow transition text-red-700 border-red-300"
          >
            <AlertTriangle className="h-3.5 w-3.5" /> All mistakes
          </button>
          <button
            type="button"
            onClick={() => setRepeatedMistakesOpen(true)}
            className="glass-chip rounded-lg px-2 py-1 sm:px-3 sm:py-2 text-xs sm:text-sm inline-flex items-center gap-1.5 hover:ring-glow transition text-red-700 border-red-300"
          >
            <AlertTriangle className="h-3.5 w-3.5" /> Repeated mistakes
          </button>
        </div>


        {announcement && (
          <div className="theme-invariant rounded-lg border-2 border-blue-600 bg-blue-50 p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="inline-flex items-center gap-2 text-sm font-bold text-blue-800">
                <Megaphone className="h-4 w-4" /> Coach announcement — Day {announcement.day} evaluation score
              </p>
              <button onClick={() => setAnnouncementOpen((o) => !o)} className="rounded border bg-white px-2 py-1 text-xs">
                {announcementOpen ? "Hide" : "View score table"}
              </button>
            </div>
          </div>
        )}

        {broadcastMsg && broadcastMsg.trim() && (
          <div className="theme-invariant rounded-lg border-2 border-amber-500 bg-amber-50 p-3">
            <div className="flex items-start gap-2">
              <Megaphone className="h-4 w-4 mt-0.5 text-amber-700 shrink-0" />
              <div className="flex-1">
                <p className="text-xs font-bold text-amber-800 uppercase tracking-wide mb-1">Coach announcement</p>
                <p className="text-sm text-amber-900 whitespace-pre-wrap">{broadcastMsg}</p>
              </div>
            </div>
          </div>
        )}

        {announcement && announcementOpen && (
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
            onClick={() => setAnnouncementOpen(false)}
          >
            <div
              className="theme-invariant relative w-full max-w-6xl max-h-[90vh] flex flex-col rounded-2xl border border-white/60 bg-white shadow-2xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2 px-4 py-3 border-b bg-blue-50">
                <p className="inline-flex items-center gap-2 text-sm font-bold text-blue-800">
                  <Megaphone className="h-4 w-4" /> Day {announcement.day} evaluation score
                </p>
                <button
                  onClick={() => setAnnouncementOpen(false)}
                  className="rounded-md border bg-white px-2 py-1 text-xs inline-flex items-center gap-1 hover:bg-slate-50"
                >
                  <X className="h-3.5 w-3.5" /> Close
                </button>
              </div>
              <div className="flex-1 overflow-auto p-3">
                <ScoreTable snapshot={announcement} height="78vh" />
              </div>
            </div>
          </div>
        )}

        {(assignmentAnns || []).map((a) => {
          const annDays = [a.day, ...((a.visibleDays || []).filter((d) => d !== a.day))];
          const onAnnDay = annDays.includes(day!);
          const visibleBlocks = (a.blocks || []).filter((b) => {
            if (b.type === "checklist") return false;
            const vd = (b as any).visibleDays as number[] | undefined;
            if (vd && vd.length > 0) return vd.includes(day!);
            return onAnnDay;
          });
          if (!onAnnDay && visibleBlocks.length === 0) return null;
          return (
            <div key={a.id} className="rounded-lg border-2 border-amber-500 bg-amber-50 p-3">
              <p className="inline-flex items-center gap-2 text-sm font-bold text-amber-800">
                <Megaphone className="h-4 w-4" /> Assignment — Day {day}: {a.title}
              </p>
              {onAnnDay && a.instruction && (
                <p className="mt-2 whitespace-pre-wrap text-sm text-amber-900">{a.instruction}</p>
              )}
              {visibleBlocks.map((b) => (
                <div key={b.id} className="mt-2 text-sm text-amber-900">
                  {b.type === "text" && <p className="whitespace-pre-wrap">{b.text}</p>}
                  {b.type === "list" && (
                    <ul className="list-disc pl-5 space-y-0.5">
                      {b.items.filter((x) => x.trim()).map((x, i) => <li key={i}>{x}</li>)}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          );
        })}


        {assignmentList.map((a) => {
          if (!day) return null;
          // Guard: if startDay/endDay are missing/invalid, don't show the card on
          // arbitrary days (previously undefined would fall through and render on
          // every day). Require valid numeric bounds.
          const start = Number(a.startDay);
          const end = Number(a.endDay);
          if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
          if (day < start || day > end) return null;
          return a.slots.map((s) => {
            const cur = getSlotPick(picks, a.id, s.id);
            const currentTitle = resolveAssignmentPickTitle(a, cur);
            if (cur.value && cur.changes >= a.maxChanges) return null;
            return (
              <AssignmentCard
                key={`${a.id}:${s.id}`}
                assignment={a}
                slot={s}
                current={currentTitle}
                changes={cur.changes}
                onChoose={() => setPicker({ assignment: a, slot: s })}
              />
            );
          });
        })}

        {!unlocked && (
          <button
            onClick={() => (needsLoginScreenshot ? tryOpenScreenshot() : openLockPopup())}
            className="w-full glass-panel px-4 py-3 text-sm font-semibold text-destructive inline-flex items-center justify-center gap-2 ring-1 ring-destructive/30"
          >
            <Lock className="h-4 w-4" />
            {needsLoginScreenshot
              ? "Checklist locked — upload your login screenshot first"
              : "Checklist locked — tap for info"}
          </button>
        )}

        {attendance?.status === "late" && (
          <div className="w-full rounded-lg border-2 border-amber-500 bg-amber-50 px-4 py-3 text-center text-sm font-extrabold uppercase tracking-wide text-amber-900 shadow-md">
            ⚠️ DO NOT BE LATE AGAIN NEXT TIME, OR YOU WILL BE REMOVED
          </div>
        )}

        <div className={!unlocked ? "relative" : ""}>
          {!unlocked && (
            <div
              className="absolute inset-0 z-10 cursor-pointer"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (needsLoginScreenshot) tryOpenScreenshot();
                else if (coachLockedToday) setTimesUpOpen(true);
                else openLockPopup();
              }}
            />
          )}
          <div className="space-y-3">
            {tasks.map((t) => (
              <TaskCard key={t.index} task={t} sub={subs[t.index]} save={(p) => save(t.index, p)} traineeId={trainee.id} dayNumber={day} onZoom={setLightbox} showTuPair={day >= 3} traineeCountry={traineeCountry} />
            ))}
            {day === 6 && (
              <>
                {[
                  "THIS IS ALREADY THE LAST DAY OF TRAINING, WHICH MEANS YOU NEED TO BE FULLY INDEPENDENT AND SHOW MANAGEMENT THAT YOU HAVE THE SKILLS AND KNOWLEDGE OF A PROFILE MANAGER AND CAN COMPLETE TASKS PROPERLY WITH HIGH QUALITY. ON DAY 6 ONLY THE NEWSFEED SCREENSHOTS ARE CHECKED — THIS IS TO SEE HOW WELL YOU HAVE LEARNED AND HOW YOU PERFORM THE TASKS.",
                  "UTILIZE ALL THE MATERIALS GIVEN TO YOU, INCLUDING PAST CHECKLISTS, CHANNELS, YOUR NOTES FROM MEETINGS, THE LINKS SHARED BY COACHES, AND THE FILES SHARED WITH YOU.",
                  "TRAINERS WILL NO LONGER GIVE ADVICE, ANSWER QUESTIONS, OR TEACH YOU WHAT TO DO, SINCE MANAGEMENT WILL BE THE ONE OBSERVING YOU ON DAY 6. TRAINERS WILL ONLY BE THERE TO CHECK ON EACH OF YOU AND REMIND YOU OF TASKS YOU HAVE NOT YET COMPLETED.",
                ].map((t, i) => (
                  <div key={i} className="rounded-lg border bg-card p-4 text-sm">{t}</div>
                ))}
              </>
            )}
          </div>
        </div>


        {/* Logout button has been moved to the header (next to "View previous day"). */}
      </div>

      {mistakesOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-auto rounded-lg bg-card p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-xl font-bold">My Mistakes</h2>
              <button onClick={() => setMistakesOpen(false)}>✕</button>
            </div>
            {!mistakes ? (
              <p>Loading…</p>
            ) : mistakes.length === 0 ? (
              <p className="text-sm text-muted-foreground">COACH IS STILL CHECKING, PLEASE COME BACK LATER</p>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {Object.entries(mistakes.reduce<Record<string, (string | null)[]>>((acc, m) => {
                  (acc[m.title] ||= []).push(m.url);
                  return acc;
                }, {})).map(([title, urls]) => {
                  const photos = urls.filter((u): u is string => !!u);
                  const note = mistakes.find((x) => x.title === title && x.note)?.note;
                  return (
                    <div key={title} className="rounded border p-2">
                      {photos.length > 0 ? (
                        <div className="mb-2 flex flex-wrap gap-2">
                          {photos.map((u, i) => (
                            <button key={i} type="button" onClick={() => setLightbox(u)} className="block">
                              <StoredImage src={u} alt={title} className="h-24 w-24 object-cover rounded cursor-zoom-in hover:opacity-90" />
                            </button>
                          ))}
                        </div>
                      ) : (
                        <div className="mb-2 rounded border border-dashed bg-muted/40 p-3 text-center text-xs text-muted-foreground">
                          No photo — recorded by coach
                        </div>
                      )}
                      <p className="text-sm">{title}</p>
                      {note && <p className="mt-1 text-xs text-muted-foreground whitespace-pre-wrap">{note}</p>}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {pastDay !== null && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => { setPastDay(null); setPastMistakesOpen(false); }}
        >
          <div
            className="w-full max-w-3xl max-h-[90vh] overflow-auto rounded-lg bg-card p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-xl font-bold">Day {pastDay} — Checklist (view only)</h2>
              <button onClick={() => { setPastDay(null); setPastMistakesOpen(false); }}>✕</button>
            </div>
            {pastDay !== null && finalizedDays.has(pastDay) ? (
              <button
                onClick={openPastMistakes}
                className="mb-4 w-full rounded bg-destructive px-4 py-3 font-semibold text-destructive-foreground"
              >
                MY MISTAKES — Day {pastDay}
              </button>
            ) : (
              <div className="mb-4 w-full rounded border border-dashed bg-muted/40 px-4 py-3 text-center text-xs text-muted-foreground">
                Your coach hasn't finished evaluating Day {pastDay} yet. MY MISTAKES will appear once they mark it done.
              </div>
            )}
            {pastMistakesOpen && (
              <div className="mb-4 rounded border p-3">
                {!pastMistakes ? (
                  <p className="text-sm">Loading…</p>
                ) : pastMistakes.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No mistakes recorded for this day.</p>
                ) : (
                  <div className="grid gap-3 md:grid-cols-2">
                    {Object.entries(pastMistakes.reduce<Record<string, (string | null)[]>>((acc, m) => {
                      (acc[m.title] ||= []).push(m.url);
                      return acc;
                    }, {})).map(([title, urls]) => {
                      const photos = urls.filter((u): u is string => !!u);
                      const note = pastMistakes.find((x) => x.title === title && x.note)?.note;
                      return (
                        <div key={title} className="rounded border p-2">
                          {photos.length > 0 ? (
                            <div className="mb-2 flex flex-wrap gap-2">
                              {photos.map((u, i) => (
                                <button key={i} type="button" onClick={(e) => { e.stopPropagation(); setLightbox(u); }} className="block">
                                  <StoredImage src={u} alt={title} className="h-24 w-24 object-cover rounded cursor-zoom-in hover:opacity-90" />
                                </button>
                              ))}
                            </div>
                          ) : (
                            <div className="mb-2 rounded border border-dashed bg-muted/40 p-3 text-center text-xs text-muted-foreground">
                              No photo — recorded by coach
                            </div>
                          )}
                          <p className="text-sm">{title}</p>
                          {note && <p className="mt-1 text-xs text-muted-foreground whitespace-pre-wrap">{note}</p>}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
            {/* Checklist area — any click here closes the popup and returns to current day */}
            <div
              className="space-y-3"
              onClick={() => { setPastDay(null); setPastMistakesOpen(false); }}
            >
              {tasksForDay(pastDay).map((t) => {
                const s = pastSubs[t.index];
                const mark = (b?: boolean) => (b ? "☑" : "☐");
                return (
                  <div key={t.index} className="rounded-lg border bg-card p-4 shadow-sm space-y-2 pointer-events-none opacity-95">
                    <p className="font-bold">{t.index}. {t.title}</p>
                    <div className="flex flex-wrap gap-2 text-sm">
                      {t.kind === "done" && <span>{mark(s?.done_checked)} Done</span>}
                      {t.kind === "loginlogout" && (
                        <>
                          <span>{mark(s?.login_checked)} Login</span>
                          <span>{mark(s?.logout_checked)} Logout</span>
                        </>
                      )}
                      {t.kind === "tu1tu2" && (
                        <>
                          <span>{mark(s?.tu1_checked)} TU1</span>
                          <span>{mark(s?.tu2_checked)} TU2</span>
                        </>
                      )}
                    </div>
                    {s?.screenshot_urls?.length ? (
                      <div className="grid grid-cols-3 gap-2">
                        {s.screenshot_urls.map((u, i) => (
                          <img key={i} src={u} alt="" className="rounded border" />
                        ))}
                      </div>
                    ) : null}
                  </div>
                );
              })}
              <p className="text-center text-xs text-muted-foreground italic">Tap anywhere on the checklist to close and return to today.</p>
            </div>
          </div>
        </div>
      )}

      {meetingWarn && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60 p-4" onClick={() => setMeetingWarn(false)}>
          <div className="w-full max-w-md rounded-lg bg-card p-6 text-center space-y-3" onClick={(e) => e.stopPropagation()}>
            <Lock className="mx-auto h-10 w-10 text-destructive" />
            <h2 className="text-2xl font-extrabold">ATTEND THE MEETING FIRST</h2>
            <p className="text-sm">For now please listen carefully to the meeting with your coach, check lists will unlock after the meeting.</p>
            <button onClick={() => setMeetingWarn(false)} className="mt-2 w-full rounded bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground">OK</button>
          </div>
        </div>
      )}

      {timesUpOpen && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60 p-4" onClick={() => setTimesUpOpen(false)}>
          <div className="w-full max-w-md rounded-lg bg-card p-6 text-center space-y-3 border-2 border-destructive" onClick={(e) => e.stopPropagation()}>
            <Lock className="mx-auto h-10 w-10 text-destructive" />
            <h2 className="text-2xl font-extrabold text-destructive">TIME'S UP!!</h2>
            <p className="text-sm font-semibold">Shift today is done! Next time, do your task on time.</p>
            <button onClick={() => setTimesUpOpen(false)} className="mt-2 w-full rounded bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground">OK</button>
          </div>
        </div>
      )}

      {absentPopupOpen && attendance && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded-xl bg-card p-6 text-center space-y-4 border-2 border-red-500 shadow-2xl">
            <Lock className="mx-auto h-12 w-12 text-red-600" />
            <h2 className="text-2xl font-extrabold text-red-700">{absentHeadline}</h2>
            <div className="text-left rounded-md bg-red-50 border border-red-200 p-3">
              <p className="text-[11px] font-bold uppercase tracking-wide text-red-800 mb-1">Reason</p>
              <p className="text-sm text-red-900">{absentReasonText}</p>
            </div>
            <p className="text-xs text-muted-foreground">
              Your checklists are locked for today. If you think this is a mistake, contact your coach.
            </p>
            <button
              onClick={() => {
                if (typeof window !== "undefined") {
                  sessionStorage.setItem(`absent_popup_seen_${attendance.id}`, "1");
                }
                setAbsentPopupOpen(false);
              }}
              className="mt-2 w-full rounded bg-red-600 px-3 py-2 text-sm font-bold text-white hover:bg-red-700"
            >
              I understand
            </button>
          </div>
        </div>
      )}

      <Lightbox src={lightbox} onClose={() => setLightbox(null)} />
      {screenshotOpen && attendance && (
        <LoginScreenshotModal
          onClose={() => setScreenshotOpen(false)}
          onSaved={(url) => {
            setAttendance((prev) => (prev ? ({
              ...prev,
              login_screenshot_url: url,
              login_screenshot_approval: "approved",
              login_screenshot_pending_approval: false,
              login_screenshot_decline_note: null,
            } as any) : prev));
            setScreenshotOpen(false);
          }}
          onRequestApproval={() => {
            setAttendance((prev) => (prev ? ({ ...prev, login_screenshot_pending_approval: true } as any) : prev));
            setScreenshotOpen(false);
          }}
          attendanceId={attendance.id}
          expectedEmails={[
            trainee?.tu1_email || "",
            (attendance?.day_number ?? day) >= 3 ? (trainee?.tu2_email || "") : "",
          ].filter(Boolean)}
        />
      )}
      {meetingFirstOpen && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          onClick={() => setMeetingFirstOpen(false)}
        >
          <div
            className="relative w-full max-w-md rounded-2xl border-2 border-red-500 bg-white p-6 shadow-2xl text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="text-lg sm:text-xl font-extrabold uppercase tracking-wide text-red-700">
              You can only start the task after the meeting
            </p>
            <button
              type="button"
              onClick={() => setMeetingFirstOpen(false)}
              className="mt-5 rounded-lg bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-700"
            >
              OK
            </button>
          </div>
        </div>
      )}

      {tooLateOpen && (
        <div
          className="fixed inset-0 z-[130] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          onClick={() => setTooLateOpen(false)}
        >
          <div
            className="relative w-full max-w-md rounded-2xl border-2 border-red-500 bg-white p-6 shadow-2xl text-center space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="text-lg sm:text-xl font-extrabold uppercase tracking-wide text-red-700">
              You are too late and marked as absent
            </p>
            <p className="text-sm text-slate-700">
              Message your coach first so they can review your attendance before you can start the checklists.
            </p>
            {coachContactLink ? (
              <a
                href={coachContactLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 w-full rounded-lg bg-red-600 px-4 py-3 text-sm font-bold text-white hover:bg-red-700"
              >
                <ExternalLink className="h-4 w-4" /> MESSAGE MY COACH
              </a>
            ) : (
              <p className="text-xs text-slate-500 italic">
                Coach contact link is not configured. Please reach out through your usual channel.
              </p>
            )}
            <button
              type="button"
              onClick={() => setTooLateOpen(false)}
              className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {allMistakesOpen && (
        <AllMistakesModal
          traineeId={trainee.id}
          onClose={() => setAllMistakesOpen(false)}
          onZoom={setLightbox}
          finalizedDays={finalizedDays}
        />
      )}
      {repeatedMistakesOpen && (
        <AllMistakesModal
          traineeId={trainee.id}
          onClose={() => setRepeatedMistakesOpen(false)}
          onZoom={setLightbox}
          finalizedDays={finalizedDays}
          repeatedOnly
        />
      )}
      <DosDontsModal open={dosDontsOpen} onClose={() => setDosDontsOpen(false)} />
      <OtherToolsModal open={otherToolsOpen} onClose={() => setOtherToolsOpen(false)} />
      {traineeChatEnabled && <ChatWidget traineeId={trainee.id} fullName={trainee.full_name} />}
      {choiceInfo && (
        <ChoiceInfoModal
          info={choiceInfo}
          onClose={() => setChoiceInfo(null)}
        />
      )}
      {picker && (
        <ChoicePickerModal
          assignment={picker.assignment}
          slot={picker.slot}
          picks={picks}
          onClose={() => setPicker(null)}
          onPick={async (choice) => {
            const a = picker.assignment;
            const s = picker.slot;
            const cur = getSlotPick(picks, a.id, s.id);
            const isFirstSet = !cur.value;
            const newChanges = isFirstSet ? cur.changes : cur.changes + 1;
            if (!isFirstSet && cur.changes >= a.maxChanges) {
              alert(`You've already changed your "${s.label}" choice ${a.maxChanges} times. No more changes allowed.`);
              return;
            }
            if (a.uniquePerSlot && a.slots.length > 1) {
              const clash = a.slots.some(
                (other) => {
                  const otherPick = getSlotPick(picks, a.id, other.id);
                  return other.id !== s.id && (otherPick.choiceId === choice.id || resolveAssignmentPickTitle(a, otherPick) === choice.title);
                },
              );
              if (clash) {
                alert(`For "${a.title}", each slot must pick a different choice.`);
                return;
              }
            }
            await setPicks(setSlotPick(picks, a.id, s.id, { value: choice.title, choiceId: choice.id, choiceIndex: a.choices.findIndex((c) => c === choice), changes: newChanges }));
            setPicker(null);
          }}
        />
      )}
    </div>
  );
}

function LoginGcButton() {
  const [link] = useSetting<string>("button_link_login_gc", "");
  const [open, setOpen] = useState(false);
  if (!link) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="w-full rounded-lg bg-red-600 text-white px-4 py-3 text-sm md:text-base font-extrabold uppercase tracking-wide inline-flex items-center justify-center gap-2 shadow-lg ring-2 ring-red-400 hover:bg-red-700 transition"
      >
        <ExternalLink className="h-5 w-5" /> SEND MY LOGIN SCREENSHOT IN THE GC
      </button>
      {open && (
        <div className="fixed inset-0 z-[200] bg-black/70 flex items-center justify-center p-4" onClick={() => setOpen(false)}>
          <div className="bg-white dark:bg-neutral-900 rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="p-5 md:p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <h3 className="text-lg md:text-xl font-extrabold uppercase tracking-wide">How to send your login screenshot</h3>
                <button onClick={() => setOpen(false)} className="text-neutral-500 hover:text-neutral-900 dark:hover:text-white text-xl leading-none">×</button>
              </div>
              <ol className="list-decimal pl-5 space-y-2 text-sm md:text-base">
                <li>Go to <a href="https://talkytimes.com" target="_blank" rel="noreferrer" className="font-semibold text-blue-600 underline">talkytimes.com</a> and open the login page.</li>
                <li>Copy the provided TU login email and password from the checklist above and paste them into the login form.</li>
                <li>Take a screenshot showing the <b>full login page</b>, with the <b>TU email and password visible</b> in the form (see example below).</li>
                <li>Click the button below to open the group chat and send your screenshot there.</li>
              </ol>
              <img
                src="/__l5e/assets-v1/6a32193c-d275-4e9a-91c2-77b86c78c358/login-screenshot-guide.png"
                alt="Login screenshot example"
                className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700"
              />
              <a
                href={link}
                target="_blank"
                rel="noreferrer"
                onClick={() => setOpen(false)}
                className="w-full rounded-lg bg-red-600 text-white px-4 py-3 text-sm md:text-base font-extrabold uppercase tracking-wide inline-flex items-center justify-center gap-2 shadow-lg hover:bg-red-700 transition"
              >
                <ExternalLink className="h-5 w-5" /> GO TO GROUP CHAT
              </a>
            </div>
          </div>
        </div>
      )}
    </>
  );
}




function CredBox({ title, email, password, persona, onPersonaClick, loginUrl, loginLabel, loginIncognito }: { title: string; email: string | null; password: string | null; persona?: string | null; onPersonaClick?: () => void; loginUrl?: string; loginLabel?: string; loginIncognito?: boolean }) {
  const [incognitoOpen, setIncognitoOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copiedKey, setCopiedKey] = useState<null | "email" | "password">(null);
  const copyField = (v: string | null, key: "email" | "password") => {
    if (!v) return;
    navigator.clipboard.writeText(v);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((k) => (k === key ? null : k)), 1200);
  };
  const shortcut = (() => {
    if (typeof navigator === "undefined") return "Ctrl + Shift + N";
    const ua = navigator.userAgent;
    const isMac = /Mac|iPhone|iPad|iPod/i.test(ua);
    const isFirefox = /Firefox/i.test(ua);
    if (isFirefox) return isMac ? "⌘ + Shift + P" : "Ctrl + Shift + P";
    return isMac ? "⌘ + Shift + N" : "Ctrl + Shift + N";
  })();
  const browserName = (() => {
    if (typeof navigator === "undefined") return "your browser";
    const ua = navigator.userAgent;
    if (/Firefox/i.test(ua)) return "Firefox (Private Window)";
    if (/Edg\//i.test(ua)) return "Edge (InPrivate)";
    if (/Chrome/i.test(ua)) return "Chrome (Incognito)";
    if (/Safari/i.test(ua)) return "Safari (Private)";
    return "your browser";
  })();
  return (
    <div className="glass-card p-2.5 sm:p-3.5">
      <p className="mb-1.5 text-[11px] sm:text-xs font-bold uppercase tracking-wider text-primary inline-flex items-center gap-1.5">
        <Sparkles className="h-3.5 w-3.5" /> {title}
      </p>
      <div className="space-y-1.5 text-xs sm:text-sm">
        <div className="flex items-center justify-between gap-2 rounded-lg bg-white/60 border border-white/70 px-2 py-1 sm:px-2.5 sm:py-1.5">
          <span className="font-mono truncate">{email || "—"}</span>
          <button onClick={() => copyField(email, "email")} className="text-primary hover:opacity-80 shrink-0 transition-transform active:scale-90">
            {copiedKey === "email"
              ? <Check className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-emerald-600 animate-scale-in" />
              : <Copy className="h-3.5 w-3.5 sm:h-4 sm:w-4" />}
          </button>
        </div>
        <div className="flex items-center justify-between gap-2 rounded-lg bg-white/60 border border-white/70 px-2 py-1 sm:px-2.5 sm:py-1.5">
          <span className="font-mono truncate">{password || "—"}</span>
          <button onClick={() => copyField(password, "password")} className="text-primary hover:opacity-80 shrink-0 transition-transform active:scale-90">
            {copiedKey === "password"
              ? <Check className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-emerald-600 animate-scale-in" />
              : <Copy className="h-3.5 w-3.5 sm:h-4 sm:w-4" />}
          </button>
        </div>
        {persona && (
          <button
            onClick={onPersonaClick}
            className="w-full text-left rounded-md border border-primary/30 bg-primary/5 px-2 py-1 text-[11px] hover:bg-primary/10 transition"
          >
            <span className="font-bold uppercase tracking-wide text-primary">Persona:</span>{" "}
            <span className="font-semibold">{persona}</span>
          </button>
        )}
        {loginUrl && !loginIncognito && (
          <a
            href={loginUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-md btn-glossy px-2 py-1.5 text-[11px] sm:text-xs font-semibold uppercase tracking-wide"
          >
            <LinkIcon className="h-3.5 w-3.5" /> {loginLabel || `Log in on ${loginUrl}`}
          </a>
        )}
        {loginUrl && loginIncognito && (
          <button
            type="button"
            onClick={async () => {
              try { await navigator.clipboard.writeText(loginUrl); setCopied(true); } catch { setCopied(false); }
              setIncognitoOpen(true);
            }}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-md btn-glossy px-2 py-1.5 text-[11px] sm:text-xs font-semibold uppercase tracking-wide"
          >
            <LinkIcon className="h-3.5 w-3.5" /> {loginLabel || `Log in on ${loginUrl}`}
          </button>
        )}
      </div>
      {incognitoOpen && loginUrl && typeof document !== "undefined" && createPortal(
        <div
          className="fixed inset-0 z-[2147483647] flex items-center justify-center bg-black/60 p-4"
          style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0 }}
          onClick={() => setIncognitoOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-xl bg-white p-5 shadow-2xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-extrabold">Open TU2 in a private window</h3>
            <p className="text-xs text-muted-foreground">
              The site won't allow two accounts in the same browser session.
              Open a private/incognito window (or a different browser) and paste the link there.
            </p>
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900">
              <p className="font-semibold">{browserName}</p>
              <p>Shortcut: <span className="font-mono font-bold">{shortcut}</span></p>
            </div>
            <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 border px-2 py-1.5">
              <span className="font-mono text-xs truncate">{loginUrl}</span>
              <button
                onClick={async () => {
                  try { await navigator.clipboard.writeText(loginUrl); setCopied(true); } catch { /* ignore */ }
                }}
                className="text-primary hover:opacity-80 shrink-0 text-xs font-semibold inline-flex items-center gap-1"
              >
                <Copy className="h-3.5 w-3.5" /> {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <p className="text-[11px] text-muted-foreground">
              {copied ? "Link copied. Open a private window and paste it there." : "Tip: copy the link, then open a private window and paste."}
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                onClick={() => setIncognitoOpen(false)}
                className="rounded-md border px-3 py-1.5 text-xs font-semibold"
              >
                Close
              </button>
              <a
                href={loginUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setIncognitoOpen(false)}
                className="rounded-md btn-glossy px-3 py-1.5 text-xs font-semibold uppercase tracking-wide"
              >
                Open anyway
              </a>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}

function AnnChecklists({
  traineeId, day, anns,
}: {
  traineeId: string;
  day: number;
  anns: AssignmentAnnouncement[];
}) {
  const items: { ann: AssignmentAnnouncement; block: AnnChecklistBlock }[] = [];
  for (const a of anns) {
    for (const b of a.blocks || []) {
      if (b.type !== "checklist") continue;
      const visible = b.visibleDays && b.visibleDays.length > 0 ? b.visibleDays : [a.day];
      if (visible.includes(day)) items.push({ ann: a, block: b });
    }
  }
  if (items.length === 0) return null;
  return (
    <div className="space-y-2">
      {items.map(({ ann, block }) => (
        <AnnChecklistCard key={`${ann.id}:${block.id}`} traineeId={traineeId} ann={ann} block={block} />
      ))}
    </div>
  );
}

function AnnChecklistCard({
  traineeId, ann, block,
}: {
  traineeId: string;
  ann: AssignmentAnnouncement;
  block: AnnChecklistBlock;
}) {
  const key = `ann_checks:${traineeId}:${ann.id}:${block.id}`;
  const [checked, setChecked] = useSetting<string[]>(key, []);
  const toggle = (itemId: string) => {
    const cur = checked || [];
    setChecked(cur.includes(itemId) ? cur.filter((x) => x !== itemId) : [...cur, itemId]);
  };
  return (
    <div className="rounded-lg border-2 border-blue-500 bg-blue-50 p-3">
      <p className="text-sm font-bold text-blue-900">{ann.title}</p>
      <ul className="mt-2 space-y-1.5">
        {block.items.filter((i) => i.text.trim()).map((i) => {
          const on = (checked || []).includes(i.id);
          return (
            <li key={i.id}>
              <label className="flex items-start gap-2 text-sm text-blue-900 cursor-pointer">
                <input type="checkbox" checked={on} onChange={() => toggle(i.id)} className="mt-0.5 h-4 w-4" />
                <span className={on ? "line-through opacity-60" : ""}>{i.text}</span>
              </label>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Pill({ checked, label, onClick }: { checked: boolean; label: string; onClick: () => void }) {
  return (
    <button onClick={onClick}
      className={`inline-flex items-center gap-1 sm:gap-1.5 rounded-full px-2.5 py-1 sm:px-4 sm:py-1.5 text-xs sm:text-sm font-semibold transition ${
        checked
          ? "btn-glossy text-primary-foreground"
          : "glass-chip text-foreground hover:ring-glow"
      }`}>
      {checked ? <Check className="h-3 w-3 sm:h-3.5 sm:w-3.5" /> : <span className="inline-block h-3 w-3 sm:h-3.5 sm:w-3.5 rounded-sm border border-muted-foreground/50" />}
      {label}
    </button>
  );
}

function TaskCard({ task, sub, save, traineeId, dayNumber, onZoom, showTuPair, traineeCountry }: {
  task: Task; sub?: Submission; save: (p: Partial<Submission>) => void; traineeId: string; dayNumber: number; onZoom: (url: string) => void; showTuPair?: boolean; traineeCountry?: string | null;
}) {
  const s = sub || {
    task_index: task.index, day_number: dayNumber,
    tu1_checked: false, tu2_checked: false, login_checked: false, logout_checked: false, done_checked: false,
    screenshot_urls: [],
  };
  const [busy, _setBusy] = useState(false);
  void _setBusy;
  const [showLogoutGate, setShowLogoutGate] = useState(false);
  const [taskScreenshotLink] = useSetting<string>("button_link_task_screenshot", "");

  const isLogoutTask = LOGOUT_ONLY_TASK_TITLES.has(task.title);
  const logoutUnlocked = !isLogoutTask || logoutUnlockedNow(dayNumber, traineeCountry || null);

  // Wrap a toggle so we block turning a checkbox ON only on the logout gate.
  // Screenshot upload proof is no longer required — trainees send screenshots
  // to the coach via a Telegram link instead.
  const guarded = (
    patch: Partial<Submission>,
    turningOn: boolean,
    _slot?: "tu1" | "tu2",
  ) => {
    void _slot;
    if (turningOn && isLogoutTask && !logoutUnlocked) {
      setShowLogoutGate(true);
      return;
    }
    save(patch);
  };

  // Screenshot uploads have been replaced by a Telegram button; no upload
  // handler or per-image clear is needed anymore.


  return (
    <div className="glass-card p-2.5 sm:p-4 space-y-2 sm:space-y-3">
      <div>
        <p className="text-sm sm:text-lg font-bold leading-tight">{task.index}. {task.title}</p>
        {instructionsForTitle(task.title) && (
          <p className="mt-1 text-[10px] sm:text-[11px] italic text-muted-foreground leading-snug">
            {instructionsForTitle(task.title)}
          </p>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5 sm:gap-2">
        {task.kind === "done" && (
          showTuPair ? (
            <>
              <Pill checked={s.tu1_checked} label="TU1 done" onClick={() => guarded({ tu1_checked: !s.tu1_checked, done_checked: !s.tu1_checked && s.tu2_checked }, !s.tu1_checked, "tu1")} />
              <Pill checked={s.tu2_checked} label="TU2 done" onClick={() => guarded({ tu2_checked: !s.tu2_checked, done_checked: s.tu1_checked && !s.tu2_checked }, !s.tu2_checked, "tu2")} />
            </>
          ) : (
            <Pill checked={s.done_checked} label="Done" onClick={() => guarded({ done_checked: !s.done_checked }, !s.done_checked)} />
          )
        )}
        {task.kind === "loginlogout" && (
          <>
            <Pill checked={s.login_checked} label="Login" onClick={() => guarded({ login_checked: !s.login_checked }, !s.login_checked)} />
            <Pill checked={s.logout_checked} label="Logout" onClick={() => guarded({ logout_checked: !s.logout_checked }, !s.logout_checked)} />
          </>
        )}
        {task.kind === "tu1tu2" && (
          <>
            <Pill checked={s.tu1_checked} label="TU1" onClick={() => guarded({ tu1_checked: !s.tu1_checked }, !s.tu1_checked, "tu1")} />
            <Pill checked={s.tu2_checked} label="TU2" onClick={() => guarded({ tu2_checked: !s.tu2_checked }, !s.tu2_checked, "tu2")} />
          </>
        )}

      </div>

      {task.upload && (
        <div className="rounded-lg border border-dashed p-2 sm:p-3">
          {taskScreenshotLink ? (
            <a
              href={taskScreenshotLink}
              target="_blank"
              rel="noreferrer"
              className="btn-glossy inline-flex items-center gap-1.5 sm:gap-2 rounded-lg px-2.5 py-1.5 sm:px-3 sm:py-2 text-xs sm:text-sm font-semibold"
            >
              <ExternalLink className="h-3.5 w-3.5 sm:h-4 sm:w-4" /> SEND THE SCREENSHOT TO COACH
            </a>
          ) : (
            <span className="text-[10px] sm:text-xs text-muted-foreground italic">
              Ask your coach to set the Telegram link for sending screenshots.
            </span>
          )}
        </div>
      )}

      <a href={task.link} target="_blank" rel="noreferrer"
        className="inline-flex items-center gap-1.5 sm:gap-2 glass-chip rounded-lg px-2.5 py-1 sm:px-3 sm:py-2 text-xs sm:text-sm hover:ring-glow transition">
        How to do it? <ExternalLink className="h-3 w-3" />
      </a>


      {showLogoutGate && typeof document !== "undefined" && createPortal(
        <div
          className="fixed inset-0 z-[2147483647] flex items-center justify-center bg-slate-950/85 backdrop-blur-md p-4 sm:p-6 animate-fade-in"
          onClick={() => setShowLogoutGate(false)}
        >
          <div
            className="relative w-full max-w-lg rounded-2xl bg-gradient-to-b from-slate-900 to-slate-950 p-8 sm:p-10 text-center space-y-5 border-2 border-amber-400/70 ring-4 ring-amber-400/20 shadow-[0_25px_80px_-10px_rgba(251,191,36,0.55)] animate-scale-in"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-amber-300">
              TOO EARLY
            </h2>
            <p className="text-base sm:text-lg leading-relaxed text-slate-100">
              You can only mark check at <span className="font-semibold text-amber-200">Log out time</span> ({formatLogoutWindow(dayNumber)} local time), you can't do it too early.
            </p>
            <div className="pt-2 flex justify-center">
              <button
                type="button"
                className="rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-white px-8 py-3 text-sm sm:text-base font-bold uppercase tracking-wide shadow-lg shadow-amber-600/40"
                onClick={() => setShowLogoutGate(false)}
              >
                OK, got it
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}

function PersonaBadge({ label, value, onClick }: { label: string; value: string | null; onClick?: () => void }) {
  if (!value) return null;
  const content = (
    <>
      <span className="font-bold uppercase tracking-wide text-primary">{label}:</span>{" "}
      <span className="font-semibold underline-offset-2 hover:underline">{value}</span>
    </>
  );
  if (onClick) {
    return (
      <button
        onClick={onClick}
        className="block w-full text-left rounded border bg-primary/5 border-primary/30 px-3 py-1.5 text-xs hover:bg-primary/10 transition"
      >
        {content}
      </button>
    );
  }
  return (
    <div className="rounded border bg-primary/5 border-primary/30 px-3 py-1.5 text-xs">
      {content}
    </div>
  );
}

function ChoiceInfoModal({
  info,
  onClose,
}: {
  info: { assignmentTitle: string; slotLabel: string; choiceTitle: string; choiceDescription: string };
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
      <div className="w-full max-w-sm rounded-lg bg-card p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-2 flex items-start justify-between gap-2">
          <div>
            <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
              {info.assignmentTitle} · {info.slotLabel}
            </p>
            <h3 className="text-lg font-extrabold">{info.choiceTitle}</h3>
          </div>
          <button onClick={onClose} aria-label="Close"><X className="h-4 w-4" /></button>
        </div>
        <p className="text-sm text-muted-foreground leading-relaxed">{info.choiceDescription}</p>
      </div>
    </div>
  );
}

function AssignmentCard({
  assignment,
  slot,
  current,
  changes,
  onChoose,
}: {
  assignment: AssignmentDef;
  slot: AssignmentSlot;
  current: string | null;
  changes: number;
  onChoose: () => void;
}) {
  const [done, setDone] = useState(false);
  const showSlot = assignment.slots.length > 1;
  return (
    <div className="rounded-lg border-2 border-amber-400 bg-amber-50 p-4 text-amber-950 space-y-2">
      <div className="flex items-start gap-2">
        <input
          type="checkbox"
          checked={!!current || done}
          onChange={(e) => setDone(e.target.checked)}
          disabled={!!current}
          className="mt-1 h-5 w-5 accent-amber-600"
        />
        <div className="flex-1">
          <p className="text-sm font-extrabold uppercase">
            {assignment.title}{showSlot ? ` — ${slot.label}` : ""}
          </p>
          {assignment.instruction && (
            <p className="text-xs mt-1 leading-relaxed whitespace-pre-wrap">{assignment.instruction}</p>
          )}
          {current ? (
            <p className="mt-2 text-xs">
              <span className="font-bold">Chosen:</span> {current}{" "}
              <span className="text-amber-700">· changes used {changes}/{assignment.maxChanges}</span>
            </p>
          ) : null}
          <button
            onClick={onChoose}
            disabled={!!current && changes >= assignment.maxChanges}
            className="mt-2 rounded bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
          >
            {current ? `Change ${slot.label}` : `Choose ${slot.label} now`}
          </button>
        </div>
      </div>
    </div>
  );
}

function RepeatedMistakesGate({
  traineeId,
  finalizedDays,
  onCancel,
  onConfirm,
}: {
  traineeId: string;
  finalizedDays: Set<number>;
  onCancel: () => void;
  onConfirm: (explanation: string) => void;
}) {
  const [explanation, setExplanation] = useState("");
  const [allOpen, setAllOpen] = useState(false);
  const [zoom, setZoom] = useState<string | null>(null);
  const [awarenessOpen, setAwarenessOpen] = useState(false);
  const [yesReady, setYesReady] = useState(false);

  useEffect(() => {
    if (!awarenessOpen) return;
    setYesReady(false);
    const t = setTimeout(() => setYesReady(true), 5000);
    return () => clearTimeout(t);
  }, [awarenessOpen]);

  return createPortal(
    <>
      {!awarenessOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="relative w-full max-w-2xl max-h-[92vh] flex flex-col rounded-2xl border border-white/60 bg-white shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between gap-2 px-4 py-3 border-b bg-gradient-to-r from-red-50 to-white">
              <h2 className="text-base font-extrabold text-red-700 inline-flex items-center gap-2">
                <AlertTriangle className="h-5 w-5" /> REPEATED MISTAKES — READ FIRST
              </h2>
              <button
                type="button"
                onClick={() => setAllOpen(true)}
                className="rounded-md border border-red-300 bg-red-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-700"
              >
                ALL MY REPEATED MISTAKES
              </button>
            </div>
            <div className="flex-1 overflow-auto p-4 space-y-4 bg-white text-black">
              <p className="text-sm leading-relaxed">
                Take your time to look back on your mistakes, your coach always reminds you about your mistakes,
                answers all your questions. To pass the training there must be an improvement, if you did not
                show improvements, there is a high chance that you will not pass the training. Do you check your
                mistakes everyday?
              </p>
              <p className="text-sm leading-relaxed font-semibold">
                Now explain why you still commit the same mistakes everyday. Are you not willing to pass the
                training? Are you still deserving to join the training, despite so many mistakes committed
                everyday?
              </p>
              <textarea
                value={explanation}
                onChange={(e) => setExplanation(e.target.value)}
                placeholder="Type your explanation here…"
                rows={6}
                className="w-full rounded-lg border px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-red-400"
              />
            </div>
            <div className="flex justify-end gap-2 border-t bg-slate-50 px-4 py-3">
              <button
                type="button"
                onClick={onCancel}
                className="rounded-md border bg-white px-4 py-2 text-xs font-semibold hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={explanation.trim().length === 0}
                onClick={() => setAwarenessOpen(true)}
                className="rounded-md bg-red-600 px-4 py-2 text-xs font-bold text-white uppercase tracking-wide disabled:opacity-50"
              >
                Submit
              </button>
            </div>
          </div>
        </div>
      )}
      {awarenessOpen && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl border border-white/60 bg-white shadow-2xl overflow-hidden">
            <div className="px-5 py-6 space-y-5 text-black">
              <p className="text-base font-semibold leading-relaxed text-center">
                Are you aware that the management will only select those who showed a significant improvement
                in the tasks?
              </p>
              <div className="flex justify-center">
                {yesReady ? (
                  <button
                    type="button"
                    onClick={() => onConfirm(explanation)}
                    className="rounded-md bg-emerald-600 px-6 py-2.5 text-sm font-bold text-white uppercase tracking-wide hover:bg-emerald-700"
                  >
                    Yes
                  </button>
                ) : (
                  <p className="text-xs uppercase tracking-widest text-muted-foreground">
                    Please read carefully…
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
      {allOpen && (
        <AllMistakesModal
          traineeId={traineeId}
          onClose={() => setAllOpen(false)}
          onZoom={setZoom}
          finalizedDays={finalizedDays}
        />
      )}
      {zoom && <Lightbox src={zoom} onClose={() => setZoom(null)} />}
    </>,
    document.body,
  );
}

function AttendanceGate({
  phase,
  meetingLink,
  isVideoDay,
  onSubmit,
  onEarly,
  onLogout,
  yesterdayAvailable,
  loadYesterday,
  traineeId,
  finalizedDays,
}: {
  phase: import("@/lib/attendance").AttendancePhase;
  meetingLink: string;
  isVideoDay?: boolean;
  onSubmit: (status: "present" | "late" | "absent", reason?: string) => Promise<void>;
  onEarly?: () => Promise<void> | void;
  onLogout: () => void;
  yesterdayAvailable?: boolean;
  loadYesterday?: () => Promise<{ day: number; snapshot: ScoreSnapshot | null; mistakes: MistakeItem[]; finalized: boolean }>;
  traineeId?: string;
  finalizedDays?: Set<number>;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const noLink = !isVideoDay && !meetingLink;
  const loggedEarlyRef = useRef(false);
  const [yOpen, setYOpen] = useState(false);
  const [yLoading, setYLoading] = useState(false);
  const [yData, setYData] = useState<{ day: number; snapshot: ScoreSnapshot | null; mistakes: MistakeItem[]; finalized: boolean } | null>(null);
  const [yLightbox, setYLightbox] = useState<string | null>(null);
  const [repeatedOpen, setRepeatedOpen] = useState(false);
  const [repeatedLightbox, setRepeatedLightbox] = useState<string | null>(null);
  const [hasRepeatedX, setHasRepeatedX] = useState(false);
  const [gateOpen, setGateOpen] = useState(false);
  const [pendingStatus, setPendingStatus] = useState<"present" | "late" | null>(null);

  useEffect(() => {
    if (!traineeId) return;
    let alive = true;
    (async () => {
      const ws = getWsId();
      const { data } = await supabase
        .from("admin_evaluations")
        .select("day_number, corrections")
        .eq("workspace_id", ws)
        .eq("trainee_id", traineeId);
      if (!alive) return;
      // Only count days the coach has actually finalized — an unreviewed day
      // must never contribute to a "repeated mistake" streak, otherwise
      // trainees with zero real repeats get pressured.
      const byDay: Record<number, string[]> = {};
      (data || []).forEach((r: any) => {
        const d = Number(r.day_number);
        if (!finalizedDays || !finalizedDays.has(d)) return;
        byDay[d] = Array.isArray(r.corrections) ? r.corrections : [];
      });
      const days = Object.keys(byDay).map(Number).sort((a, b) => a - b);
      if (days.length === 0) { setHasRepeatedX(false); return; }
      const maxDay = days[days.length - 1];
      // A mistake only counts as "repeated 3+ times" when the trainee has
      // been flagged with it on the last 3 consecutive finalized days
      // (streak ending on the most recent finalized day). This matches the
      // ❌ badge shown to the coach, and stops flagging trainees who
      // improved after an early rough patch.
      const lastCorrections = byDay[maxDay] || [];
      let found = false;
      for (const c of lastCorrections) {
        let consec = 0;
        for (let d = maxDay; d >= 1; d--) {
          if ((byDay[d] || []).includes(c)) consec++;
          else break;
        }
        if (consec >= 3) { found = true; break; }
      }
      setHasRepeatedX(found);
    })();
    return () => { alive = false; };
  }, [traineeId, finalizedDays]);


  const openYesterday = async () => {
    if (!loadYesterday) return;
    setYOpen(true);
    setYLoading(true);
    try { setYData(await loadYesterday()); } finally { setYLoading(false); }
  };
  useEffect(() => {
    if (phase.phase === "before" && !loggedEarlyRef.current) {
      loggedEarlyRef.current = true;
      try { void onEarly?.(); } catch { /* ignore */ }
    }
  }, [phase.phase, onEarly]);

  const submit = async (status: "present" | "late" | "absent", r?: string) => {
    if (busy) return;
    setBusy(true);
    try { await onSubmit(status, r); } finally { setBusy(false); }
  };

  // When there is no meeting link and no video for today, ontime/late trainees
  // skip the "go to meeting" prompt entirely and proceed straight to the
  // checklists — their attendance is recorded automatically.
  const autoSubmittedRef = useRef(false);
  useEffect(() => {
    if (autoSubmittedRef.current) return;
    if (noLink && !isVideoDay && (phase.phase === "ontime" || phase.phase === "late")) {
      autoSubmittedRef.current = true;
      void submit(phase.phase === "ontime" ? "present" : "late");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noLink, isVideoDay, phase.phase]);


  const attemptJoin = (status: "present" | "late") => {
    if (hasRepeatedX && !isVideoDay) {
      setPendingStatus(status);
      setGateOpen(true);
      return;
    }
    void submit(status);
  };

  return (
    <div className="min-h-screen app-bg flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-lg glass-panel p-6 md:p-8 space-y-5">
        <div className="text-center space-y-1">
          <p className="text-[11px] uppercase tracking-widest text-muted-foreground">Attendance</p>
          <h1 className="text-2xl md:text-3xl font-extrabold">
            {phase.phase === "before" && "Meeting hasn't started yet"}
            {phase.phase === "ontime" && "Ready to start"}
            {phase.phase === "late" && "You're a bit late"}
            {phase.phase === "absent" && "You've been marked absent"}
            {phase.phase === "unscheduled" && "No meeting scheduled"}
          </h1>
        </div>

        {phase.phase === "before" && (
          <div className="text-center space-y-3">
            <p className="text-sm text-muted-foreground">
              Come back at <span className="font-semibold text-foreground">{phase.startsAt}</span> to record your attendance and join the meeting.
            </p>
            <button onClick={onLogout} className="rounded-lg glass-chip px-4 py-2 text-sm">Back to login</button>
          </div>
        )}



        {phase.phase === "ontime" && (
          <div className="space-y-3">
            <div className="rounded-lg border-2 border-emerald-500 bg-emerald-50 p-3 text-center">
              <p className="text-lg font-extrabold text-emerald-800 uppercase">ATTENDANCE RECORDED, GO TO MEETING</p>
            </div>
            <button
              disabled={busy || noLink}
              onClick={() => attemptJoin("present")}
              className="w-full rounded-lg btn-glossy px-4 py-3 text-sm font-bold uppercase tracking-wide disabled:opacity-50"
            >
              {isVideoDay ? "Watch the video" : noLink ? "No meeting link set — ask your coach" : "Go to meeting"}
            </button>
          </div>
        )}

        {phase.phase === "late" && (
          <div className="space-y-3">
            <div className="rounded-lg border-2 border-amber-500 bg-amber-50 p-3 text-center">
              <p className="text-lg font-extrabold text-amber-800 uppercase">LATE ATTENDANCE RECORDED, GO TO MEETING AND CATCH UP</p>
            </div>
            <button
              disabled={busy || noLink}
              onClick={() => attemptJoin("late")}
              className="w-full rounded-lg btn-glossy px-4 py-3 text-sm font-bold uppercase tracking-wide disabled:opacity-50"
            >
              {isVideoDay ? "Watch the video" : noLink ? "No meeting link set — ask your coach" : "Go to meeting"}
            </button>
          </div>
        )}

        {phase.phase === "absent" && (
          <div className="space-y-3">
            <div className="rounded-lg border-2 border-destructive bg-destructive/10 p-3 text-sm text-destructive font-semibold uppercase">
              YOU ARE TOO LATE AND RECORDED AS ABSENT, WE DON'T TOLERATE TARDINESS, YOU CAN ATTEND THE MEETING BUT YOU ARE NOT ALLOWED TO LOGIN TODAY, COME EARLIER NEXT TIME
            </div>
            <label className="block text-xs font-bold uppercase tracking-wide text-destructive">
              Explain why you are late (required)
            </label>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Please explain why you are this late…"
              rows={4}
              className="w-full rounded-lg glass-chip px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
            />
            <button
              disabled={busy || reason.trim().length === 0}
              onClick={async () => {
                await submit("absent", reason.trim());
                if (isVideoDay) {
                  // no meeting to join — trainee lands on the panel and watches the video
                } else if (meetingLink) {
                  window.open(meetingLink, "_blank", "noopener,noreferrer");
                }
              }}
              className="w-full rounded-lg btn-glossy px-4 py-3 text-sm font-bold uppercase tracking-wide disabled:opacity-50"
            >
              {reason.trim().length === 0
                ? "Fill in an explanation to continue"
                : isVideoDay
                ? "Submit and watch the video"
                : "Go to meeting"}
            </button>
          </div>
        )}


        {phase.phase === "unscheduled" && (
          <div className="text-center space-y-3">
            <p className="text-sm text-muted-foreground">No meeting time is configured for today.</p>
            <button onClick={onLogout} className="rounded-lg glass-chip px-4 py-2 text-sm">Back to login</button>
          </div>
        )}

        {phase.phase === "before" && yesterdayAvailable ? (
          <button
            onClick={openYesterday}
            className="w-full rounded-lg btn-glossy px-4 py-3 text-sm font-bold uppercase tracking-wide"
          >
            View yesterday's score
          </button>
        ) : (
          <button onClick={onLogout} className="w-full text-[11px] uppercase tracking-widest text-muted-foreground hover:text-primary transition">
            Log out
          </button>
        )}
      </div>
      {yOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          onClick={() => setYOpen(false)}
        >
          <div
            className="relative w-full max-w-6xl max-h-[92vh] flex flex-col rounded-2xl border border-white/60 bg-white shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 px-4 py-3 border-b bg-blue-50">
              <p className="inline-flex items-center gap-2 text-sm font-bold text-blue-800">
                <Megaphone className="h-4 w-4" /> Yesterday{yData ? ` — Day ${yData.day}` : ""} evaluation score
              </p>
              <div className="flex items-center gap-2">
                {traineeId && (
                  <button
                    type="button"
                    onClick={() => setRepeatedOpen(true)}
                    className="rounded-md border border-red-300 bg-white px-2 py-1 text-xs inline-flex items-center gap-1 text-red-700 hover:bg-red-50"
                  >
                    <AlertTriangle className="h-3.5 w-3.5" /> Repeated mistakes
                  </button>
                )}
                <button
                  onClick={() => setYOpen(false)}
                  className="rounded-md border bg-white px-2 py-1 text-xs inline-flex items-center gap-1 hover:bg-slate-50"
                >
                  <X className="h-3.5 w-3.5" /> Close
                </button>
              </div>

            </div>
            <div className="flex-1 overflow-auto p-3 space-y-4 bg-white text-black">
              {yLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
              {!yLoading && yData && (
                <>
                  {yData.snapshot ? (
                    <ScoreTable snapshot={yData.snapshot} height="55vh" />
                  ) : (
                    <div className="rounded border border-dashed p-4 text-sm text-muted-foreground text-center">
                      Coach hasn't published Day {yData.day} score yet.
                    </div>
                  )}
                  <div>
                    <h3 className="mb-2 text-sm font-bold uppercase tracking-wide text-red-700">My Mistakes — Day {yData.day}</h3>
                    {!yData.finalized ? (
                      <p className="text-sm text-muted-foreground">Coach hasn't finished evaluating Day {yData.day} yet.</p>
                    ) : yData.mistakes.length === 0 ? (
                      <p className="text-sm text-muted-foreground">No mistakes recorded for this day.</p>
                    ) : (
                      <div className="grid gap-3 md:grid-cols-2">
                        {Object.entries(yData.mistakes.reduce<Record<string, (string | null)[]>>((acc, m) => {
                          (acc[m.title] ||= []).push(m.url);
                          return acc;
                        }, {})).map(([title, urls]) => {
                          const photos = urls.filter((u): u is string => !!u);
                          const note = yData.mistakes.find((x) => x.title === title && x.note)?.note;
                          return (
                            <div key={title} className="rounded border p-2">
                              {photos.length > 0 ? (
                                <div className="mb-2 flex flex-wrap gap-2">
                                  {photos.map((u, i) => (
                                    <button key={i} type="button" onClick={(e) => { e.stopPropagation(); setYLightbox(u); }} className="block">
                                      <StoredImage src={u} alt={title} className="h-24 w-24 object-cover rounded cursor-zoom-in hover:opacity-90" />
                                    </button>
                                  ))}
                                </div>
                              ) : (
                                <div className="mb-2 rounded border border-dashed bg-muted/40 p-3 text-center text-xs text-muted-foreground">
                                  No photo — recorded by coach
                                </div>
                              )}
                              <p className="text-sm">{title}</p>
                              {note && <p className="mt-1 text-xs text-muted-foreground whitespace-pre-wrap">{note}</p>}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
          {yLightbox && <Lightbox src={yLightbox} onClose={() => setYLightbox(null)} />}
        </div>
      )}
      {repeatedOpen && traineeId && (
        <AllMistakesModal
          traineeId={traineeId}
          onClose={() => setRepeatedOpen(false)}
          onZoom={setRepeatedLightbox}
          finalizedDays={finalizedDays ?? new Set<number>()}
          repeatedOnly
        />
      )}
      {repeatedLightbox && <Lightbox src={repeatedLightbox} onClose={() => setRepeatedLightbox(null)} />}
      {gateOpen && traineeId && pendingStatus && (
        <RepeatedMistakesGate
          traineeId={traineeId}
          finalizedDays={finalizedDays ?? new Set<number>()}
          onCancel={() => { setGateOpen(false); setPendingStatus(null); }}
          onConfirm={(explanation) => {
            const s = pendingStatus;
            setGateOpen(false);
            setPendingStatus(null);
            // Persist the trainee's explanation on today's attendance row so
            // coaches can review it in the admin Mistake Report.
            (async () => {
              try {
                const ws = getWsId();
                const { data: att } = await supabase
                  .from("attendance")
                  .select("id")
                  .eq("workspace_id", ws)
                  .eq("trainee_id", traineeId)
                  .order("date", { ascending: false })
                  .limit(1)
                  .maybeSingle();
                if (att?.id) {
                  await supabase
                    .from("attendance")
                    .update({ repeated_mistakes_explanation: explanation })
                    .eq("id", att.id);
                }
              } catch { /* ignore */ }
            })();
            if (s) void submit(s, explanation ? `Repeated-mistakes explanation: ${explanation}` : undefined);
          }}
        />
      )}
    </div>
  );
}

function AttendanceBanner({
  attendance,
  meetingLink,
  videoUrl,
  absentBlocks,
  traineeCountry,
}: {
  attendance: import("@/lib/attendance").AttendanceRow;
  meetingLink: string;
  videoUrl?: string;
  absentBlocks: boolean;
  traineeCountry?: string | null;
}) {
  const tone =
    attendance.status === "present" ? "border-emerald-300/60 bg-emerald-50/70 text-emerald-900"
      : attendance.status === "late" ? "border-amber-300/60 bg-amber-50/70 text-amber-900"
      : "border-red-300/60 bg-red-50/70 text-red-900";
  const label =
    attendance.status === "present" ? "Present"
      : attendance.status === "late" ? "Late"
      : "Absent";
  return (
    <div className={`rounded-lg border ${tone} px-3 py-2 text-xs flex items-center justify-between gap-3`}>
      <div className="min-w-0">
        <span className="font-semibold">✓ Checked in — {label}</span>
        <span className="ml-2 opacity-80">{formatCheckIn(attendance.checked_in_at, traineeCountry)}</span>
        {absentBlocks && (
          <div className="mt-1 opacity-90">Checklists are locked today because your attendance is marked absent.</div>
        )}
      </div>
      {videoUrl ? (
        <a
          href={videoUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="shrink-0 rounded-md glass-chip px-2.5 py-1 font-semibold"
        >
          Rewatch the video
        </a>
      ) : meetingLink && attendance.status !== "absent" && (
        <a href={meetingLink} target="_blank" rel="noopener noreferrer"
          className="shrink-0 rounded-md glass-chip px-2.5 py-1 font-semibold">
          Rejoin meeting
        </a>
      )}
    </div>
  );
}

function ChoicePickerModal({
  assignment,
  slot,
  picks,
  onClose,
  onPick,
}: {
  assignment: AssignmentDef;
  slot: AssignmentSlot;
  picks: AssignmentPicks;
  onClose: () => void;
  onPick: (choice: NonNullable<AssignmentDef["choices"][number]>) => void;
}) {
  const cur = getSlotPick(picks, assignment.id, slot.id);
  const currentTitle = resolveAssignmentPickTitle(assignment, cur);
  const otherPicks = assignment.uniquePerSlot && assignment.slots.length > 1
    ? assignment.slots
        .filter((s) => s.id !== slot.id)
        .map((s) => {
          const pick = getSlotPick(picks, assignment.id, s.id);
          return { label: s.label, value: resolveAssignmentPickTitle(assignment, pick), choiceId: pick.choiceId };
        })
        .filter((o) => o.value)
    : [];
  const blockedTitles = new Set(otherPicks.map((o) => o.value as string));
  const blockedIds = new Set(otherPicks.map((o) => o.choiceId).filter(Boolean) as string[]);
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
      <div className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-lg bg-card shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="border-b p-4 flex items-start justify-between gap-2">
          <div>
            <h2 className="text-xl font-extrabold">
              {assignment.title} — Choose {slot.label}
            </h2>
            <p className="text-xs text-muted-foreground mt-1">
              Pick one. You can change it up to {assignment.maxChanges} times. Used so far: {cur.changes}/{assignment.maxChanges}.
              {otherPicks.length > 0 && (
                <> (Already taken: {otherPicks.map((o) => `"${o.value}" (${o.label})`).join(", ")} — must be different.)</>
              )}
            </p>
          </div>
          <button onClick={onClose} aria-label="Close"><X className="h-5 w-5" /></button>
        </div>
        <div className="overflow-auto p-4 grid gap-2 md:grid-cols-2">
          {assignment.choices.map((c) => {
            const isCurrent = (c.id && c.id === cur.choiceId) || c.title === currentTitle;
            const disabled = (!!c.id && blockedIds.has(c.id)) || blockedTitles.has(c.title);
            return (
              <button
                key={c.id || c.title}
                onClick={() => !disabled && onPick(c)}
                disabled={disabled}
                className={`text-left rounded border p-2 text-xs transition ${
                  isCurrent ? "border-primary bg-primary/10 ring-2 ring-primary"
                  : disabled ? "opacity-40 cursor-not-allowed"
                  : "hover:bg-muted cursor-pointer"
                }`}
              >
                <span className="mr-1.5">{isCurrent ? "☑" : "☐"}</span>
                <span className="font-bold">{c.title}</span>
                <p className="mt-0.5 text-[11px] text-muted-foreground leading-snug">{c.description}</p>
              </button>
            );
          })}
          {assignment.choices.length === 0 && (
            <p className="text-xs text-muted-foreground text-center py-6 col-span-full">
              No choices configured for this assignment.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------- ALL MISTAKES MODAL ----------------

function AllMistakesModal({
  traineeId,
  onClose,
  onZoom,
  finalizedDays,
  repeatedOnly = false,
}: {
  traineeId: string;
  onClose: () => void;
  onZoom: (url: string) => void;
  finalizedDays: Set<number>;
  repeatedOnly?: boolean;
}) {
  const DAYS = [1, 2, 3, 4, 5];
  const [tab, setTab] = useState<number | "summary">(repeatedOnly ? "summary" : 1);
  const [myEvals, setMyEvals] = useState<any[]>([]);
  const [allEvals, setAllEvals] = useState<any[]>([]);
  const [trainees, setTrainees] = useState<any[]>([]);
  const [startDate, setStartDate] = useState<string>("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const ws = getWsId();
      const [ev, tr, sch] = await Promise.all([
        supabase.from("admin_evaluations").select("*").eq("workspace_id", ws),
        supabase.from("trainees").select("id, source_id").eq("workspace_id", ws),
        supabase.from("training_schedule").select("*").eq("workspace_id", ws).order("created_at", { ascending: false }).limit(1).maybeSingle(),
      ]);
      setAllEvals(ev.data || []);
      setMyEvals((ev.data || []).filter((e: any) => e.trainee_id === traineeId));
      setTrainees(tr.data || []);
      setStartDate(sch.data?.start_date || "");
      setLoading(false);
    })();
  }, [traineeId]);

  const dayMistakes = (d: number): MistakeItem[] => {
    const items: MistakeItem[] = [];
    myEvals.filter((e) => Number(e.day_number) === d).forEach((row: any) => {
      const imgs = normalizeMistakeImages(row.mistake_images);
      const corr: string[] = Array.isArray(row.corrections) ? row.corrections : [];
      const customTitle = imgs["__custom_correction_title__"]?.[0];
      delete imgs["__custom_correction_title__"];
      const notesByTitle: Record<string, string> = {};
      Object.entries(imgs).forEach(([k, arr]) => {
        if (k.endsWith("__note") && arr[0]) notesByTitle[k.slice(0, -"__note".length)] = arr[0];
      });
      if (notesByTitle["__custom_correction__"] && customTitle) {
        notesByTitle[customTitle] = notesByTitle[customTitle]
          ? `${notesByTitle[customTitle]}\n${notesByTitle["__custom_correction__"]}`
          : notesByTitle["__custom_correction__"];
        delete notesByTitle["__custom_correction__"];
      }
      corr.forEach((title) => {
        const urls = imgs[title] || [];
        if (urls.length === 0) items.push({ title, url: null });
        else urls.forEach((u) => items.push({ title, url: u }));
      });
      Object.entries(imgs).forEach(([title, urls]) => {
        if (corr.includes(title)) return;
        if (title.endsWith("__note")) return;
        if (title === "__custom_correction__" && customTitle) {
          urls.forEach((u) => items.push({ title: customTitle, url: u }));
          return;
        }
        urls.forEach((u) => items.push({ title, url: u }));
      });
      if (customTitle && !imgs["__custom_correction__"] && !corr.includes(customTitle)) {
        items.push({ title: customTitle, url: null });
      }
      items.forEach((it) => { if (notesByTitle[it.title]) it.note = notesByTitle[it.title]; });
    });
    return items;
  };

  const evalsByDay = useMemo(() => {
    const m: Record<number, any[]> = {};
    allEvals.forEach((e) => { (m[Number(e.day_number)] ||= []).push(e); });
    return m;
  }, [allEvals]);

  const repeatBadge = (sourceId: string, day: number, correction: string): string => {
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

  const renderSummaryDay = (day: number) => {
    const evs = evalsByDay[day] || [];
    const agg: Record<string, string[]> = {};
    evs.forEach((e) => {
      const t = trainees.find((x) => x.id === e.trainee_id);
      if (!t) return;
      (e.corrections || []).forEach((c: string) => {
        const badge = repeatBadge(t.source_id, day, c);
        if (repeatedOnly && !badge) return;
        agg[c] = agg[c] || [];
        agg[c].push(t.source_id + badge);
      });
    });
    const date = startDate ? dayDateString(startDate, day) : "";
    if (repeatedOnly && Object.keys(agg).length === 0) return null;
    return (
      <div key={day} className="rounded-lg border bg-card p-4 shadow-sm">
        <p className="font-bold mb-2">{date} REPORT — DAY {day}</p>
        {Object.keys(agg).length === 0 ? (
          <p className="text-sm text-muted-foreground">No mistakes recorded.</p>
        ) : (
          <div className="space-y-3">
            {Object.entries(agg).map(([c, ids]) => (
              <div key={c}>
                <p className="text-sm font-bold">{c}</p>
                <p className="text-sm font-mono text-muted-foreground">{ids.join(" | ")}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  const renderDayTab = (d: number) => {
    if (!finalizedDays.has(d)) {
      return (
        <div className="rounded-lg border border-dashed bg-muted/40 p-6 text-center text-sm text-muted-foreground">
          Your coach hasn't finished evaluating Day {d} yet.
          <br />MY MISTAKES for Day {d} will appear once they mark it done.
        </div>
      );
    }
    const items = dayMistakes(d);
    if (items.length === 0) {
      return <p className="text-sm text-muted-foreground text-center py-6">No mistakes recorded for Day {d}. </p>;
    }
    const grouped = items.reduce<Record<string, (string | null)[]>>((acc, m) => {
      (acc[m.title] ||= []).push(m.url);
      return acc;
    }, {});
    return (
      <div className="grid gap-4 md:grid-cols-2">
        {Object.entries(grouped).map(([title, urls]) => {
          const photos = urls.filter((u): u is string => !!u);
          const note = items.find((x) => x.title === title && x.note)?.note;
          return (
            <div key={title} className="rounded border p-2">
              {photos.length > 0 ? (
                <div className="mb-2 flex flex-wrap gap-2">
                  {photos.map((u, i) => (
                    <button key={i} type="button" onClick={() => onZoom(u)} className="block">
                      <StoredImage src={u} alt={title} className="h-24 w-24 object-cover rounded cursor-zoom-in hover:opacity-90" />
                    </button>
                  ))}
                </div>
              ) : (
                <div className="mb-2 rounded border border-dashed bg-muted/40 p-3 text-center text-xs text-muted-foreground">
                  No photo — recorded by coach
                </div>
              )}
              <p className="text-sm">{title}</p>
              {note && <p className="mt-1 text-xs text-muted-foreground whitespace-pre-wrap">{note}</p>}
            </div>
          );
        })}
      </div>
    );
  };

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={onClose}>
      <div
        className="relative w-full max-w-5xl max-h-[92vh] flex flex-col rounded-2xl border border-white/60 bg-white shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b bg-gradient-to-r from-red-50 to-white">
          <h2 className="text-lg font-extrabold text-red-700 inline-flex items-center gap-2">
            <AlertTriangle className="h-5 w-5" /> {repeatedOnly ? "REPEATED MISTAKES" : "ALL MISTAKES"}
          </h2>
          <button onClick={onClose} className="rounded-md border bg-white px-2 py-1 text-xs inline-flex items-center gap-1 hover:bg-slate-50">
            <X className="h-3.5 w-3.5" /> Close
          </button>
        </div>
        {!repeatedOnly && (
          <div className="flex flex-wrap gap-1 px-3 pt-3 border-b bg-slate-50">
            {DAYS.map((d) => (
              <button
                key={d}
                onClick={() => setTab(d)}
                className={`px-3 py-2 text-xs font-bold rounded-t-md border border-b-0 ${
                  tab === d ? "bg-white text-primary border-slate-300" : "bg-transparent text-slate-600 border-transparent hover:bg-white/60"
                }`}
              >
                DAY {d}
              </button>
            ))}
            <button
              onClick={() => setTab("summary")}
              className={`px-3 py-2 text-xs font-bold rounded-t-md border border-b-0 ${
                tab === "summary" ? "bg-white text-primary border-slate-300" : "bg-transparent text-slate-600 border-transparent hover:bg-white/60"
              }`}
            >
              SUMMARY
            </button>
          </div>
        )}
        <div className="flex-1 overflow-auto p-4 bg-white">
          {loading ? (
            <p className="text-sm text-muted-foreground text-center py-8">Loading…</p>
          ) : tab === "summary" ? (
            <div className="space-y-3">
              <div className="rounded-lg bg-muted p-3 text-sm">
                {repeatedOnly
                  ? "Monitor your mistakes, if you committed the same mistake 3 times, you are subject for removal already. ⚠️ = did the same mistake twice, ❌ = did the same three or more times."
                  : `Per-day mistake reports across the training, ordered Day 1 → Day ${DAYS.length}. Repeat offenders are flagged: ⚠️ = same mistake twice, ❌ = three or more times.`}
              </div>
              {(() => {
                const rendered = DAYS.map((d) => renderSummaryDay(d)).filter(Boolean);
                if (repeatedOnly && rendered.length === 0) {
                  return <p className="text-sm text-muted-foreground text-center py-6">No repeated mistakes yet.</p>;
                }
                return rendered;
              })()}
            </div>
          ) : (
            renderDayTab(tab as number)
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

function LoginScreenshotModal({
  onClose,
  onSaved,
  onRequestApproval,
  attendanceId,
  expectedEmails,
}: {
  onClose: () => void;
  onSaved: (url: string) => void;
  onRequestApproval: () => void;
  attendanceId: string;
  expectedEmails: string[];
}) {
  const dualMode = expectedEmails.length >= 2;
  type Verdict = {
    emailFilled: boolean;
    passwordFilled: boolean;
    isLoginPage: boolean;
    detectedEmail?: string;
    detectedEmails?: string[];
    formsCount?: number;
    matchedExpected?: string[];
    nearMatchedExpected?: { expected: string; detected: string }[];
    emailMatch?: boolean;
    emailNearMatch?: boolean;
    closestExpected?: string | null;
    hasExpected?: boolean;
  };
  type Slot = {
    file: File | null;
    preview: string | null;
    checking: boolean;
    verdict: Verdict | null;
  };
  const emptySlot: Slot = { file: null, preview: null, checking: false, verdict: null };
  const [slot1, setSlot1] = useState<Slot>(emptySlot);
  const [slot2, setSlot2] = useState<Slot>(emptySlot);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [askingCoach, setAskingCoach] = useState(false);
  // Verification disabled — accept any uploaded screenshot.

  // Seed failedAttempts from persisted attempts for today so the
  // "talk to coach" trigger is cumulative across reloads.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { data } = await supabase
          .from("attendance")
          .select("login_screenshot_attempts")
          .eq("id", attendanceId)
          .single();
        const arr = Array.isArray((data as any)?.login_screenshot_attempts)
          ? (data as any).login_screenshot_attempts
          : [];
        // Only count failures since the last "reset" marker (added when
        // the trainee asks the coach for help). This keeps history for
        // coach review but gives the trainee a fresh 3-attempt window.
        let lastReset = -1;
        for (let i = arr.length - 1; i >= 0; i--) {
          if (arr[i]?.type === "reset") { lastReset = i; break; }
        }
        const recent = lastReset >= 0 ? arr.slice(lastReset + 1) : arr;
        const failed = recent.filter((e: any) => e && e.ok === false).length;
        if (!cancelled) setFailedAttempts(failed);
      } catch { /* non-fatal */ }
    })();
    return () => { cancelled = true; };
  }, [attendanceId]);

  const readAsDataUrl = (f: File) =>
    new Promise<string>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result || ""));
      r.onerror = () => reject(new Error("Failed to read image"));
      r.readAsDataURL(f);
    });

  const handleFile = async (
    which: 1 | 2,
    f: File | null,
  ) => {
    setError(null);
    const setSlot = which === 1 ? setSlot1 : setSlot2;
    if (!f) { setSlot(emptySlot); return; }
    try {
      const dataUrl = await readAsDataUrl(f);
      // Verification disabled — accept whatever the trainee uploads.
      const verdict: Verdict = {
        emailFilled: true,
        passwordFilled: true,
        isLoginPage: true,
        detectedEmails: [],
        matchedExpected: expectedEmails.slice(),
        nearMatchedExpected: [],
        emailMatch: true,
        emailNearMatch: false,
        closestExpected: expectedEmails[0] || null,
        hasExpected: expectedEmails.length > 0,
        formsCount: expectedEmails.length >= 2 ? 2 : 1,
      };
      setSlot({ file: f, preview: dataUrl, checking: false, verdict });
    } catch (e: any) {
      setSlot((s) => ({ ...s, checking: false }));
      setError(e?.message || "Could not read the image. Try again.");
    }
  };


  // Aggregate matches across both slots.
  const allMatched = new Set<string>();
  for (const s of [slot1, slot2]) {
    if (s.verdict?.matchedExpected) s.verdict.matchedExpected.forEach((e) => allMatched.add(e));
  }
  const missingExpected = expectedEmails.filter((e) => !allMatched.has(e));
  // Distinguish "truly missing" (that account's login form is not in any
  // uploaded photo) from "incorrect" (a login form for that slot IS present
  // but the email doesn't match the expected TU email). We treat it as
  // incorrect when either the AI reported a near-match against that expected
  // email, or the total detected login emails across all slots covers every
  // expected account (so the form is there — the email is just wrong).
  const detectedTotal = [slot1, slot2].reduce(
    (n, s) => n + (s.verdict?.detectedEmails?.length || 0),
    0,
  );
  const missingDetails = missingExpected.map((e) => {
    const idx = expectedEmails.indexOf(e);
    const label = idx === 0 ? "TU1" : idx === 1 ? "TU2" : `TU${idx + 1}`;
    const near = [slot1, slot2].find((s) =>
      s.verdict?.nearMatchedExpected?.some((n) => n.expected === e),
    );
    const incorrect = !!near || detectedTotal >= expectedEmails.length;
    return { email: e, label, incorrect };
  });
  const anyIncorrect = missingDetails.some((m) => m.incorrect);
  const anyUploaded = !!slot1.file || !!slot2.file;
  const uploadedSlots = [slot1, slot2].filter((s) => !!s.file);
  const allUploadedValid = uploadedSlots.every(
    (s) => !!s.verdict && s.verdict.isLoginPage && s.verdict.emailFilled && s.verdict.passwordFilled,
  );
  const checking = slot1.checking || slot2.checking;
  const canSubmit =
    anyUploaded
    && !checking
    && !submitting
    && allUploadedValid
    && missingExpected.length === 0;

  const submit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    try {
      const files = [slot1.file, slot2.file].filter(Boolean) as File[];
      const urls: string[] = [];
      for (const f of files) {
        const u = await uploadImage("screenshots", f, "login");
        urls.push(u);
      }
      await supabase
        .from("attendance")
        .update({
          login_screenshot_url: urls[0],
          login_screenshot_approval: "approved",
          login_screenshot_pending_approval: false,
          login_screenshot_decline_note: null,
        } as any)
        .eq("id", attendanceId);
      try {
        const { logEvent } = await import("@/lib/attendance");
        const { data: att } = await supabase
          .from("attendance")
          .select("trainee_id, date, day_number, snapshot_full_name, snapshot_email, snapshot_country")
          .eq("id", attendanceId)
          .maybeSingle();
        if (att) {
          const detected = (slot1.verdict?.detectedEmails || []).concat(slot2.verdict?.detectedEmails || []);
          await logEvent({
            traineeId: (att as any).trainee_id,
            date: (att as any).date,
            day: (att as any).day_number,
            eventType: "screenshot_auto_approved",
            actorType: "system",
            actorName: "OCR verifier",
            snapshot: {
              full_name: (att as any).snapshot_full_name,
              email: (att as any).snapshot_email,
              country: (att as any).snapshot_country,
            },
            details: {
              screenshot_url: urls[0],
              slot_count: files.length,
              detected_emails: detected,
              matched_expected: (slot1.verdict?.matchedExpected || []).concat(slot2.verdict?.matchedExpected || []),
            },
          });
        }
      } catch { /* non-fatal */ }
      onSaved(urls[0]);
    } catch (e: any) {
      setError(e?.message || "Upload failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const showReachOut = failedAttempts >= 3;

  const requestApproval = async () => {
    if (askingCoach) return;
    setAskingCoach(true);
    try {
      // Upload whatever candidate screenshots exist so the coach can review them.
      let uploadedUrl: string | null = null;
      const files = [slot1.file, slot2.file].filter(Boolean) as File[];
      for (const f of files) {
        try {
          const u = await uploadImage("screenshots", f, "login");
          if (!uploadedUrl) uploadedUrl = u;
        } catch { /* non-fatal */ }
      }
      const detected =
        (slot1.verdict?.detectedEmails || []).concat(slot2.verdict?.detectedEmails || []).join(", ")
        || slot1.verdict?.detectedEmail || slot2.verdict?.detectedEmail || null;
      await supabase
        .from("attendance")
        .update({
          login_screenshot_pending_approval: true,
          login_screenshot_approval: null,
          login_screenshot_detected_email: detected,
          login_screenshot_decline_note: null,
          ...(uploadedUrl ? { login_screenshot_url: uploadedUrl } : {}),
        } as any)
        .eq("id", attendanceId);
      try {
        const { logEvent } = await import("@/lib/attendance");
        const { data: att } = await supabase
          .from("attendance")
          .select("trainee_id, date, day_number, snapshot_full_name, snapshot_email, snapshot_country")
          .eq("id", attendanceId)
          .maybeSingle();
        if (att) {
          await logEvent({
            traineeId: (att as any).trainee_id,
            date: (att as any).date,
            day: (att as any).day_number,
            eventType: "screenshot_pending",
            actorType: "trainee",
            actorId: (att as any).trainee_id,
            actorName: (att as any).snapshot_full_name,
            snapshot: {
              full_name: (att as any).snapshot_full_name,
              email: (att as any).snapshot_email,
              country: (att as any).snapshot_country,
            },
            details: {
              screenshot_url: uploadedUrl,
              detected_email: detected,
              failed_attempts: failedAttempts,
            },
          });
        }
      } catch { /* non-fatal */ }
      // Reset the failed-attempts counter by appending a reset marker.
      // History is preserved for the coach; the trainee gets a fresh
      // 3-attempt window next time the modal reopens.
      try {
        const { data: cur } = await supabase
          .from("attendance")
          .select("login_screenshot_attempts")
          .eq("id", attendanceId)
          .single();
        const arr = Array.isArray((cur as any)?.login_screenshot_attempts)
          ? (cur as any).login_screenshot_attempts
          : [];
        await supabase
          .from("attendance")
          .update({
            login_screenshot_attempts: [...arr, { type: "reset", at: new Date().toISOString() }],
          } as any)
          .eq("id", attendanceId);
      } catch { /* non-fatal */ }
      setFailedAttempts(0);
      onRequestApproval();
    } catch (e: any) {
      setError(e?.message || "Could not reach coach. Please try again.");
    } finally {
      setAskingCoach(false);
    }
  };

  const SlotBlock = ({
    which,
    label,
    expectedEmail,
    slot,
  }: {
    which: 1 | 2;
    label: string;
    expectedEmail: string | null;
    slot: Slot;
  }) => {
    const v = slot.verdict;
    const wrong = !!v && (!v.isLoginPage || !v.emailFilled || !v.passwordFilled);
    const matchedThis = expectedEmail && v?.matchedExpected?.includes(expectedEmail);
    const nearThis = expectedEmail && v?.nearMatchedExpected?.find((n) => n.expected === expectedEmail);
    return (
      <div className="rounded-lg border border-slate-200 p-3 space-y-2 bg-white">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wide text-slate-700">{label}</span>
          {expectedEmail && (
            <span className="text-[10px] text-slate-500 truncate max-w-[60%]" title={expectedEmail}>
              {expectedEmail}
            </span>
          )}
        </div>
        <input
          type="file"
          accept="image/*"
          onChange={(e) => handleFile(which, e.target.files?.[0] || null)}
          className="block w-full text-xs file:mr-3 file:rounded-md file:border-0 file:bg-primary file:text-primary-foreground file:px-3 file:py-2 file:font-semibold hover:file:bg-primary/90"
        />
        {slot.preview && (
          <div className="rounded-md border overflow-hidden bg-slate-50">
            <img src={slot.preview} alt="preview" className="w-full max-h-48 object-contain" />
          </div>
        )}
        {slot.file && (
          <div className="rounded-md border border-emerald-400 bg-emerald-50 px-2 py-1.5 text-[11px] font-bold text-emerald-800">
            ✓ Uploaded
          </div>
        )}
      </div>
    );
  };

  return createPortal(
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={onClose}>
      <div className="w-full max-w-xl max-h-[92vh] overflow-auto rounded-2xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b bg-red-50">
          <h2 className="text-base font-extrabold text-red-700 inline-flex items-center gap-2">
            <Camera className="h-5 w-5" />
            {dualMode ? "Upload your Login Screenshots (TU1 & TU2)" : "Upload your Login Screenshot"}
          </h2>
          <button onClick={onClose} className="rounded-md border bg-white px-2 py-1 text-xs hover:bg-slate-50">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="p-4 space-y-3 text-sm">
          <div className="rounded-lg border-2 border-amber-400 bg-amber-50 p-3 text-amber-900 text-xs leading-relaxed">
            <p className="font-bold mb-1">Instructions</p>
            <ol className="list-decimal pl-4 space-y-1">
              <li>Go to <b>talkytimes.com</b>.</li>
              <li>Input your login details (Do not remove your source ID infront of TU's email).</li>
              <li>Take a screenshot BEFORE clicking Log in — make sure the whole page is visible.</li>
              <li>The <b>Email Address</b> field must show your TU email with source ID.</li>
              <li>The <b>Password</b> field must show the filled password (dots).</li>
              {dualMode && (
                <li>
                  You have <b>2 accounts (TU1 & TU2)</b>. Upload one screenshot per account, OR
                  upload a single screenshot that shows BOTH login forms — either works.
                </li>
              )}
            </ol>
          </div>

          <div className={dualMode ? "grid grid-cols-1 sm:grid-cols-2 gap-3" : ""}>
            <SlotBlock which={1} label="TU1 Screenshot" expectedEmail={expectedEmails[0] || null} slot={slot1} />
            {dualMode && (
              <SlotBlock which={2} label="TU2 Screenshot (optional if TU1 photo shows both)" expectedEmail={expectedEmails[1] || null} slot={slot2} />
            )}
          </div>

          {anyUploaded && (
            <div className="rounded-md border border-emerald-400 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800">
              ✓ Screenshot uploaded. Click Submit to send it to your coach.
            </div>
          )}

          {error && (
            <div className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800">{error}</div>
          )}

          {showReachOut ? (
            <div className="space-y-2 rounded-lg border-2 border-amber-500 bg-amber-50 p-3">
              <p className="text-sm font-bold leading-relaxed text-amber-900">
                Your coach will check your screenshot later, make sure to message
                him explaining the error you got and send the screenshot you are
                trying to upload.
              </p>
              <button
                type="button"
                onClick={requestApproval}
                disabled={askingCoach || !anyUploaded}
                className="w-full rounded-lg bg-amber-600 text-white px-4 py-3 text-sm font-extrabold uppercase tracking-wide disabled:opacity-50 hover:bg-amber-700 transition"
              >
                {askingCoach ? "Sending…" : "I WILL MESSAGE MY COACH NOW"}
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={!canSubmit}
              onClick={submit}
              className="w-full rounded-lg bg-emerald-600 text-white px-4 py-3 text-sm font-extrabold uppercase tracking-wide disabled:opacity-50 disabled:cursor-not-allowed hover:bg-emerald-700 transition"
            >
              {submitting ? "Uploading…" : "Submit"}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
