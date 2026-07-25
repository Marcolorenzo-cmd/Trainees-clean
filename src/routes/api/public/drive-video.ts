import { createFileRoute } from "@tanstack/react-router";

const DRIVE_FILE_ID_RE = /^[a-zA-Z0-9_-]{10,}$/;
const GATEWAY_BASE_URL = "https://connector-gateway.lovable.dev/google_drive/drive/v3";

function driveDownloadCandidates(fileId: string): string[] {
  const id = encodeURIComponent(fileId);
  return [
    `https://drive.google.com/uc?export=download&id=${id}`,
    `https://drive.usercontent.google.com/download?id=${id}&export=download`,
    `https://drive.usercontent.google.com/download?id=${id}&export=download&confirm=t`,
    `https://drive.google.com/uc?export=download&confirm=t&id=${id}`,
  ];
}

function isHtml(response: Response): boolean {
  return (response.headers.get("content-type") || "").toLowerCase().includes("text/html");
}

function decodeHtmlUrl(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&#38;/g, "&")
    .replace(/&quot;/g, '"');
}

function extractConfirmUrl(html: string): string | null {
  const hrefMatch = html.match(/href="([^"]*(?:confirm=|download_warning)[^"]*)"/i);
  const raw = hrefMatch?.[1] ? decodeHtmlUrl(hrefMatch[1]) : null;
  if (!raw) return null;
  if (raw.startsWith("http://") || raw.startsWith("https://")) return raw;
  if (raw.startsWith("/")) return `https://drive.google.com${raw}`;
  return `https://drive.google.com/${raw}`;
}

