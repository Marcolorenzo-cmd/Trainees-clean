import { supabase } from "@/integrations/supabase/client";

export async function uploadImage(
  bucket: "screenshots" | "mistakes" | "chat",
  file: File | Blob,
  hint = "img",
): Promise<string> {
  const ext = (file as File).name?.split(".").pop() || "png";
  const path = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${hint}.${ext}`;
  const { error } = await supabase.storage.from(bucket).upload(path, file, {
    upsert: false,
    contentType: (file as File).type || "image/png",
  });
  if (error) throw error;
  // 1 year — legacy 30-day URLs are transparently refreshed on read via
  // `refreshSignedUrl` / `<StoredImage>`, but we still mint long-lived URLs
  // up front so archived snapshots keep working out of the box.
  const { data } = await supabase.storage.from(bucket).createSignedUrl(path, 60 * 60 * 24 * 365);
  return data?.signedUrl || "";
}
