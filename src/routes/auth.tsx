import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { setCoachWs, setRootAdmin, loadCoachProfile, clearTraineeWs } from "@/lib/workspace";

export const Route = createFileRoute("/auth")({
  head: () => ({ meta: [{ title: "Coach sign in — CHECK LISTS" }] }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");

  const doSignIn = async () => {
    setBusy(true); setErr("");
    try {
      const uname = username.trim().toLowerCase();
      if (!uname) throw new Error("Enter your username.");
      const email = `${uname}@coach.local`;
      // Clear any previous Supabase session so log attribution matches the new user.
      await supabase.auth.signOut().catch(() => {});
      const { data, error } = await supabase.auth.signInWithPassword({
        email, password,
      });
      if (error) throw error;
      const uid = data.user?.id;
      if (!uid) throw new Error("No user id returned.");
      const profile = await loadCoachProfile(uid);
      if (!profile) throw new Error("Account has no workspace. Contact your admin.");
      const { data: ws } = await supabase
        .from("workspaces").select("slug,disabled").eq("id", profile.workspace_id).maybeSingle();
      if (!ws) throw new Error("Workspace not found.");
      if ((ws as any).disabled) throw new Error("This workspace has been disabled.");
      const slug = (ws as any).slug as string;
      clearTraineeWs();
      // Route coaches to their own scoped panel so root's /admin session is untouched.
      const suffix = `::${slug}`;
      localStorage.setItem(`current_workspace_id${suffix}`, profile.workspace_id);
      localStorage.setItem(`current_workspace_slug${suffix}`, slug);
      if (profile.is_root_admin) localStorage.setItem(`is_root_admin${suffix}`, "1");
      localStorage.setItem(`admin_ok${suffix}`, "1");
      navigate({ to: "/w/$slug/admin", params: { slug } });
    } catch (e: any) {
      setErr(e.message || String(e));
    } finally { setBusy(false); }
  };

  const submit = (e: React.FormEvent) => { e.preventDefault(); doSignIn(); };

  return (
    <div className="min-h-screen app-bg flex flex-col items-center justify-center p-6">
      <h1 className="text-4xl md:text-6xl font-normal tracking-tight mb-6 bg-gradient-to-b from-slate-800 to-primary bg-clip-text text-transparent">
        COACH SIGN IN
      </h1>

      <div className="w-full max-w-sm space-y-3">
        <form onSubmit={submit} className="glass-panel p-5 space-y-3">
          <label className="block text-sm">
            <span className="font-semibold">Username</span>
            <input required value={username} onChange={(e) => setUsername(e.target.value)}
              autoCapitalize="none" autoCorrect="off"
              className="mt-1 w-full rounded-lg glass-chip px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring" />
          </label>
          <label className="block text-sm">
            <span className="font-semibold">Password</span>
            <input type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)}
              className="mt-1 w-full rounded-lg glass-chip px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring" />
          </label>

          {err && <p className="text-sm font-medium text-destructive">{err}</p>}
          <button type="submit" disabled={busy}
            className="w-full rounded-lg btn-glossy px-4 py-2 text-sm font-semibold disabled:opacity-50">
            {busy ? "Working…" : "SIGN IN"}
          </button>
          <p className="text-[11px] text-muted-foreground text-center">
            No account? Ask the root admin to create one for you.
          </p>
        </form>

        <div className="text-center">
          <Link to="/admin" className="text-xs text-muted-foreground underline hover:text-primary transition">
            Back to admin login
          </Link>
        </div>
      </div>
    </div>
  );
}