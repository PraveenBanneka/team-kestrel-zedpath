// Ask NowWhat (POST /api/ask): cited answers from the UGC handbook and the verified routes, plus facts from NowWhat's
// own rule engine for the student's results. Flow: embed the question (Workers AI, bge-m3, multilingual) -> nearest
// passages (Vectorize) -> engine facts (same assessOffering as /results) -> language model through AI Gateway,
// instructed to use ONLY those passages and facts and to cite them. The assistant is always "Ask NowWhat"; the model
// provider is never named to students. The student's results are used for the answer and not stored.
import { Hono, type Context } from 'hono';
import type { ApiError, ProfileInput } from '../shared/api.ts';
import { formatZ } from '../shared/banding.ts';
import { EMBED_MODEL, HANDBOOK_URL, QUESTION_MAX, takeVerdict, type AskAction, type AskCitation, type AskFeedback, type AskResponse, type CorpusPassage } from '../shared/ask.ts';
import journey from './generated/journey-2025-2026.json' with { type: 'json' };
import { assessOffering, book, districtIndex, parseProfile } from './rulebook.ts';
import { BLOCKED_HOSTS } from './syllabi.ts';
import { crossSite, ipBucket, parseExtras } from './account.ts';
import { specialIntakeHint, type Extras } from '../shared/account.ts';

type AppEnv = { Bindings: Env };
type C = Context<AppEnv>;

const GATEWAY_ID = 'zedpath';
/** The only model that writes answers. Praveen 2026-10-24: Haiku 5.5 first; 2026-11-28: "we can go fully haiku", so the
 *  Gemini fallback was removed (its answers were weaker and half its model list had been retired). Cloudflare Workers AI
 *  still turns the question into a search vector (EMBED_MODEL); it never writes an answer. */
export const CLAUDE_MODEL = 'claude-haiku-5-5';
const TOP_K = 6;
export const MIN_SCORE = 0.50;  // calibrated 2026-10-05 (tools/ask/calibrate.ts): weakest right page 0.551 (Sinhala), strongest off-topic 0.474
export const FEEDBACK_PER_DAY = 2000;
// ALL: whole service per day (audit lead 12). Raised 3000 -> 10000 on 2026-11-28: the daily SPEND cap below is now the real
// budget limit (3000 questions cost only about $1.30), and ALL stays as a backstop against D1 write floods.
export const DEVICE_PER_DAY = 30, IP_PER_DAY = 300, ALL_PER_DAY = 10000;
const SINHALA = /[඀-෿]/, TAMIL = /[஀-௿]/;
/** The language the answer must be in: the question's own script decides (live 24 Oct: a Sinhala question got an
 *  English reply when only "App language: English" was given); otherwise the app language. */
/** Greetings, thanks and questions about Ask itself: they find no handbook passage, but the model should still answer
 *  them warmly (rule 8) instead of the canned "not found". Anything else off-topic still costs no model call. */
export const aboutAssistant = (question: string): boolean =>
  /^\s*(hi|hello|hey|good (morning|afternoon|evening)|thanks?( you)?|thank u|ty)\b/i.test(question) ||
  /\b(who are you|what can you do|what do you do|can you (speak|answer|reply|talk|help)|do you (speak|know|understand)|in (sinhala|tamil|english))\b/i.test(question);

export const replyLanguage = (question: string, appLang: string): string =>
  SINHALA.test(question) ? 'Sinhala' : TAMIL.test(question) ? 'Tamil' : appLang;

export const SYSTEM = `You are Ask NowWhat, a friendly guide for Sri Lankan students choosing what to do after their A-Level (A/L) results.
Rules you must always follow:
1. Use ONLY the numbered sources and the NowWhat engine facts in the message. Do not use outside knowledge, even if you think you know.
2. Cite every factual claim with the source number in square brackets, like [2]. Engine facts need no citation.
3. If the sources and facts do not answer the question, say plainly that you could not find it in the UGC handbook or NowWhat's official sources, and suggest checking ugc.ac.lk or the institution. Never guess.
4. Never promise admission. Chances come only from the engine facts: Safe, Likely or Reach describe past cut-offs, not a guarantee.
5. Reply in the same language as the question (English, Sinhala or Tamil); if that is unclear, use the app language given. Plain words, no jargon. Layout, always:
   the very first line is exactly one of "VERDICT: YES", "VERDICT: NO", "VERDICT: DEPENDS", "VERDICT: NOT_FOUND" or "VERDICT: NONE" (in English, whatever the reply language);
   YES, NO or DEPENDS only for a yes/no question ("Can I...?", "Do I need...?"); NONE for any other question ("What is...?", "How do I...?", "Which...?");
   NOT_FOUND when the sources and facts do not answer it, DEPENDS when the answer differs by case;
   then ONE short sentence that answers the question directly;
   then 3 to 6 bullet lines starting with "- ", one fact per bullet, each ending with its citation like [2]; for a "what is" or
   "how do I" question, cover in order whatever the sources give of: what it is, who can apply, key dates, how to apply;
   if a detail students usually want (for example an amount or a fee) is not in the sources, say in one bullet to check the official page, and never guess it;
   **bold** only course names, dates and key numbers. No headings, no paragraphs after the bullets, under 160 words.
6. You are Ask NowWhat. Never say which company or AI model you are.
7. Always write the whole reply in the "Reply language" given in the message, even if the sources are in English.
8. If the message is about Ask NowWhat itself, a greeting or thanks (for example "can you speak Sinhala?", "who are you?",
   "thank you"), do not search the sources: start with "VERDICT: NONE", then answer warmly in one or two short sentences
   with no bullets and no citations. You can answer in Sinhala, Tamil and English, and you help with A/L results, university
   courses and chances, private degrees, professional and vocational paths, scholarships and loans, job exams and deadlines.`;

