// Fuzzy CSV header matcher.
// Normalize + curated synonyms + token-Jaccard fallback so slightly different
// CSV headers still align with our canonical task titles.

const SYNONYMS: Record<string, string[]> = {
  "Ice for chat on moderation": [
    "ice for chat on", "icebreaker for chat", "create icebreaker for chat on moderation",
    "icebreaker chat moderation", "ice chat moderation",
  ],
  "Ice for mail on moderation": [
    "ice for mail on", "icebreaker for mail", "create icebreaker for mail on moderation",
    "icebreaker mail moderation", "ice mail moderation",
  ],
  "Launch Ice breaker (Login)": ["launch icebreaker login", "launch ice breaker login"],
  "Launch Ice breaker (Logout)": ["launch icebreaker logout", "launch ice breaker logout"],
  "Newsfeed on moderation": ["newsfeed moderation", "create newsfeed", "newsfeed on mod"],
  "Newsfeed posted": ["newsfeed published", "publish newsfeed", "newsfeed post"],
  "Tab no answer (empty)": ["tab no answer", "no answer tab", "tab empty"],
  "Sent message to all RUs online": ["message all rus online", "msg all online rus", "all online rus message"],
  "Sent message to all RUs who are in offline ( taking into account the limits)": [
    "message all offline rus", "all offline rus message", "msg offline rus",
    "sent message to all rus offline", "sent message to all offline rus",
  ],
  "Follow up while RU is online (if RU has not responded to the previous message)": [
    "follow up while ru online", "follow up online ru", "online follow up",
  ],
  "Send mail to All RU with 2 mail available (each mail must contain 5 photos)": [
    "send mail to all ru with 2 mail available each email must contain 5 photos",
    "send mail to all ru with 2 mail available each mail must contain 5 photos",
    "send mail to all ru with two mail available each email must contain five photos",
    "send email to all ru with 2 mail available each email must contain 5 photos",
    "send mail to all ru with 2 emails available each email must contain 5 photos",
  ],
  "Sent 3 mails (each mail must contain 5 photos)": [
    "sent 3 emails each email must contain 5 photos",
    "sent three mails each mail must contain five photos",
    "send 3 mails each mail must contain 5 photos",
  ],
};

const TOKEN_ALIASES: Record<string, string> = {
  icebreaker: "ice",
  icebreakers: "ice",
  email: "mail",
  emails: "mail",
  mailed: "mail",
  mailing: "mail",
  mails: "mail",
  publish: "posted",
  published: "posted",
  posting: "posted",
  post: "posted",
  photo: "photo",
  photos: "photo",
  pic: "photo",
  pics: "photo",
  picture: "photo",
  pictures: "photo",
  two: "2",
  three: "3",
  five: "5",
};

