import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { TimeSimulator } from "@/components/TimeSimulator";
import { getSetting } from "@/lib/settings";
import { DEFAULT_SCHEDULE, type ScheduleConfig } from "@/lib/schedule";
import { ROOT_WS_ID, ROOT_WS_SLUG, setTraineeWs, clearTraineeWs } from "@/lib/workspace";
import { fetchAttendanceForDate, todayDateForTrainee } from "@/lib/attendance";
import { useTimeSim } from "@/stores/timeSim";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "ATTENDANCE & CHECKLISTS" },
      { name: "description", content: "Trainee daily task checklist portal." },
    ],
  }),
  component: LoginPage,
});

function maskEmail(email: string): string {
  const [user, domain] = email.split("@");
  if (!user || !domain) return email;
  const visible = user.slice(0, 5);
  const masked = "*".repeat(Math.max(user.length - 5, 5));
  return `${visible}${masked}@${domain}`;
}

function LoginPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [hintModal, setHintModal] = useState<{ name: string; email: string }[] | null>(null);
  const [simOpen, setSimOpen] = useState(false);
  const [traineeCountry, setTraineeCountry] = useState<string>("PH");
  const clicks = useRef<number[]>([]);
  const [wsCode, setWsCode] = useState("");
  const [wsCodeOpen, setWsCodeOpen] = useState(false);
  const [absentBlock, setAbsentBlock] = useState<string | null>(null);

  useEffect(() => {
    // Root landing → default to root workspace context so queries below are scoped.
    clearTraineeWs();
    setTraineeWs(ROOT_WS_ID, ROOT_WS_SLUG);
    // Always clear any active time-spoofing when returning to the login page,
    // so spoofing never persists across sessions and cannot corrupt real
    // attendance records. Coaches must re-open the simulator and press Save
    // each time they want to spoof.
    useTimeSim.getState().set({ enabled: false });
    (async () => {
      const sched = await getSetting<ScheduleConfig>("schedule_config");
      setTraineeCountry(sched?.trainee_country || DEFAULT_SCHEDULE.trainee_country);
    })();
  }, []);

  const onTitleClick = () => {
    const now = Date.now();
    clicks.current = [...clicks.current.filter((t) => now - t < 1500), now];
    if (clicks.current.length >= 5) {
      clicks.current = [];
      setSimOpen(true);
    }
  };

  const doLogin = async () => {
    const { data, error } = await supabase
      .from("trainees")
      .select("id, full_name, claiming_email, country")
      .eq("workspace_id", ROOT_WS_ID)
      .ilike("claiming_email", email.trim())
      .is("removed_at", null)
      .maybeSingle();
    if (error) {
      alert("Error: " + error.message);
      return;
    }
    if (!data) {
      const all = await supabase
        .from("trainees")
        .select("full_name, claiming_email")
        .eq("workspace_id", ROOT_WS_ID)
        .is("removed_at", null)
        .order("full_name", { ascending: true });
      if (all.data && all.data.length > 0) {
        setHintModal(
          all.data.map((t) => ({
            name: t.full_name,
            email: maskEmail(t.claiming_email),
          })),
        );
      } else {
        alert("Email not found.");
      }
      return;
    }
    let resolvedCountry = traineeCountry || DEFAULT_SCHEDULE.trainee_country;
    // Block login if the trainee is ABSENT for today.
    try {
      const sched = await getSetting<ScheduleConfig>("schedule_config");
      resolvedCountry = (data as any).country || sched?.trainee_country || resolvedCountry;
      const today = todayDateForTrainee(sched ?? null, resolvedCountry);
      const att = await fetchAttendanceForDate(data.id, today);
      if (att && att.status === "absent") {
        setAbsentBlock(data.full_name);
        return;
      }
    } catch { /* ignore, fall through */ }
    sessionStorage.setItem("trainee_id", data.id);
    sessionStorage.setItem("trainee_country", resolvedCountry);
    setTraineeWs(ROOT_WS_ID, ROOT_WS_SLUG);
    // Hard reload into the dashboard so the page grabs a fresh server time /
    // attendance phase — avoids stale popups when the tab has been idle.
    if (typeof window !== "undefined") {
      window.location.assign("/dashboard");
    } else {
      navigate({ to: "/dashboard" });
    }
  };

  const attemptLogin = () => {
    if (!email.trim()) return;
    doLogin();
  };

  return (
    <div className="min-h-screen login-bg flex flex-col items-center justify-center p-6">
      <h1
        onClick={onTitleClick}
        className="text-center text-4xl sm:text-5xl md:text-7xl font-normal tracking-tight mb-8 cursor-pointer select-none break-words max-w-full"
      >
        ATTENDANCE & CHECKLISTS
      </h1>
      <form
        onSubmit={(e) => { e.preventDefault(); attemptLogin(); }}
        className="w-full max-w-sm glass-panel p-6 space-y-3"
      >
        <p className="text-xs text-muted-foreground text-center leading-snug">
          Use the <span className="font-semibold text-primary">Gmail address you registered with the company</span>.
        </p>
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="your.email@example.com"
          className="w-full rounded-lg glass-chip px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
        />
        <button
          type="submit"
          className="w-full rounded-lg btn-glossy px-4 py-2 text-sm font-semibold"
        >
          LOGIN NOW
        </button>
      </form>

      <Link to="/admin" className="mt-24 text-xs text-muted-foreground underline hover:text-primary transition">
        admin panel
      </Link>

      {wsCodeOpen && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm glass-panel p-6 space-y-3">
            <h2 className="text-lg font-bold">Enter your workspace code</h2>
            <p className="text-xs text-muted-foreground">Your coach shared a code like <span className="font-mono">coach-marco</span>.</p>
            <input value={wsCode} onChange={(e) => setWsCode(e.target.value)}
              placeholder="workspace slug"
              className="w-full rounded-lg glass-chip px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring" />
            <div className="flex gap-2">
              <button onClick={() => setWsCodeOpen(false)}
                className="flex-1 rounded-lg glass-chip px-3 py-2 text-sm">Cancel</button>
              <button onClick={() => { if (wsCode.trim()) navigate({ to: `/w/${wsCode.trim().toLowerCase()}` as any }); }}
                className="flex-1 rounded-lg btn-glossy px-3 py-2 text-sm font-semibold">Go</button>
            </div>
          </div>
        </div>
      )}

      {hintModal && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4">
          <div className="w-full max-w-md glass-panel p-6">
            <p className="text-sm text-muted-foreground">
              Email not recognized. Did you mean one of these?
            </p>
            <ul className="mt-3 max-h-80 overflow-y-auto divide-y divide-white/10">
              {hintModal.map((h, i) => (
                <li key={i} className="py-2">
                  <p className="font-bold text-sm">{h.name}</p>
                  <p className="font-mono text-xs text-primary">{h.email}</p>
                </li>
              ))}
            </ul>
            <button
              onClick={() => setHintModal(null)}
              className="mt-4 w-full rounded-lg btn-glossy px-3 py-2 text-sm font-semibold"
            >
              OK
            </button>
          </div>
        </div>
      )}

      <TimeSimulator open={simOpen} onClose={() => setSimOpen(false)} />

      {absentBlock && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-md glass-panel p-6 text-center">
            <h2 className="text-xl font-extrabold text-red-700 mb-2">LOGIN BLOCKED</h2>
            <p className="text-sm text-foreground">
              <span className="font-bold">{absentBlock}</span>, your coach has marked you as
              <span className="font-bold text-red-700"> ABSENT </span>
              for today. You cannot log in until tomorrow.
            </p>
            <button
              onClick={() => setAbsentBlock(null)}
              className="mt-4 w-full rounded-lg btn-glossy px-3 py-2 text-sm font-semibold"
            >
              OK
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