function extractDownloadFormUrl(html: string): string | null {
  const formMatch = html.match(/<form[^>]*id="download-form"[^>]*action="([^"]+)"[^>]*>([\s\S]*?)<\/form>/i);
  if (!formMatch) return null;

  const action = decodeHtmlUrl(formMatch[1]);
  const body = formMatch[2];
  const params = new URLSearchParams();
  const inputRe = /<input[^>]*name="([^"]+)"[^>]*value="([^"]*)"[^>]*>/gi;
  let inputMatch: RegExpExecArray | null;
  while ((inputMatch = inputRe.exec(body))) {
    params.set(decodeHtmlUrl(inputMatch[1]), decodeHtmlUrl(inputMatch[2]));
  }
  if (!params.has("id")) return null;
  return `${action}?${params.toString()}`;
}

function cookieHeaderFrom(response: Response): string | null {
  const raw = response.headers.get("set-cookie");
  if (!raw) return null;
  return raw
    .split(/,(?=[^;,]+=)/)
    .map((part) => part.split(";")[0]?.trim())
    .filter(Boolean)
    .join("; ");
}

function buildResponse(upstream: Response): Response {
  const headers = new Headers();
  const passThrough = [
    "content-type",
    "content-length",
    "content-range",
    "accept-ranges",
    "etag",
    "last-modified",
  ];
  for (const key of passThrough) {
    const value = upstream.headers.get(key);
    if (value) headers.set(key, value);
  }
  if (!headers.has("content-type")) headers.set("content-type", "video/mp4");
  headers.set("accept-ranges", "bytes");
  headers.set("content-disposition", "inline");
  headers.set("cache-control", "private, max-age=300");
  return new Response(upstream.body, {
    status: upstream.status === 206 ? 206 : 200,
    headers,
  });
}

const CHUNK_SIZE = 32 * 1024 * 1024;

function normalizeRange(range: string | null): string {
  if (!range) return `bytes=0-${CHUNK_SIZE - 1}`;

  const openEnded = range.match(/^bytes=(\d+)-$/);
  if (openEnded) {
    const start = Number(openEnded[1]);
    if (!Number.isFinite(start) || start < 0) return `bytes=0-${CHUNK_SIZE - 1}`;
    return `bytes=${start}-${start + CHUNK_SIZE - 1}`;
  }

  const bounded = range.match(/^bytes=(\d+)-(\d+)$/);
  if (bounded) {
    const start = Number(bounded[1]);
    const requestedEnd = Number(bounded[2]);
    if (!Number.isFinite(start) || !Number.isFinite(requestedEnd) || start < 0 || requestedEnd < start) {
      return `bytes=0-${CHUNK_SIZE - 1}`;
    }
    const end = Math.min(requestedEnd, start + CHUNK_SIZE - 1);
    return `bytes=${start}-${end}`;
  }

  const suffix = range.match(/^bytes=-(\d+)$/);
  if (suffix) {
    const requested = Number(suffix[1]);
    if (!Number.isFinite(requested) || requested <= 0) return `bytes=-${CHUNK_SIZE}`;
    return `bytes=-${Math.min(requested, CHUNK_SIZE)}`;
  }

  return `bytes=0-${CHUNK_SIZE - 1}`;
}

async function fetchDriveVideoFromConnector(fileId: string, range: string | null): Promise<Response | null> {
  const lovableApiKey = process.env.LOVABLE_API_KEY;
  const googleDriveApiKey = process.env.GOOGLE_DRIVE_API_KEY;
  if (!lovableApiKey || !googleDriveApiKey) return null;

  const headers = new Headers();
  headers.set("authorization", `Bearer ${lovableApiKey}`);
  headers.set("x-connection-api-key", googleDriveApiKey);
  headers.set("range", normalizeRange(range));
  headers.set("accept", "video/mp4,video/*,application/octet-stream,*/*");

  try {
    const upstream = await fetch(`${GATEWAY_BASE_URL}/files/${encodeURIComponent(fileId)}?alt=media`, {
      headers,
      redirect: "follow",
    });
    if (upstream.ok && !isHtml(upstream)) return buildResponse(upstream);

    const body = await upstream.text().catch(() => "");
    console.error(`Drive connector video download failed [${upstream.status}]: ${body.slice(0, 500)}`);
  } catch (error) {
    console.error("Drive connector video download failed", error);
  }

  return null;
}

async function fetchPublicDriveVideo(fileId: string, range: string | null): Promise<Response | null> {
  const headers = new Headers();
  headers.set("range", normalizeRange(range));
  headers.set("user-agent", "Mozilla/5.0");
  headers.set("accept", "video/mp4,video/*,*/*");

  for (const url of driveDownloadCandidates(fileId)) {
    const first = await fetch(url, { headers, redirect: "follow" });
    if (first.ok && !isHtml(first)) return buildResponse(first);

    if (isHtml(first)) {
      const html = await first.text();
      const confirmUrl = extractDownloadFormUrl(html) || extractConfirmUrl(html);
      if (confirmUrl) {
        const confirmedHeaders = new Headers(headers);
        const cookie = cookieHeaderFrom(first);
        if (cookie) confirmedHeaders.set("cookie", cookie);
        const confirmed = await fetch(confirmUrl, { headers: confirmedHeaders, redirect: "follow" });
        if (confirmed.ok && !isHtml(confirmed)) return buildResponse(confirmed);
      }
    }
  }

  return null;
}

export const Route = createFileRoute("/api/public/drive-video")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const fileId = url.searchParams.get("fileId") || "";
        if (!DRIVE_FILE_ID_RE.test(fileId)) {
          return new Response("Invalid video file id", { status: 400 });
        }

        const range = request.headers.get("range");
        const streamed =
          (await fetchPublicDriveVideo(fileId, range)) ||
          (await fetchDriveVideoFromConnector(fileId, range));
        if (streamed) return streamed;

        return new Response(
          "Video could not be downloaded by the app. Check that the Drive file is reachable by the connected Drive account and is a playable video file.",
          { status: 502, headers: { "content-type": "text/plain; charset=utf-8" } },
        );
      },
    },
  },
});