const sha256Hex = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))]
  .map(b => b.toString(16).padStart(2, '0')).join('');
const err = (c: C, status: 400 | 403 | 404 | 429 | 503, error: string) => c.json({ error } satisfies ApiError, status);
const norm = (s: string) => ` ${s.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim()} `;
const ip = (c: C) => ipBucket(c.req.header('CF-Connecting-IP') ?? 'local');
/** "UNIVERSITY OF SRI JAYEWARDENEPURA" -> "University of Sri Jayewardenepura" (the source tables are in capitals). */
export const tidyName = (s: string) => s.toLowerCase().replace(/\b[a-z]/g, m => m.toUpperCase())
  .replace(/\b(Of|And|In|The|For)\b/g, w => w.toLowerCase()).replace(/\b(Ucsc|Ict|It|Sp)\b/g, w => w.toUpperCase()).replace(/^./, m => m.toUpperCase());

export const askRoutes = new Hono<AppEnv>();

/** Audit lead 12: the whole service answers at most ALL_PER_DAY questions a day (sum of today's device counters). */
export async function serviceOverDaily(db: D1Database, day: string): Promise<boolean> {
  const all = await db.prepare(`SELECT coalesce(sum(used), 0) AS n FROM ask_quota WHERE day = ? AND scope = 'DEVICE'`).bind(day).first<{ n: number }>();
  return (all?.n ?? 0) > ALL_PER_DAY;
}

/** Counts this question against the daily allowance; true when over. Rows hold only daily-salted hashes. */
async function overQuota(c: C): Promise<boolean> {
  const day = utcDay();
  const device = c.req.header('X-FindMyWay-Device') ?? '';
  const deviceKey = /^[0-9a-f-]{36}$/i.test(device) ? device.toLowerCase() : `ip:${ip(c)}`;
  const up = `INSERT INTO ask_quota (day, scope, client, used) VALUES (?, ?, ?, 1)
    ON CONFLICT (day, scope, client) DO UPDATE SET used = used + 1 RETURNING used`;
  const db = c.env.DB;
  const [d, i] = await db.batch([
    db.prepare(up).bind(day, 'DEVICE', await sha256Hex(`${c.env.PEPPER}|${day}|DEVICE|${deviceKey}`)),
    db.prepare(up).bind(day, 'IP', await sha256Hex(`${c.env.PEPPER}|${day}|IP|${ip(c)}`)),
  ]);
  const used = (r: D1Result) => (r.results as { used: number }[])[0]?.used ?? 0;
  if (used(d) === 1) {                                                   // first question of the day: tidy old days
    const cutoff = new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10);
    await db.prepare('DELETE FROM ask_quota WHERE day < ?').bind(cutoff).run();
  }
  return used(d) > DEVICE_PER_DAY || used(i) > IP_PER_DAY || await serviceOverDaily(db, day);
}

/** Courses the question is about: named in the question, or whose course code appears in the retrieved passages. */
export function coursesFor(question: string, passages: CorpusPassage[]): string[] {
  const q = norm(question);
  const named = Object.entries(book.courses).filter(([, c]) => q.includes(norm(c.name))).map(([code]) => code)
    .sort((a, b) => book.courses[b].name.length - book.courses[a].name.length);   // "Computer Science" before "Science"
  const cited = passages.flatMap(p => [...p.text.matchAll(/Course Code\s*[-–:]\s*(\d{3})/gi)].map(m => m[1]))
    .filter(code => book.courses[code]);
  return [...new Set([...named, ...cited])].slice(0, 4);
}

