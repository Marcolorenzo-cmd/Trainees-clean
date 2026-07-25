import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import { countryByCode } from "@/lib/tasks";

// Inline the schedule shape to avoid pulling client-only zustand modules
// into this server route.
type ScheduleConfig = {
  trainee_country?: string;
  trainee_times?: Record<number, string>;
};
const DEFAULT_SCHEDULE: ScheduleConfig = {
  trainee_country: "PH",
  trainee_times: { 1: "09:00", 2: "09:00", 3: "09:00", 4: "08:00", 5: "08:00", 6: "08:00" },
};

// Compute the wall-clock time (HH:MM) in a given IANA tz as a UTC ms epoch.
function wallInTzToMs(dateYmd: string, hhmm: string, tz: string): number {
  const [Y, M, D] = dateYmd.split("-").map(Number);
  const [h, m] = hhmm.split(":").map(Number);
  const wallUtcMs = Date.UTC(Y, (M || 1) - 1, D || 1, h || 0, m || 0, 0);
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
  });
  const p = Object.fromEntries(fmt.formatToParts(new Date(wallUtcMs)).map((x) => [x.type, x.value]));
  const asTzMs = Date.UTC(
    Number(p.year), Number(p.month) - 1, Number(p.day),
    p.hour === "24" ? 0 : Number(p.hour),
    Number(p.minute), Number(p.second),
  );
  const offset = asTzMs - wallUtcMs;
  return wallUtcMs - offset;
}

export const Route = createFileRoute("/api/public/hooks/auto-absent")({
  server: {
    handlers: {
      POST: async () => {
        const url = process.env.SUPABASE_URL;
        const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
        if (!url || !serviceKey) {
          return new Response(JSON.stringify({ error: "missing_env" }), { status: 500 });
        }
        const supabase = createClient(url, serviceKey, {
          auth: { autoRefreshToken: false, persistSession: false },
        });

        // Candidates: present/late rows with no screenshot, no coach decision,
        // no auto_absent yet.
        const { data: rows, error } = await supabase
          .from("attendance")
          .select("id, workspace_id, trainee_id, date, day_number, status, login_screenshot_url, login_screenshot_pending_approval, login_screenshot_approval, auto_absent_reason, snapshot_country")
          .in("status", ["present", "late"])
          .is("login_screenshot_url", null)
          .is("login_screenshot_approval", null)
          .is("auto_absent_reason", null)
          .eq("login_screenshot_pending_approval", false);
        if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500 });

        if (!rows || rows.length === 0) {
          return new Response(JSON.stringify({ ok: true, scanned: 0, marked: 0 }), {
            headers: { "Content-Type": "application/json" },
          });
        }

        // Cache schedule per workspace and trainee country per trainee_id.
        const scheduleByWs = new Map<string, ScheduleConfig | null>();
        const countryByTrainee = new Map<string, string | null>();

        const getSchedule = async (ws: string) => {
          if (scheduleByWs.has(ws)) return scheduleByWs.get(ws)!;
          const { data } = await supabase
            .from("app_settings")
            .select("value")
            .eq("workspace_id", ws)
            .eq("key", "schedule_config")
            .maybeSingle();
          const cfg = (data?.value as ScheduleConfig | null) || DEFAULT_SCHEDULE;
          scheduleByWs.set(ws, cfg);
          return cfg;
        };
        const getCountry = async (tid: string | null): Promise<string | null> => {
          if (!tid) return null;
          if (countryByTrainee.has(tid)) return countryByTrainee.get(tid) || null;
          const { data } = await supabase
            .from("trainees").select("country").eq("id", tid).maybeSingle();
          const c = (data?.country as string | null) || null;
          countryByTrainee.set(tid, c);
          return c;
        };

        const now = Date.now();
        const toMark: string[] = [];
        for (const r of rows) {
          if (!r.day_number || !r.workspace_id) continue;
          const sched = await getSchedule(r.workspace_id);
          const start = sched?.trainee_times?.[r.day_number as number];
          if (!start) continue;
          const country =
            r.snapshot_country || (await getCountry(r.trainee_id)) || sched?.trainee_country || "PH";
          const tz = countryByCode(country)?.tz || "UTC";
          // Deadline: 2:00 PM in the trainee's timezone on the attendance date.
          // On-time and late attendees who don't upload a login screenshot by
          // 2pm trainee-time are auto-marked absent.
          const deadline = wallInTzToMs(r.date as string, "14:00", tz);
          if (now >= deadline) toMark.push(r.id as string);
        }


        if (toMark.length > 0) {
          await supabase
            .from("attendance")
            .update({ status: "absent", auto_absent_reason: "no_screenshot" } as any)
            .in("id", toMark);
          // Journal one log entry per auto-marked row so the LOGS tab
          // shows exactly which trainee/day the system moved to absent.
          const marked = rows.filter((r) => toMark.includes(r.id as string));
          const logRows = marked.map((r) => ({
            workspace_id: r.workspace_id,
            trainee_id: r.trainee_id,
            date: r.date,
            day_number: r.day_number ?? null,
            status: "absent",
            attempted_at: new Date().toISOString(),
            meeting_link_used: null,
            reason: "Auto-absent: no login screenshot uploaded by 2pm trainee time",
            snapshot_country: (r as any).snapshot_country ?? null,
            event_type: "auto_absent",
            actor_type: "system",
            actor_name: "Auto-absent cron",
            details: { reason_code: "no_screenshot", deadline_local: "14:00" },

          }));
          try { await supabase.from("attendance_logs").insert(logRows as any); } catch { /* non-fatal */ }
        }

        return new Response(JSON.stringify({ ok: true, scanned: rows.length, marked: toMark.length }), {
          headers: { "Content-Type": "application/json" },
        });
      },
    },
  },
});