function normalize(s: string): string {
  return s.toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Normalize + word-level aliases so all "obvious" synonyms collapse to a
// single token before signature matching (icebreaker→ice, emails→mail,
// e-post→ep, two→2, etc).
function canonText(s: string): string {
  let t = " " + normalize(s) + " ";
  const subs: [RegExp, string][] = [
    [/\bice ?breakers?\b/g, "ice"],
    [/\bicebreakers?\b/g, "ice"],
    [/\bemails?\b/g, "mail"],
    [/\bmails\b/g, "mail"],
    [/\bmailed\b/g, "mail"],
    [/\bmailing\b/g, "mail"],
    [/\bphotos\b/g, "photo"],
    [/\bpictures?\b/g, "photo"],
    [/\bpics?\b/g, "photo"],
    [/\bmsg\b/g, "message"],
    [/\bmessages\b/g, "message"],
    [/\btwo\b/g, "2"],
    [/\bthree\b/g, "3"],
    [/\bfive\b/g, "5"],
    [/\bone\b/g, "1"],
    [/\bpublished\b/g, "posted"],
    [/\bpublish\b/g, "posted"],
    [/\bposting\b/g, "posted"],
    [/\bposts\b/g, "posted"],
    [/\be[\s-]?posts?\b/g, "ep"],
    [/\beposts?\b/g, "ep"],
    [/\bmoderations?\b/g, "moderation"],
    [/\bmods?\b/g, "moderation"],
    [/\bavail\b/g, "available"],
    [/\bcommunications?\b/g, "communication"],
    [/\bcommunicate\b/g, "communication"],
    [/\boffline\b/g, "offline"],
    [/\bonline\b/g, "online"],
    [/\bsuggested\b/g, "suggest"],
    [/\bsuggesting\b/g, "suggest"],
    [/\baddressed\b/g, "address"],
    [/\baddressing\b/g, "address"],
    [/\bobjections?\b/g, "objection"],
    [/\btopics?\b/g, "topic"],
    [/\bnewsfeeds?\b/g, "newsfeed"],
  ];
  for (const [r, v] of subs) t = t.replace(r, v);
  return t.trim();
}
function tokensOf(s: string): Set<string> {
  return new Set(canonText(s).split(/\s+/).filter(Boolean));
}

// Signature-based matcher: every canonical task title is described by groups
// of tokens it MUST contain (any one token per group), plus optional NOT
// tokens it MUST NOT contain. This survives almost any paraphrasing.
type Sig = { all: string[][]; not?: string[] };
const SIGNATURES: Record<string, Sig> = {
  "Ice for chat on moderation":            { all: [["ice"], ["chat"], ["moderation"]], not: ["mail", "login", "logout"] },
  "Ice for mail on moderation":            { all: [["ice"], ["mail"], ["moderation"]], not: ["chat", "login", "logout"] },
  "Launch Ice breaker (Login)":            { all: [["ice"], ["login"]] },
  "Launch Ice breaker (Logout)":           { all: [["ice"], ["logout"]] },
  "Newsfeed on moderation":                { all: [["newsfeed"], ["moderation"]] },
  "Newsfeed posted":                       { all: [["newsfeed"], ["posted", "board", "bulletin"]], not: ["moderation"] },
  "Tab no answer (empty)":                 { all: [["tab"], ["empty", "answer", "no"]] },
  "Sent message to all RUs online":        { all: [["message"], ["online"]], not: ["follow", "offline"] },
  "Sent message to all RUs who are in offline ( taking into account the limits)": { all: [["message"], ["offline"]] },
  "Follow up while RU is online (if RU has not responded to the previous message)": { all: [["follow"], ["online"]] },
  "Send 1 mail to all RU with 2 mail available (each mail must contain 5 photos)": { all: [["mail"], ["2", "available"]], not: ["3", "ep"] },
  "Send mail to All RU with 2 mail available (each mail must contain 5 photos)":   { all: [["mail"], ["2", "available"]], not: ["3", "ep"] },
  "Sent 3 mails (each mail must contain 5 photos)": { all: [["mail"], ["3"]], not: ["ep"] },
  "Address by name/attention to RU profile":{ all: [["address", "attention"], ["name", "profile", "ru"]] },
  "Sent TU's photo":                       { all: [["tu"], ["photo"]] },
  "Asked RU for his photo":                { all: [["ru"], ["photo"]], not: ["tu", "ep", "mail"] },
  "PM support sex chatting":               { all: [["pm", "support"], ["sex"]] },
  "PM asked about next communication":     { all: [["pm"], ["next"], ["communication"]], not: ["sex", "vg"] },
  "Good respond on objection":             { all: [["objection"]] },
  "Sent 3 EP":                             { all: [["ep"], ["3"]], not: ["mail"] },
  "Sent 2 EP":                             { all: [["ep"], ["2"]], not: ["mail"] },
  "Suggested their own topic":             { all: [["topic"]] },
  "PM asked for VG":                       { all: [["pm", "vg"], ["vg"]] },
};

function signatureMatch(header: string, canonical: string[]): string | null {
  const set = tokensOf(header);
  if (set.size === 0) return null;
  let best: { c: string; s: number } | null = null;
  for (const c of canonical) {
    const sig = SIGNATURES[c];
    if (!sig) continue;
    if (sig.not && sig.not.some((n) => set.has(n))) continue;
    if (!sig.all.every((g) => g.some((t) => set.has(t)))) continue;
    // specificity = number of groups + bonus for matching all tokens in any group
    let score = sig.all.length;
    for (const g of sig.all) score += g.filter((t) => set.has(t)).length * 0.01;
    if (!best || score > best.s) best = { c, s: score };
  }
  return best ? best.c : null;
}

const STOPWORDS = new Set([
  "the","a","an","of","for","on","to","in","and","or","is","are","was","were",
  "be","by","with","at","as","from","that","this","it","its","into","over",
  "ru","rus","please","kindly","new","create","created","all","any","not","no","screenshot","screenshots",
]);
function stem(w: string): string {
  const alias = TOKEN_ALIASES[w];
  if (alias) return alias;
  // very light stemmer: plurals + common endings
  if (w.length > 4 && w.endsWith("ies")) return w.slice(0, -3) + "y";
  if (w.length > 3 && w.endsWith("es")) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith("s")) return w.slice(0, -1);
  if (w.length > 4 && w.endsWith("ing")) return w.slice(0, -3);
  if (w.length > 3 && w.endsWith("ed")) return w.slice(0, -2);
  return TOKEN_ALIASES[w] || w;
}
function tokens(s: string): Set<string> {
  return new Set(
    normalize(s)
      .split(" ")
      .filter((w) => w && !STOPWORDS.has(w))
      .map(stem),
  );
}
function jaccard(a: Set<string>, b: Set<string>): number {
  const inter = [...a].filter((x) => b.has(x)).length;
  const uni = new Set([...a, ...b]).size;
  return uni === 0 ? 0 : inter / uni;
}

/**
 * Given a CSV header string and the list of canonical task column names,
 * return the best canonical match (or null if nothing reasonable).
 */
export function matchHeader(csvHeader: string, canonical: string[]): string | null {
  const nH = normalize(csvHeader);
  if (!nH) return null;
  // 1) exact normalized
  for (const c of canonical) {
    if (normalize(c) === nH) return c;
  }
  // 2) synonym map
  for (const c of canonical) {
    const syns = SYNONYMS[c];
    if (!syns) continue;
    if (syns.some((s) => normalize(s) === nH)) return c;
  }
  // 3) substring either way
  for (const c of canonical) {
    const nC = normalize(c);
    if (nC.includes(nH) || nH.includes(nC)) return c;
  }
  // 4) Signature match — robust to paraphrasing across all days.
  const sig = signatureMatch(csvHeader, canonical);
  if (sig) return sig;
  // 5) Token overlap — use both Jaccard and "coverage" (header tokens contained
  //    in canonical) so short headers like "Newsfeed posted" still match
  //    "Newsfeed posted on the bulletin board".
  const tH = tokens(csvHeader);
  if (tH.size === 0) return null;
  let best: { c: string; s: number } | null = null;
  for (const c of canonical) {
    const tC = tokens(c);
    if (tC.size === 0) continue;
    const inter = [...tH].filter((x) => tC.has(x)).length;
    const jac = inter / new Set([...tH, ...tC]).size;
    const coverage = inter / Math.min(tH.size, tC.size); // how much of the smaller set overlaps
    const sc = Math.max(jac, coverage * 0.9);
    if (!best || sc > best.s) best = { c, s: sc };
  }
  if (best && best.s >= 0.45) return best.c;
  return null;
}