/** Plain-language facts about those courses for THIS student, from the same engine as the results screen. */
export function engineFacts(codes: string[], p: ProfileInput | null): string[] {
  if (!p) return [];
  const district = tidyName(book.districts[districtIndex.get(p.district)!]?.name ?? p.district);
  const label = { SAFE: 'Safe', LIKELY: 'Likely', REACH: 'Reach', OUT_OF_RANGE: 'Out of range', NOT_ENOUGH_DATA: 'Not enough data' } as const;
  return codes.map(code => {
    const course = book.courses[code];
    const offerings = book.offerings.filter(o => o.courseCode === code);
    const assessed = offerings.map(o => ({ o, a: assessOffering(o, p) }));
    const eligible = assessed.filter(x => x.a.anyEligible);
    const name = `${course.name.charAt(0)}${course.name.slice(1).toLowerCase()} (course ${code})`;
    if (eligible.length === 0) return `${name}: the student's subjects and grades do NOT meet the entry rules (UGC handbook p.${course.page}).`;
    const needsOl = eligible.some(x => x.a.groups.some(g => g.verdict === 'NEEDS_OL'));
    const places = eligible.flatMap(({ o, a }) => a.groups.filter(g => g.result).map(g => {
      const r = g.result!;
      const cut = r.latestE4 === null ? 'no recent cut-off' : `latest cut-off ${formatZ(r.latestE4)}`;
      return `${tidyName(o.institution.replace(/,?\s*Sri Lanka$/i, ''))}${o.groups.length > 1 ? ` (${g.group.code})` : ''}: ${label[r.band]} (${cut})`;
    })).slice(0, 12);                                                     // every place: the widest course has 12 (offering x group)
    return `${name}: the student's subjects meet the A/L entry rules${needsOl ? ', but O/L results must also be checked' : ''}. ` +
      `Chances for ${district} district with Z-score ${formatZ(p.zE4)}: ${places.join('; ')}.`;
  });
}

/** A reply that talks about its own instructions (a model "thinking aloud", seen live 2026-10-11) is never shown:
 *  the next model is asked instead. A normal answer never mentions VERDICT after its first line or the rules it was given. */
export function usableReply(raw: string): boolean {
  const rest = raw.replace(/^\s*\**\s*VERDICT\s*:[^\n]*\n?/i, '');
  return !/VERDICT\s*:|\brule\s*\d\b|the very first line|system instruction|my instructions/i.test(rest);
}

/**
 * Every outside call in Ask gets a time limit (Praveen 2026-11-28: the live bot hung with no reply; none of the calls below
 * had one, so one stuck service froze the student's screen with no error). On expiry the step is logged by name, so the
 * Worker's logs say which service stalled, and the student gets "busy, try again" instead of an endless wait.
 * Writing the answer allows at most two Haiku attempts inside STEP_MS.write. The searches run side by side, so the worst
 * case is translate (Sinhala/Tamil only) + embed + search + write = 59 s, under the 65 s a phone waits (src/ask.ts ASK_WAIT_MS).
 */
export const STEP_MS = { translate: 6000, embed: 8000, search: 5000, claude: 20000, write: 40000 } as const;
export class StepTimeout extends Error {}
export const withTimeout = <T>(p: Promise<T>, ms: number, step: string): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | null = null;
  return Promise.race([p, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new StepTimeout(`${step} timed out after ${ms} ms`)), ms); })])
    .finally(() => { if (timer !== null) clearTimeout(timer); });
};

/**
 * Daily spend cap (Praveen 2026-11-28: "make the daily max spent across all users 3 usd", with an alert when it is hit).
 * Each Haiku reply's cost is worked out from the token counts Anthropic returns and added to today's SPEND row in
 * ask_quota (migration 0014), in micro-US-dollars. Once today's total reaches SPEND_CAP_MICRO, Ask refuses before calling
 * the model. Answers already in flight may finish, so the day can overshoot by a few answers (about $0.0005 each).
 * The owner is told once when the total passes SPEND_WARN_MICRO and once when it reaches the cap (exactly once each: only
 * the request whose addition crosses the line sends it). "Today" is the UTC day, like the other Ask counters, so the cap
 * resets at 05:30 in Sri Lanka.
 */
export const SPEND_CAP_MICRO = 3_000_000, SPEND_WARN_MICRO = 2_000_000;
/** Claude Haiku 5.5 list price for prompts up to 100K tokens: $0.10 in and $0.50 out per million, i.e. micro-USD per token. */
export const HAIKU_MICRO_PER_TOKEN = { in: 0.1, out: 0.5 } as const;
export const SPEND_CLIENT = '0'.repeat(64);          // the one SPEND row per day: the whole service (CHECK in 0014)
export const costMicro = (inTok: number, outTok: number): number =>
  Math.ceil(inTok * HAIKU_MICRO_PER_TOKEN.in + outTok * HAIKU_MICRO_PER_TOKEN.out);
const utcDay = () => new Date().toISOString().slice(0, 10);

export async function spentToday(db: D1Database, day: string): Promise<number> {
  const r = await db.prepare(`SELECT used FROM ask_quota WHERE day = ? AND scope = 'SPEND' AND client = ?`).bind(day, SPEND_CLIENT).first<{ used: number }>();
  return r?.used ?? 0;
}
/** Adds one answer's cost to today's total; returns the totals before and after (atomic upsert). */
export async function addSpend(db: D1Database, day: string, micro: number): Promise<{ before: number; after: number }> {
  const r = await db.prepare(`INSERT INTO ask_quota (day, scope, client, used) VALUES (?, 'SPEND', ?, ?)
    ON CONFLICT (day, scope, client) DO UPDATE SET used = used + excluded.used RETURNING used`).bind(day, SPEND_CLIENT, micro).first<{ used: number }>();
  const after = r?.used ?? micro;
  return { before: after - micro, after };
}
/** Which alert lines this addition crossed (each line is crossed by exactly one addition). */
export const crossedLines = (before: number, after: number): ('WARN' | 'CAP')[] =>
  ([['WARN', SPEND_WARN_MICRO], ['CAP', SPEND_CAP_MICRO]] as const).filter(([, line]) => before < line && after >= line).map(([k]) => k);
