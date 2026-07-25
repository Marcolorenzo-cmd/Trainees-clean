import { supabase } from "@/integrations/supabase/client";

/**
 * Supabase Storage signed URLs expire (originally 30 days). Old records —
 * especially archived batch snapshots — may hold URLs that have expired.
 * `refreshSignedUrl` extracts the bucket + object path from a Supabase
 * signed URL and mints a fresh one (long-lived) so the image can be
 * displayed again.
 *
 * Falls back to the original URL if it isn't a Supabase signed URL we
 * recognize (e.g. an external URL, or already-fresh URL).
 */

const cache = new Map<string, { url: string; ts: number }>();
const TTL_MS = 20 * 60 * 1000; // 20 min in-memory cache
const SIGN_SECONDS = 60 * 60 * 24 * 365; // 1 year

function parse(url: string): { bucket: string; path: string } | null {
  try {
    const u = new URL(url);
    // Matches .../storage/v1/object/(sign|public|authenticated)/<bucket>/<path...>
    const m = u.pathname.match(/\/storage\/v1\/object\/(?:sign|public|authenticated)\/([^/]+)\/(.+)$/);
    if (!m) return null;
    return { bucket: decodeURIComponent(m[1]), path: decodeURIComponent(m[2]) };
  } catch {
    return null;
  }
}

export async function refreshSignedUrl(url: string): Promise<string> {
  if (!url) return url;
  const hit = cache.get(url);
  if (hit && Date.now() - hit.ts < TTL_MS) return hit.url;
  const parsed = parse(url);
  if (!parsed) return url;
  const { data, error } = await supabase.storage
    .from(parsed.bucket)
    .createSignedUrl(parsed.path, SIGN_SECONDS);
  if (error || !data?.signedUrl) return url;
  cache.set(url, { url: data.signedUrl, ts: Date.now() });
  return data.signedUrl;
}