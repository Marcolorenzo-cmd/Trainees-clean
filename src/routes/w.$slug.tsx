import { Outlet, createFileRoute, useLocation, useNavigate, useParams } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { TimeSimulator } from "@/components/TimeSimulator";
import { setTraineeWs, resolveWorkspaceBySlug, setCoachWs, setRootAdmin, loadCoachProfile, clearTraineeWs, adminOkKey } from "@/lib/workspace";
import { fetchAttendanceForDate, todayDateForTrainee } from "@/lib/attendance";
import { getSetting } from "@/lib/settings";
import { DEFAULT_SCHEDULE, type ScheduleConfig } from "@/lib/schedule";

export const Route = createFileRoute("/w/$slug")({
  head: () => ({ meta: [{ title: "ATTENDANCE & CHECKLISTS" }] }),
  component: WorkspaceLogin,
});

function maskEmail(email: string): string {
  const [user, domain] = email.split("@");
  if (!user || !domain) return email;
  const visible = user.slice(0, 5);
  const masked = "*".repeat(Math.max(user.length - 5, 5));
  return `${visible}${masked}@${domain}`;
}

function WorkspaceLogin() {
  const { slug } = useParams({ from: "/w/$slug" });
  const location = useLocation();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [wsId, setWsId] = useState<string | null>(null);
  const [wsName, setWsName] = useState<string>("");
  const [notFound, setNotFound] = useState(false);
  const [hintModal, setHintModal] = useState<{ name: string; email: string } | null>(null);
  const [simOpen, setSimOpen] = useState(false);
  const clicks = useRef<number[]>([]);
  const [mode, setMode] = useState<"trainee" | "coach">("trainee");
  const [cUser, setCUser] = useState("");
  const [cPass, setCPass] = useState("");
  const [cErr, setCErr] = useState("");
  const [cBusy, setCBusy] = useState(false);
  const [absentBlock, setAbsentBlock] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const ws = await resolveWorkspaceBySlug(slug);
      if (!ws) { setNotFound(true); return; }
      if (ws.disabled) { setNotFound(true); return; }
      setWsId(ws.id);
      setWsName(ws.name);
      setTraineeWs(ws.id, ws.slug);
    })();
  }, [slug]);

  const onTitleClick = () => {
    // Spoofing is a trainee-only affordance. Ignore title clicks while the
    // coach login form is showing so the admin login page never opens the
    // Time Simulator.
    if (mode !== "trainee") return;
    const now = Date.now();
    clicks.current = [...clicks.current.filter((t) => now - t < 1500), now];
    if (clicks.current.length >= 5) { clicks.current = []; setSimOpen(true); }
  };

  const clean = location.pathname.replace(/\/$/, "");
  if (clean.endsWith("/dashboard") || clean.endsWith("/admin")) {
    return <Outlet />;
  }

  const doLogin = async () => {
    if (!wsId) return;
    const { data, error } = await supabase
      .from("trainees")
      .select("id, full_name, claiming_email, country")
      .eq("workspace_id", wsId)
      .ilike("claiming_email", email.trim())
      .maybeSingle();
    if (error) { alert("Error: " + error.message); return; }
    if (!data) {
      const matchByName = await supabase
        .from("trainees").select("full_name, claiming_email")
        .eq("workspace_id", wsId).limit(1).maybeSingle();
      if (matchByName.data) {
        setHintModal({ name: matchByName.data.full_name, email: maskEmail(matchByName.data.claiming_email) });
      } else {
        alert("Email not found in this workspace.");
      }
      return;
    }
    let resolvedCountry = DEFAULT_SCHEDULE.trainee_country;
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
    } catch { /* ignore */ }
    sessionStorage.setItem("trainee_id", data.id);
    sessionStorage.setItem("trainee_country", resolvedCountry);
    setTraineeWs(wsId, slug);
    // Hard reload so the dashboard grabs a fresh server time / attendance
    // phase instead of reusing a stale in-memory clock from an idle tab.
    if (typeof window !== "undefined") {
      window.location.assign(`/w/${slug}/dashboard`);
    } else {
      navigate({ to: "/w/$slug/dashboard", params: { slug } });
    }
  };

  const doCoachLogin = async () => {
    setCErr("");
    if (!cUser.trim() || !cPass) { setCErr("Enter username and password."); return; }
    if (!wsId) return;
    setCBusy(true);
    try {
      const email = `${cUser.trim().toLowerCase()}@coach.local`;
      const { data, error } = await supabase.auth.signInWithPassword({ email, password: cPass });
      if (error || !data.user?.id) throw new Error("Invalid username or password.");
      const profile = await loadCoachProfile(data.user.id);
      if (!profile) throw new Error("Account has no workspace.");
      if (profile.workspace_id !== wsId) {
        await supabase.auth.signOut().catch(() => {});
        throw new Error("This coach account does not own this workspace.");
      }
      clearTraineeWs();
      // Write scoped keys explicitly (adminScope() on this page resolves to
      // `::{slug}` since we're at /w/{slug}, which happens to match the coach
      // admin scope). This keeps root's session at /admin untouched.
      const suffix = `::${slug}`;
      localStorage.setItem(`current_workspace_id${suffix}`, profile.workspace_id);
      localStorage.setItem(`current_workspace_slug${suffix}`, slug);
      if (profile.is_root_admin) localStorage.setItem(`is_root_admin${suffix}`, "1");
      else localStorage.removeItem(`is_root_admin${suffix}`);
      localStorage.setItem(`admin_ok${suffix}`, "1");
      navigate({ to: "/w/$slug/admin", params: { slug } });
    } catch (e: any) {
      setCErr(e.message || "Invalid username or password.");
    } finally {
      setCBusy(false);
    }
  };

  if (notFound) {
    return (
      <div className="min-h-screen app-bg flex flex-col items-center justify-center p-6 text-center">
        <h1 className="text-3xl font-bold mb-3">Workspace not found</h1>
        <p className="text-sm text-muted-foreground">The link <code className="font-mono">/w/{slug}</code> doesn't match any active workspace.</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen app-bg flex flex-col items-center justify-center p-6">
      <h1 onClick={onTitleClick}
        className="text-center text-4xl sm:text-5xl md:text-7xl font-normal tracking-tight mb-2 cursor-pointer select-none break-words max-w-full">
        ATTENDANCE & CHECKLISTS
      </h1>
      <p className="mb-8 text-xs uppercase tracking-widest text-muted-foreground text-center">{wsName || slug}</p>
      {mode === "trainee" ? (
        <form onSubmit={(e) => { e.preventDefault(); if (email.trim()) doLogin(); }}
          className="w-full max-w-sm glass-panel p-6 space-y-3">
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)}
            placeholder="your.email@example.com"
            className="w-full rounded-lg glass-chip px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring" />
          <button type="submit"
            className="w-full rounded-lg btn-glossy px-4 py-2 text-sm font-semibold">LOGIN NOW</button>
          <button type="button" onClick={() => { setMode("coach"); setCErr(""); }}
            className="w-full text-[11px] uppercase tracking-widest text-muted-foreground hover:text-primary transition">
            Coach login →
          </button>
        </form>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); doCoachLogin(); }}
          className="w-full max-w-sm glass-panel p-6 space-y-3">
          <p className="text-center text-xs font-semibold uppercase tracking-widest text-primary">Coach Login</p>
          <input value={cUser} onChange={(e) => setCUser(e.target.value)}
            placeholder="Username"
            className="w-full rounded-lg glass-chip px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring" />
          <input type="password" value={cPass} onChange={(e) => setCPass(e.target.value)}
            placeholder="Password"
            className="w-full rounded-lg glass-chip px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring" />
          {cErr && <p className="text-xs text-red-600">{cErr}</p>}
          <button type="submit" disabled={cBusy}
            className="w-full rounded-lg btn-glossy px-4 py-2 text-sm font-semibold disabled:opacity-50">
            {cBusy ? "Signing in…" : "SIGN IN"}
          </button>
          <button type="button" onClick={() => { setMode("trainee"); setCErr(""); }}
            className="w-full text-[11px] uppercase tracking-widest text-muted-foreground hover:text-primary transition">
            ← Trainee login
          </button>
        </form>
      )}

      {hintModal && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm glass-panel p-6">
            <p className="text-sm text-muted-foreground">Email not recognized. Did you mean:</p>
            <p className="mt-3 font-bold text-lg">{hintModal.name}</p>
            <p className="font-mono text-sm text-primary">{hintModal.email}</p>
            <button onClick={() => setHintModal(null)} className="mt-4 w-full rounded-lg btn-glossy px-3 py-2 text-sm font-semibold">OK</button>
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