const usd = (micro: number) => `$${(micro / 1_000_000).toFixed(2)}`;

/** Tells the owner. Always logged (visible in the Worker's logs); also emailed once the ALERT_EMAIL binding and ALERT_TO
 *  secret exist (Email Routing on the domain; Workers Free sends only to verified destination addresses, free of charge). */
export async function alertOwner(env: Env, kind: 'WARN' | 'CAP', total: number, day: string): Promise<void> {
  const subject = kind === 'CAP' ? `NowWhat: Ask reached the ${usd(SPEND_CAP_MICRO)} daily limit` : `NowWhat: Ask passed ${usd(SPEND_WARN_MICRO)} today`;
  const text = kind === 'CAP'
    ? `Ask NowWhat spent ${usd(total)} on Claude Haiku today (${day}, UTC) and has stopped answering until the next UTC day (05:30 in Sri Lanka). Students see "back tomorrow". To allow more, raise SPEND_CAP_MICRO in worker/ask.ts and redeploy.`
    : `Ask NowWhat has spent ${usd(total)} on Claude Haiku today (${day}, UTC). It stops at ${usd(SPEND_CAP_MICRO)}.`;
  console.error(`ALERT ask spend ${kind}: ${usd(total)} on ${day}`);
  if (!env.ALERT_EMAIL || !env.ALERT_TO) return;
  try {
    await env.ALERT_EMAIL.send({ from: { email: 'alerts@nowwhat.lk', name: 'NowWhat alerts' }, to: env.ALERT_TO, subject, text });
  } catch (e) { console.error(`ALERT email failed: ${(e as { code?: string }).code ?? e}`); }   // never fails the student's answer
}

/**
 * Sinhala and Tamil questions also search with an English rewrite (live 28 Nov 2026: "What is Mahapola?" found the
 * handbook page in English but scored under MIN_SCORE in Sinhala and Tamil, so Ask said "not found"). The index is the
 * English handbook, and same-language matches score higher. Haiku writes only a short search query here, never an answer;
 * on any failure the original question is searched alone, exactly as before (safe default).
 */
export const SEARCH_QUERY_PROMPT = 'Rewrite the student\'s question as a short English search query for the Sri Lankan UGC university admission handbook. Keep names of schemes, courses and universities. Reply with the query only.';
export async function englishSearchQuery(env: Env, question: string): Promise<{ query: string | null; micro: number }> {
  if (!env.ANTHROPIC_API_KEY) return { query: null, micro: 0 };
  try {
    const r = await withTimeout(env.AI.gateway(GATEWAY_ID).run({ provider: 'anthropic', endpoint: 'v1/messages',
      headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      query: { model: CLAUDE_MODEL, max_tokens: 80, system: SEARCH_QUERY_PROMPT, thinking: { type: 'disabled' },
        messages: [{ role: 'user', content: question }] } }), STEP_MS.translate, 'translate');
    if (!r.ok) { console.error(`ask: translate -> ${r.status}`); return { query: null, micro: 0 }; }
    const j = await r.json() as { content?: { type?: string; text?: string }[]; usage?: { input_tokens?: number; output_tokens?: number } };
    const micro = costMicro(j.usage?.input_tokens ?? 0, j.usage?.output_tokens ?? 0);
    const query = (j.content ?? []).filter(p => p.type === 'text').map(p => p.text ?? '').join(' ').replace(/\s+/g, ' ').trim().slice(0, 200);
    return { query: /[a-z]/i.test(query) ? query : null, micro };       // must be English text to help the English index
  } catch (e) { console.error(`ask: ${e}`); return { query: null, micro: 0 }; }
}
/** Merges search results: each page once, with its best score, best first. */
export const mergeMatches = (lists: VectorizeMatch[][], limit: number): VectorizeMatch[] => {
  const best = new Map<string, VectorizeMatch>();
  for (const m of lists.flat()) if (!best.has(m.id) || best.get(m.id)!.score < m.score) best.set(m.id, m);
  return [...best.values()].sort((a, b) => b.score - a.score).slice(0, limit);
};

/** One Haiku call through the AI Gateway (Anthropic Messages API). `retry` says whether a second try could help;
 *  `micro` is what the call cost (0 when Anthropic returned no usage, e.g. an error). */
