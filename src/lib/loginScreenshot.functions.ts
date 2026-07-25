import { createServerFn } from "@tanstack/react-start";

/**
 * Verifies a TalkyTimes login screenshot by asking a vision model whether
 * the Email Address AND Password fields are visibly filled in. Public
 * endpoint (trainee panel is session-based, not auth-based).
 */
export const verifyLoginScreenshot = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => {
    const o = d as any;
    if (!o || typeof o !== "object") throw new Error("Bad input");
    const dataUrl = String(o.dataUrl || "");
    if (!dataUrl.startsWith("data:image/")) throw new Error("Bad image");
    if (dataUrl.length > 12_000_000) throw new Error("Image too large");
    const expectedEmailsRaw = Array.isArray(o.expectedEmails) ? o.expectedEmails : [];
    const expectedEmails = expectedEmailsRaw
      .map((x: any) => String(x || "").trim())
      .filter((x: string) => !!x);
    return { dataUrl, expectedEmails };
  })
  .handler(async ({ data }) => {
    const key = process.env.GEMINI_API_KEY;
    if (!key) throw new Error("Missing GEMINI_API_KEY");
    const m = /^data:(image\/[^;]+);base64,(.+)$/.exec(data.dataUrl);
    if (!m) throw new Error("Bad image");
    const mimeType = m[1];
    const b64 = m[2];
    const prompt =
      "This should be a TalkyTimes login page screenshot. It may contain ONE login form or TWO login forms side-by-side (two accounts). " +
      "Look at each 'Email Address' input and each 'Password' input. Reply ONLY with a JSON object of the shape " +
      '{"formsCount":1|2,"emailFilled":true|false,"passwordFilled":true|false,"isLoginPage":true|false,"detectedEmail":"<string or empty>","detectedEmails":["<email1>","<email2>"]}. ' +
      "formsCount = number of visible login forms (1 or 2). " +
      "emailFilled=true only if EVERY visible Email Address input contains a real value (not placeholder). " +
      "passwordFilled=true only if EVERY visible Password input contains masked dots/characters (not placeholder). " +
      "isLoginPage=true only if the screenshot shows at least one login form with Email Address and Password fields. " +
      "detectedEmails must list the EXACT text of EVERY Email Address input visible in the screenshot (read every character carefully, including digits and symbols). If a form's email is empty, skip it. " +
      "detectedEmail = the first entry of detectedEmails (for backward compatibility) or empty string.";
    const body = {
      contents: [
        {
          role: "user",
          parts: [
            { text: prompt },
            { inlineData: { mimeType, data: b64 } },
          ],
        },
      ],
      generationConfig: { responseMimeType: "application/json" },
    };
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent?key=${encodeURIComponent(key)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
    );
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`Gemini ${res.status}: ${text.slice(0, 300)}`);
    }
    const json: any = await res.json();
    const raw =
      json?.candidates?.[0]?.content?.parts?.map((p: any) => p?.text).filter(Boolean).join("") ?? "{}";
    let parsed: any = {};
    try { parsed = typeof raw === "string" ? JSON.parse(raw) : raw; } catch { parsed = {}; }
    const emailFilled = !!parsed.emailFilled;
    const passwordFilled = !!parsed.passwordFilled;
    const isLoginPage = parsed.isLoginPage !== false; // default true if omitted
    const detectedEmailsRaw: string[] = Array.isArray(parsed.detectedEmails)
      ? parsed.detectedEmails.map((x: any) => String(x || "").trim()).filter(Boolean)
      : [];
    const detectedEmail = String(parsed.detectedEmail || detectedEmailsRaw[0] || "").trim();
    const detectedEmails = detectedEmailsRaw.length
      ? detectedEmailsRaw
      : detectedEmail
        ? [detectedEmail]
        : [];
    const formsCount = Number(parsed.formsCount) === 2 ? 2 : 1;
    const norm = (s: string) => s.toLowerCase().replace(/\s+/g, "");
    const expected = data.expectedEmails as string[];
    // Levenshtein for near-match detection.
    const lev = (a: string, b: string): number => {
          const m = a.length, n = b.length;
          if (!m) return n; if (!n) return m;
          const dp: number[] = Array(n + 1).fill(0).map((_, j) => j);
          for (let i = 1; i <= m; i++) {
            let prev = dp[0]; dp[0] = i;
            for (let j = 1; j <= n; j++) {
              const tmp = dp[j];
              dp[j] = a[i - 1] === b[j - 1] ? prev : Math.min(prev, dp[j - 1], dp[j]) + 1;
              prev = tmp;
            }
          }
          return dp[n];
    };
    // For each expected email, find the best detected candidate.
    const matchedExpected: string[] = [];
    const nearMatchedExpected: { expected: string; detected: string }[] = [];
    for (const e of expected) {
      const eN = norm(e);
      let exact = false;
      let bestDist = Infinity;
      let bestDet = "";
      for (const d of detectedEmails) {
        const dN = norm(d);
        if (dN === eN) { exact = true; break; }
        const dist = lev(eN, dN);
        if (dist < bestDist) { bestDist = dist; bestDet = d; }
      }
      if (exact) { matchedExpected.push(e); continue; }
      const maxLen = Math.max(eN.length, norm(bestDet).length);
      if (bestDet && bestDist > 0 && (bestDist <= 3 || bestDist / Math.max(1, maxLen) <= 0.3)) {
        nearMatchedExpected.push({ expected: e, detected: bestDet });
      }
    }
    // Back-compat single-email fields (based on first expected).
    const primaryExpected = expected[0] || null;
    const emailMatch = primaryExpected ? matchedExpected.includes(primaryExpected) : false;
    const emailNearMatch = !emailMatch && nearMatchedExpected.some(n => n.expected === primaryExpected);
    const closestExpected = primaryExpected;
    return {
      emailFilled,
      passwordFilled,
      isLoginPage,
      detectedEmail,
      detectedEmails,
      formsCount,
      matchedExpected,
      nearMatchedExpected,
      emailMatch,
      emailNearMatch,
      closestExpected,
      hasExpected: expected.length > 0,
    };
  });