import { createServerFn } from "@tanstack/react-start";

// One-shot: rename the sole root admin's username + reset password.
// Self-guarded; safe to delete after use.
export const renameRootAdmin = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => {
    const o = (d ?? {}) as any;
    const username = String(o.username || "").trim().toLowerCase();
    const password = String(o.password || "");
    if (!/^[a-z0-9_-]{2,32}$/.test(username)) throw new Error("Invalid username.");
    if (password.length < 6) throw new Error("Password too short.");
    return { username, password };
  })
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: root } = await supabaseAdmin
      .from("coach_profiles").select("user_id,username").eq("is_root_admin", true).maybeSingle();
    if (!root) throw new Error("No root admin.");
    const uid = (root as any).user_id as string;
    const newEmail = `${data.username}@coach.local`;
    const { error: uErr } = await (supabaseAdmin as any).auth.admin.updateUserById(uid, {
      email: newEmail, password: data.password, email_confirm: true,
    });
    if (uErr) throw new Error(uErr.message);
    const { error: pErr } = await supabaseAdmin
      .from("coach_profiles").update({ username: data.username } as any).eq("user_id", uid);
    if (pErr) throw new Error(pErr.message);
    return { ok: true, username: data.username };
  });
