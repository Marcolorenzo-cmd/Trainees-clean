import { createServerFn } from "@tanstack/react-start";

// One-shot bootstrap: creates a real Supabase auth account tied to the ROOT
// workspace with is_root_admin=true. Self-guarded so it can only ever succeed
// while no root admin exists yet; a second call is a no-op.
//
// This exists because the old `/admin` login had a hardcoded COACH123/COACH123
// backdoor. Removing that backdoor requires at least one real root account so
// you are not locked out.
export const bootstrapRootAdmin = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => {
    const o = (d ?? {}) as any;
    const username = String(o.username || "").trim().toLowerCase();
    const password = String(o.password || "");
    if (!/^[a-z0-9_-]{2,32}$/.test(username)) throw new Error("Invalid username.");
    if (password.length < 6) throw new Error("Password must be at least 6 characters.");
    return { username, password };
  })
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const ROOT_WS_ID = "00000000-0000-0000-0000-000000000001";

    // Guard: refuse if any root admin already exists.
    const { data: existingRoot } = await supabaseAdmin
      .from("coach_profiles")
      .select("user_id")
      .eq("is_root_admin", true)
      .limit(1)
      .maybeSingle();
    if (existingRoot) {
      return { ok: false as const, reason: "Root admin already exists." };
    }

    const email = `${data.username}@coach.local`;

    // Reuse an existing auth user with this email if present; otherwise create.
    let uid: string | null = null;
    const { data: existingProfile } = await supabaseAdmin
      .from("coach_profiles").select("user_id").eq("username", data.username).maybeSingle();
    if (existingProfile?.user_id) {
      uid = existingProfile.user_id;
      // Reset password on the existing auth user so caller can log in.
      await (supabaseAdmin as any).auth.admin.updateUserById(uid, { password: data.password, email_confirm: true });
    } else {
      const { data: created, error: cErr } = await (supabaseAdmin as any).auth.admin.createUser({
        email, password: data.password, email_confirm: true,
      });
      if (cErr) throw new Error(cErr.message);
      uid = created?.user?.id ?? null;
      if (!uid) throw new Error("Failed to create user.");
    }

    // Upsert coach_profiles row bound to the ROOT workspace with is_root_admin=true.
    const { error: pErr } = await supabaseAdmin
      .from("coach_profiles")
      .upsert({
        user_id: uid,
        workspace_id: ROOT_WS_ID,
        display_name: "ROOT",
        username: data.username,
        is_root_admin: true,
      } as any, { onConflict: "user_id" });
    if (pErr) throw new Error(pErr.message);

    return { ok: true as const, username: data.username };
  });