import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// Verify the caller (via Supabase auth session) is a root admin.
// Replaces the previous hardcoded COACH123 password gate — a shared literal
// in code that anyone could reuse.
async function assertCallerIsRoot(userId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: prof } = await supabaseAdmin
    .from("coach_profiles")
    .select("is_root_admin")
    .eq("user_id", userId)
    .maybeSingle();
  if (!prof || !(prof as any).is_root_admin) {
    throw new Error("Not authorized. Root admin only.");
  }
}

function slugify(s: string): string {
  const base = s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32);
  return base || "coach";
}

async function uniqueSlug(admin: any, base: string): Promise<string> {
  let candidate = base;
  for (let i = 2; i < 100; i++) {
    const { data } = await admin.from("workspaces").select("id").eq("slug", candidate).maybeSingle();
    if (!data) return candidate;
    candidate = `${base}-${i}`;
  }
  return `${base}-${Date.now()}`;
}

export const createCoachAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => {
    const o = d as any;
    if (!o || typeof o !== "object") throw new Error("Bad input");
    const username = String(o.username || "").trim();
    const password = String(o.password || "");
    const workspaceName = String(o.workspaceName || "").trim() || username;
    if (!/^[A-Za-z0-9_-]{2,32}$/.test(username)) throw new Error("Username must be 2-32 letters, digits, - or _.");
    if (password.length < 6) throw new Error("Password must be at least 6 characters.");
    return { username, password, workspaceName };
  })
  .handler(async ({ data, context }) => {
    await assertCallerIsRoot(context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const email = `${data.username.toLowerCase()}@coach.local`;

    // Reject if username already taken.
    const { data: existing } = await supabaseAdmin
      .from("coach_profiles").select("user_id").eq("username", data.username.toLowerCase()).maybeSingle();
    if (existing) throw new Error("Username already exists.");

    const { data: created, error: cErr } = await (supabaseAdmin as any).auth.admin.createUser({
      email, password: data.password, email_confirm: true,
    });
    if (cErr) throw new Error(cErr.message);
    const uid = created?.user?.id;
    if (!uid) throw new Error("Failed to create user.");

    const slug = await uniqueSlug(supabaseAdmin, slugify(data.username));
    const { data: ws, error: wErr } = await supabaseAdmin
      .from("workspaces")
      .insert({ owner_user_id: uid, name: data.workspaceName, slug } as any)
      .select().single();
    if (wErr) {
      await (supabaseAdmin as any).auth.admin.deleteUser(uid).catch(() => {});
      throw new Error(wErr.message);
    }
    const { error: pErr } = await supabaseAdmin
      .from("coach_profiles")
      .insert({
        user_id: uid,
        workspace_id: (ws as any).id,
        display_name: data.workspaceName,
        username: data.username.toLowerCase(),
      } as any);
    if (pErr) throw new Error(pErr.message);

    return { ok: true, username: data.username.toLowerCase(), slug, workspace_id: (ws as any).id };
  });

export const deleteCoachAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => {
    const o = d as any;
    const userId = String(o?.userId || "");
    if (!userId) throw new Error("Missing userId.");
    return { userId };
  })
  .handler(async ({ data, context }) => {
    await assertCallerIsRoot(context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: prof } = await supabaseAdmin
      .from("coach_profiles").select("workspace_id,is_root_admin").eq("user_id", data.userId).maybeSingle();
    if (!prof) throw new Error("Coach not found.");
    if ((prof as any).is_root_admin) throw new Error("Cannot delete the root admin.");
    await supabaseAdmin.from("coach_profiles").delete().eq("user_id", data.userId);
    if ((prof as any).workspace_id) {
      await supabaseAdmin.from("workspaces").delete().eq("id", (prof as any).workspace_id);
    }
    await (supabaseAdmin as any).auth.admin.deleteUser(data.userId).catch(() => {});
    return { ok: true };
  });

export const renameCoachDisplayName = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => {
    const o = d as any;
    const userId = String(o?.userId || "");
    const displayName = String(o?.displayName || "").trim();
    if (!userId) throw new Error("Missing userId.");
    if (displayName.length < 1 || displayName.length > 60) throw new Error("Display name must be 1-60 characters.");
    return { userId, displayName };
  })
  .handler(async ({ data, context }) => {
    await assertCallerIsRoot(context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("coach_profiles").update({ display_name: data.displayName } as any).eq("user_id", data.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const updateCoachAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => {
    const o = d as any;
    const userId = String(o?.userId || "");
    const username = o?.username != null ? String(o.username).trim() : undefined;
    const password = o?.password != null ? String(o.password) : undefined;
    if (!userId) throw new Error("Missing userId.");
    if (username !== undefined && !/^[A-Za-z0-9_-]{2,32}$/.test(username)) {
      throw new Error("Username must be 2-32 letters, digits, - or _.");
    }
    if (password !== undefined && password.length > 0 && password.length < 6) {
      throw new Error("Password must be at least 6 characters.");
    }
    return { userId, username, password };
  })
  .handler(async ({ data, context }) => {
    await assertCallerIsRoot(context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: prof } = await supabaseAdmin
      .from("coach_profiles").select("user_id,username,is_root_admin").eq("user_id", data.userId).maybeSingle();
    if (!prof) throw new Error("Coach not found.");
    if ((prof as any).is_root_admin) throw new Error("Cannot edit the root admin here.");

    // Rename username (also updates auth email since we derive email from username)
    if (data.username && data.username.toLowerCase() !== (prof as any).username) {
      const uname = data.username.toLowerCase();
      const { data: clash } = await supabaseAdmin
        .from("coach_profiles").select("user_id").eq("username", uname).maybeSingle();
      if (clash && (clash as any).user_id !== data.userId) throw new Error("Username already exists.");

      const newEmail = `${uname}@coach.local`;
      const { error: uErr } = await (supabaseAdmin as any).auth.admin.updateUserById(data.userId, { email: newEmail, email_confirm: true });
      if (uErr) throw new Error(uErr.message);
      const { error: pErr } = await supabaseAdmin
        .from("coach_profiles").update({ username: uname } as any).eq("user_id", data.userId);
      if (pErr) throw new Error(pErr.message);
    }

    // Reset password
    if (data.password && data.password.length >= 6) {
      const { error: pwErr } = await (supabaseAdmin as any).auth.admin.updateUserById(data.userId, { password: data.password });
      if (pwErr) throw new Error(pwErr.message);
    }

    return { ok: true };
  });