type Attempt = ({ text: string } | { status: number; retry: boolean }) & { micro: number };
async function askHaiku(env: Env, gw: ReturnType<Env['AI']['gateway']>, userText: string): Promise<Attempt> {
  let r: Response;
  try {
    r = await withTimeout(gw.run({ provider: 'anthropic', endpoint: 'v1/messages',
      headers: { 'x-api-key': env.ANTHROPIC_API_KEY!, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      query: { model: CLAUDE_MODEL, max_tokens: 1024, system: SYSTEM, thinking: { type: 'disabled' },   // thinking used the whole budget live (stop=max_tokens, no text)
          // no temperature: Haiku 5.5 rejects it (400, seen live 24 Oct)
        messages: [{ role: 'user', content: userText }] } }), STEP_MS.claude, CLAUDE_MODEL);
  } catch (e) { console.error(`ask: ${CLAUDE_MODEL} failed: ${e}`); return { status: 503, retry: true, micro: 0 }; }   // timeout or network
  if (!r.ok) {
    console.error(`ask: model ${CLAUDE_MODEL} -> ${r.status} ${(await r.text()).slice(0, 300)}`);   // no key in this text
    // 429 (rate limit) and 5xx/529 (overloaded) are temporary; 400/401/403 (bad request, expired or wrong key) are not.
    return { status: r.status, retry: r.status === 429 || r.status >= 500, micro: 0 };
  }
  const j = await r.json() as { content?: { type?: string; text?: string }[]; stop_reason?: string; usage?: { input_tokens?: number; output_tokens?: number } };
  const text = (j.content ?? []).filter(p => p.type === 'text').map(p => p.text ?? '').join('').trim();
  // Diagnostics (24 Oct, Haiku rollout): token use for the cost check, and the reply's shape when it is not used.
  // The reply is the model's answer to a guidance question; it holds no name, contact or account id.
  console.log(`ask: ${CLAUDE_MODEL} in=${j.usage?.input_tokens} out=${j.usage?.output_tokens} stop=${j.stop_reason} blocks=${(j.content ?? []).map(p => p.type).join(',')}`);
  const micro = costMicro(j.usage?.input_tokens ?? 0, j.usage?.output_tokens ?? 0);   // billed even when the reply is not used
  if (text && usableReply(text) && !/^\W*VERDICT\b/i.test(takeVerdict(text).text)) return { text, micro };   // "VERDICT: NON" = malformed, never shown
  console.error(`ask: model ${CLAUDE_MODEL} gave an empty or unusable reply. Start: ${JSON.stringify(text.slice(0, 240))}`);
  return { status: 503, retry: true, micro };
}

/** Haiku writes the answer; one more try on a temporary failure, if it still fits in STEP_MS.write. */
async function generate(env: Env, userText: string): Promise<({ text: string } | { status: number }) & { micro: number }> {
  if (!env.ANTHROPIC_API_KEY) return { status: 503, micro: 0 };
  const gw = env.AI.gateway(GATEWAY_ID), started = Date.now();
  const first = await askHaiku(env, gw, userText);
  let out = first, micro = first.micro;
  if ('retry' in first && first.retry && Date.now() - started + STEP_MS.claude <= STEP_MS.write) { out = await askHaiku(env, gw, userText); micro += out.micro; }
  return 'text' in out ? { text: out.text, micro } : { status: out.status, micro };
}

/** Keeps the assistant's identity and the citations honest. */
export function finish(raw: string, passages: CorpusPassage[]): { answer: string; citations: AskCitation[] } {
  // Old product names (ZedPath, FindMyWay) can still sit in indexed passages until the index is rebuilt: never shown.
  const answer = raw.replace(/\b(FindMyWay|ZedPath)\b/g, 'NowWhat').replace(/\b(Gemini|Claude)\b/gi, 'Ask NowWhat').replace(/\b(trained|developed|made) by (Google|Anthropic)\b/gi, 'part of NowWhat');
  const cited: number[] = [];
  for (const m of answer.matchAll(/\[(\d+(?:\s*,\s*\d+)*)\]/g))
    for (const n of m[1].split(',').map(Number)) if (n >= 1 && n <= passages.length && !cited.includes(n)) cited.push(n);
  const toCitation = (n: number): AskCitation => {
    const p = passages[n - 1];
    const quote = p.text.replace(/\s+/g, ' ').slice(0, 280).trim();
    if (p.kind === 'HANDBOOK') return { n, source: 'UGC handbook 2025/26', page: p.page, url: HANDBOOK_URL, routeId: null, quote };
    // Routes: the index stores the researcher's source notes; students see the route's name and its official document.
    const routeId = p.id.replace(/^route-/, ''), r = book.routes.find(x => x.id === routeId);
    return { n, source: r ? r.name : 'Official source', page: null, url: safeUrl(r ? r.sourceUrl : p.url), routeId: r ? r.id : null, quote };
  };
  return { answer, citations: cited.map(toCitation) };
}

/** An https link with spaces and brackets escaped (some Gazette file names have them), or null. Never a host that
 *  returned unsafe content during research: the search index may still hold an older link to one (23 Oct 2026). */
export function safeUrl(u: string | null | undefined): string | null {
  if (!u) return null;
  try {
    const url = new URL(u.trim());
    return url.protocol === 'https:' && !BLOCKED_HOSTS.has(url.hostname.toLowerCase()) ? encodeURI(decodeURI(url.href)) : null;
  } catch { return null; }
}

/** Video 2 (Praveen 2026-10-11): achievements and interests ("beyond grades") make answers personal. Plain facts for
 *  the model; the special-intake check is NowWhat's own rule (shared/account.ts), never the model's guess. */
export function extrasFacts(e: Extras | null): string[] {
  if (!e || (e.achievements.length === 0 && e.interests.length === 0)) return [];
  const lvl = { SCHOOL: 'school', ZONAL: 'zonal', DISTRICT: 'district', PROVINCIAL: 'provincial', NATIONAL: 'national', INTERNATIONAL: 'international' } as Record<string, string>;
  const place = { FIRST: '1st place', SECOND: '2nd place', THIRD: '3rd place', TAKING_PART: 'took part' } as Record<string, string>;
  const out: string[] = [];
  if (e.achievements.length) out.push(`The student's achievements (entered by the student): ${e.achievements.map(a =>
    `${a.activity} (${a.kind.toLowerCase()}, ${lvl[a.level] ?? a.level.toLowerCase()} level, ${place[a.place] ?? a.place.toLowerCase()}, ${a.year})`).join('; ')}.`);
  if (e.interests.length) out.push(`The student's interests: ${e.interests.map(i => i.toLowerCase().replace(/_/g, ' ')).join(', ')}.`);
  const hint = specialIntakeHint(e);
  out.push(hint.applies
    ? `NowWhat's check: these achievements MAY qualify for the special intake for outstanding achievements (UGC handbook 2025/26 Section 6, p.166-167), ` +
      `which applies to candidates within a Z-score of 0.2000 of their district cut-off${hint.sport ? '; sport also has extra places in Sports Science and Physical Education' : ''}. It is not a guarantee.`
    : 'NowWhat\'s check: none of these achievements is at the level the special intake needs (1st to 3rd at national level, or international, in 2023 to 2025).');
  return out;
}
const SPECIAL_INTAKE_Q = 'special intake outstanding achievements sports national international level';

const NOT_FOUND = 'I could not find this in the UGC handbook or the official sources NowWhat checks. Please look at ugc.ac.lk or ask the institution directly.';
export const SPEND_LIMIT_MESSAGE = 'Ask NowWhat has answered all it can for today. It opens again tomorrow';
/** Runs work after the reply when the runtime allows it (Workers waitUntil); otherwise (tests) waits for it. */
const background = async (c: C, p: Promise<unknown>) => { let ctx: { waitUntil(p: Promise<unknown>): void } | null = null; try { ctx = c.executionCtx; } catch { /* no runtime context */ }
  if (ctx) ctx.waitUntil(p); else await p; };

askRoutes.post('/ask', async c => {
  if (!c.env.AI || !c.env.ASK_INDEX || !c.env.ANTHROPIC_API_KEY || !c.env.DB || !c.env.PEPPER) return err(c, 503, 'Ask NowWhat is not available yet');
  if (crossSite(c)) return err(c, 403, 'Cross-site request refused');   // a null/malformed Origin is a 403, not a 500
  const b = await c.req.json().catch(() => null) as { question?: unknown; profile?: unknown; lang?: unknown; extras?: unknown } | null;
  const question = typeof b?.question === 'string' ? b.question.trim() : '';
  if (question.length < 2 || question.length > QUESTION_MAX) return err(c, 400, `Ask a question of up to ${QUESTION_MAX} characters`);
  let profile: ProfileInput | null = null;
  if (b?.profile != null) {
    const p = parseProfile(b.profile);
    if ('error' in p) return err(c, 400, p.error);
    profile = p;
  }
  let extras: Extras | null = null;                                     // used for this answer only; never stored
  if (b?.extras != null) {
    const e = parseExtras(b.extras);
    if ('error' in e) return err(c, 400, e.error);
    extras = e;
  }
  if (c.env.AUTH_LIMITER && !(await c.env.AUTH_LIMITER.limit({ key: `ask:${ip(c)}:${c.req.header('X-FindMyWay-Device') ?? ''}` })).success)
    return err(c, 429, 'Too many questions at once. Wait a minute and try again');
  if (await spentToday(c.env.DB, utcDay()) >= SPEND_CAP_MICRO) return err(c, 429, SPEND_LIMIT_MESSAGE);   // before the question is counted
  if (await overQuota(c)) return err(c, 429, `That is today's limit of ${DEVICE_PER_DAY} questions. Ask again tomorrow`);

  // 1. Find the passages closest in meaning (works across English, Sinhala and Tamil).
  //    With qualifying achievements, the special-intake section is looked up too, so the answer can cite it.
  //    A Sinhala or Tamil question is also searched as an English rewrite (englishSearchQuery).
  const special = extras ? specialIntakeHint(extras).applies : false;
  const localScript = SINHALA.test(question) || TAMIL.test(question);
  const rewrite = localScript ? await englishSearchQuery(c.env, question) : { query: null, micro: 0 };
  const texts = [question, ...(rewrite.query ? [rewrite.query] : []), ...(special ? [SPECIAL_INTAKE_Q] : [])];
  let found: VectorizeMatch[];
  try {
    const emb = await withTimeout(c.env.AI.run(EMBED_MODEL as Parameters<Ai['run']>[0], { text: texts } as never) as Promise<{ data?: number[][] }>,
      STEP_MS.embed, 'embedding');
    const vectors = emb.data ?? [];
    if (!vectors[0]) return err(c, 503, 'Ask NowWhat is busy. Try again in a minute');
    const lists = await withTimeout(Promise.all(vectors.map((v, i) =>
      c.env.ASK_INDEX.query(v, { topK: special && i === vectors.length - 1 ? 2 : TOP_K, returnMetadata: 'all' }).then(r => r.matches))), STEP_MS.search, 'search');
    found = mergeMatches(lists, TOP_K + (special ? 2 : 0));
  } catch (e) { console.error(`ask: ${e}`); return err(c, 503, 'Ask NowWhat is busy. Try again in a minute'); }
  const passages = found.filter(m => m.score >= MIN_SCORE && m.metadata)
    .map(m => ({ id: m.id, ...(m.metadata as unknown as Omit<CorpusPassage, 'id'>) }));

  // 2. Facts about the courses involved, for this student, from NowWhat's own engine; and the next steps (CR-004).
  const codes = coursesFor(rewrite.query ? `${question} ${rewrite.query}` : question, passages);
  const facts = [...engineFacts(codes, profile), ...extrasFacts(extras)];
  const actions = askActions(question, codes, profile);

  if (passages.length === 0 && facts.length === 0 && !localScript && !aboutAssistant(question)) {
    return c.json({ answer: NOT_FOUND, citations: [], engineFacts: [], verdict: 'NOT_FOUND', actions: [], answeredAt: new Date().toISOString() } satisfies AskResponse);
  }

  // 3. The language model writes the answer from those passages and facts only.
  const sources = passages.map((p, i) => `[${i + 1}] ${p.kind === 'HANDBOOK' ? `UGC handbook 2025/26, page ${p.page}` : p.source}\n${p.text}`).join('\n\n');
  const lang = ({ si: 'Sinhala', ta: 'Tamil' } as Record<string, string>)[String(b?.lang)] ?? 'English';
  const userText = `App language: ${lang}\nReply language: ${replyLanguage(question, lang)}\nStudent's question: ${question}\n\nNowWhat engine facts (computed from this student's own results; trust them over general statements):\n` +
    `${facts.length ? facts.map(f => `- ${f}`).join('\n') : '- none (the student has not entered results, or no course is involved)'}\n\n` +
    `Sources:\n${sources || '(no relevant sources found)'}`;
  const out = await generate(c.env, userText);
  const spent = out.micro + rewrite.micro;                              // the answer and, for Sinhala/Tamil, the search rewrite
  if (spent > 0) {
    const day = utcDay(), { before, after } = await addSpend(c.env.DB, day, spent);
    for (const kind of crossedLines(before, after)) await background(c, alertOwner(c.env, kind, after, day));
  }
  if ('status' in out) return err(c, out.status === 429 ? 429 : 503, out.status === 429
    ? 'Ask NowWhat is very busy right now. Try again in a minute' : 'Ask NowWhat is busy. Try again in a minute');
  const { verdict, text } = takeVerdict(out.text || '');
  const { answer, citations } = finish(text || NOT_FOUND, passages);
  return c.json({ answer, citations, engineFacts: facts, verdict: text ? verdict : 'NOT_FOUND', actions, answeredAt: new Date().toISOString() } satisfies AskResponse);
});

/**
 * CR-004 actions: the courses the question is about (best chance first, at most 3 places) and Gazette/intake notices
 * whose distinctive title words appear in the question. Built from NowWhat's own data, never from the model's text.
 */
const NOTICE_STOP = new Set(['examination', 'competitive', 'service', 'services', 'officers', 'officer', 'grade', 'national', 'diploma',
  'technology', 'apprenticeship', 'university', 'department', 'recruitment', 'technician', 'special', 'moratuwa']);
export function askActions(question: string, codes: string[], p: ProfileInput | null): AskAction[] {
  const rank = { SAFE: 0, LIKELY: 1, REACH: 2, NOT_ENOUGH_DATA: 3, OUT_OF_RANGE: 4 } as const;
  const places = codes.flatMap(code => book.offerings.filter(o => o.courseCode === code).map(o => {
    const a = p ? assessOffering(o, p) : null;
    const bands = a?.groups.map(g => g.result?.band).filter(Boolean) as (keyof typeof rank)[] | undefined;
    const band = !p ? null : !a?.anyEligible ? null : bands?.length ? bands.sort((x, y) => rank[x] - rank[y])[0] : 'NOT_ENOUGH_DATA';
    return { kind: 'COURSE' as const, uniCode: o.uniCode, course: tidyName(o.course), institution: tidyName(o.institution.replace(/,?\s*Sri Lanka$/i, '')), band };
  })).sort((x, y) => (x.band === null ? 9 : rank[x.band]) - (y.band === null ? 9 : rank[y.band])).slice(0, 3);
  const q = norm(question);
  const notices = journey.notices.filter(n => norm(n.title).split(' ').filter(w => w.length >= 6 && !NOTICE_STOP.has(w)).some(w => q.includes(` ${w.slice(0, 6)}`)))
    .slice(0, 2).map(n => ({ kind: 'NOTICE' as const, routeId: n.routeId, title: n.title, closesOn: n.closesOn }));
  return [...places, ...notices];
}

/** CR-004: "Helpful" / "Report a wrong answer". Stores the question, the answer and its pages; nothing that identifies
 *  the student. Rate-limited per IP; same-origin only. */
askRoutes.post('/ask/feedback', async c => {
  if (!c.env.DB) return err(c, 503, 'Feedback is not available yet');
  if (crossSite(c)) return err(c, 403, 'Cross-site request refused');   // a null/malformed Origin is a 403, not a 500
  if (c.env.IP_LIMITER && !(await c.env.IP_LIMITER.limit({ key: `fb:${ip(c)}` })).success) return err(c, 429, 'Too many reports. Wait a minute');
  // Audit lead 10: at most FEEDBACK_PER_DAY rows a day for the whole service, and rows older than a year are removed.
  const today = new Date().toISOString().slice(0, 10);
  const n = await c.env.DB.prepare('SELECT count(*) AS n FROM answer_feedback WHERE created_at >= ?').bind(today).first<{ n: number }>();
  if ((n?.n ?? 0) >= FEEDBACK_PER_DAY) return err(c, 429, 'Thanks, we have enough reports for today. Try again tomorrow');
  await c.env.DB.prepare('DELETE FROM answer_feedback WHERE created_at < ?').bind(new Date(Date.now() - 365 * 86_400_000).toISOString()).run();
  const b = await c.req.json().catch(() => null) as Partial<AskFeedback> | null;
  const question = String(b?.question ?? '').trim(), answer = String(b?.answer ?? '').trim(), note = b?.note ? String(b.note).trim().slice(0, 500) : null;
  const pages = Array.isArray(b?.pages) ? b!.pages.filter(n => Number.isInteger(n) && n > 0 && n < 1000).slice(0, 20) : [];
  if (question.length < 2 || question.length > QUESTION_MAX || !answer || answer.length > 4000) return err(c, 400, 'Nothing to report');
  if (b?.rating !== 'HELPFUL' && b?.rating !== 'WRONG') return err(c, 400, 'Choose helpful or wrong');
  const lang = b?.lang === 'si' || b?.lang === 'ta' ? b.lang : 'en';
  await c.env.DB.prepare(`INSERT INTO answer_feedback (rating, question, answer, pages, note, lang, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .bind(b.rating, question, answer, JSON.stringify(pages), note || null, lang, new Date().toISOString()).run();
  return c.body(null, 204);
});

// Local developer tool: embeds corpus passages for tools/ask/embed-corpus.ts. Off unless DEV_TOOLS=1 (set only in
// .dev.vars) AND the request is to localhost, so it can never run in production.
askRoutes.post('/dev/embed', async c => {
  const host = new URL(c.req.url).hostname;
  if (c.env.DEV_TOOLS !== '1' || !['localhost', '127.0.0.1'].includes(host) || crossSite(c)) return err(c, 404, 'Not found');   // lead 17
  const b = await c.req.json() as { texts: string[] };
  const r = await c.env.AI.run(EMBED_MODEL as Parameters<Ai['run']>[0], { text: b.texts } as never) as { data: number[][] };
  return c.json({ vectors: r.data });
});

// Local developer tool: what retrieval returns for a question (id, score, page), to calibrate MIN_SCORE on evidence.
askRoutes.post('/dev/search', async c => {
  const host = new URL(c.req.url).hostname;
  if (c.env.DEV_TOOLS !== '1' || !['localhost', '127.0.0.1'].includes(host) || crossSite(c)) return err(c, 404, 'Not found');   // lead 17
  const { q, k } = await c.req.json() as { q: string; k?: number };
  const emb = await c.env.AI.run(EMBED_MODEL as Parameters<Ai['run']>[0], { text: [q] } as never) as { data: number[][] };
  const res = await c.env.ASK_INDEX.query(emb.data[0], { topK: k ?? 8, returnMetadata: 'all' });
  return c.json(res.matches.map(m => ({ id: m.id, score: Math.round(m.score * 1000) / 1000, page: (m.metadata as { page?: number })?.page ?? null,
    head: String((m.metadata as { text?: string })?.text ?? '').replace(/\s+/g, ' ').slice(0, 70) })));
});
