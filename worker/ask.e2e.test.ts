// Ask NowWhat end-to-end checks (ASK-001..): verdict line, leaked-reasoning filter, answer layout, citations and links,
// question validation, model fallback order, daily allowance, and suggested questions for three more profiles.
// No network at all: Workers AI, Vectorize and the model gateway are stand-ins, and global fetch throws if anything
// tries to reach out. Adds only NEW cases; worker/ask.test.ts keeps its own.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import app from './index.ts';
import { createTestD1 } from './testing/d1-sqlite.ts';
import { ALL_PER_DAY, CLAUDE_MODEL, SEARCH_QUERY_PROMPT, englishSearchQuery, mergeMatches, DEVICE_PER_DAY, IP_PER_DAY, SPEND_CAP_MICRO, SPEND_CLIENT, SPEND_LIMIT_MESSAGE, SPEND_WARN_MICRO, STEP_MS, costMicro, crossedLines, StepTimeout, SYSTEM, finish, replyLanguage, safeUrl, usableReply, withTimeout } from './ask.ts';
import { ASK_WAIT_MS } from '../src/ask.ts';
import { BLOCKED_HOSTS } from './syllabi.ts';
import { HANDBOOK_URL, QUESTION_MAX, takeVerdict, type AskResponse, type CorpusPassage } from '../shared/ask.ts';
import { layoutAnswer } from '../shared/answer.ts';
import { askSuggestions } from '../src/ask-suggest.ts';
import { setLang } from '../src/i18n/index.ts';
import type { ListEntry } from '../shared/list.ts';

const P50: Omit<CorpusPassage, 'id'> = { kind: 'HANDBOOK', source: 'UGC handbook 2025/26', page: 50, url: null,
  text: '2.2.3.1 Medicine (Course Code : 001) Minimum eligibility requirements: at least C grades in two of Biology, Chemistry and Physics.' };
const P70: Omit<CorpusPassage, 'id'> = { kind: 'HANDBOOK', source: 'UGC handbook 2025/26', page: 70, url: null,
  text: '2.2.4.5 Physical Science (Course Code - 013) Minimum eligibility requirements: at least S grades in three subjects.' };

type Part = { text?: string; thought?: boolean };   // thought = a Haiku "thinking" block, never shown
let env: Env, raw: ReturnType<typeof createTestD1>['raw'];
let replies: (Part[] | number)[];          // per Haiku call: blocks of a 200 reply, or an HTTP status
let endpoints: string[];

const realFetch = globalThis.fetch;
beforeAll(() => { globalThis.fetch = (() => { throw new Error('network call attempted in a no-network test'); }) as typeof fetch; });
afterAll(() => { globalThis.fetch = realFetch; });

beforeEach(() => {
  const t = createTestD1(); raw = t.raw;
  replies = [];
  endpoints = [];
  const ai = {
    run: async () => ({ data: [new Array(1024).fill(0.01)] }),
    gateway: () => ({ run: async (req: { endpoint: string }) => {
      endpoints.push(req.endpoint);
      const r = replies.shift() ?? [{ text: 'VERDICT: NONE\nFallback answer [1].' }];
      if (typeof r === 'number') return new Response('{}', { status: r });
      return Response.json({ content: r.map(p => p.thought ? { type: 'thinking', thinking: p.text } : { type: 'text', text: p.text }) });
    } }),
  };
  env = { DB: t.d1, PEPPER: 'test-pepper', ANTHROPIC_API_KEY: 'test-key', AI: ai,
    ASK_INDEX: { query: async () => ({ matches: [{ id: 'hb-50-0', score: 0.67, metadata: P50 }, { id: 'hb-70-0', score: 0.55, metadata: P70 }] }) } } as unknown as Env;
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => { vi.restoreAllMocks(); setLang('en'); });

const ask = (body: unknown, headers: Record<string, string> = {}) => app.request('/api/ask', { method: 'POST',
  headers: { 'Content-Type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) }, env);
const sha = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))]
  .map(b => b.toString(16).padStart(2, '0')).join('');

describe('takeVerdict (shared/ask.ts)', () => {
  it('ASK-001 YES is read and the line removed', () => {
    expect(takeVerdict('VERDICT: YES\nYes, you can [1].')).toEqual({ verdict: 'YES', text: 'Yes, you can [1].' });
  });
  it('ASK-002 NO is read', () => {
    expect(takeVerdict('VERDICT: NO\nNo. Medicine needs Biology [1].')).toEqual({ verdict: 'NO', text: 'No. Medicine needs Biology [1].' });
  });
  it('ASK-003 DEPENDS is read (bold markdown around it too)', () => {
    expect(takeVerdict('**VERDICT: DEPENDS**\nIt depends on your district [2].')).toEqual({ verdict: 'DEPENDS', text: 'It depends on your district [2].' });
  });
  it('ASK-004 NOT_FOUND is read', () => {
    expect(takeVerdict('VERDICT: NOT_FOUND\nI could not find it.').verdict).toBe('NOT_FOUND');
  });
  it('ASK-005 NONE means no chip, but the line is still removed', () => {
    expect(takeVerdict('VERDICT: NONE\nA Z-score is ... [1].')).toEqual({ verdict: null, text: 'A Z-score is ... [1].' });
  });
  it('ASK-006 garbage verdict values give no chip and the text is kept untouched', () => {
    for (const g of ['VERDICT: PROBABLY\nHmm', 'VERDICT: YESSS\nok', 'VERDICT:\nok']) {
      const r = takeVerdict(g);
      expect(r.verdict).toBeNull();
      expect(r.text).toBe(g.trim());
    }
  });
  it('ASK-007 lowercase and odd spacing are accepted', () => {
    expect(takeVerdict('verdict : no\nNo [1].')).toEqual({ verdict: 'NO', text: 'No [1].' });
    expect(takeVerdict('  Verdict:not_found\r\nNothing.')).toEqual({ verdict: 'NOT_FOUND', text: 'Nothing.' });
  });
  it('ASK-008 a missing line, or a verdict that is not on the first line, gives no chip', () => {
    expect(takeVerdict('Yes, you can apply [1].')).toEqual({ verdict: null, text: 'Yes, you can apply [1].' });
    expect(takeVerdict('Hello\nVERDICT: YES').verdict).toBeNull();
    expect(takeVerdict('')).toEqual({ verdict: null, text: '' });
  });
});

describe('usableReply (worker/ask.ts): leaked reasoning is never shown', () => {
  it('ASK-009 rejects "wait, rule 5"', () => {
    expect(usableReply('VERDICT: NO\nNo.\n- But wait, rule 5 says I must reply in English.')).toBe(false);
  });
  it('ASK-010 rejects VERDICT after line 1', () => {
    expect(usableReply('VERDICT: YES\nYes.\n- Actually VERDICT: NO is better.')).toBe(false);
    expect(usableReply('Yes, you can.\nVERDICT: YES')).toBe(false);
  });
  it('ASK-011 rejects "the very first line"', () => {
    expect(usableReply('VERDICT: NONE\nThe very first line must be the verdict, so...')).toBe(false);
  });
  it('ASK-012 rejects "system instruction"', () => {
    expect(usableReply('VERDICT: NONE\nPer the system instruction I should cite sources [1].')).toBe(false);
  });
  it('ASK-013 rejects "my instructions"', () => {
    expect(usableReply('VERDICT: NO\nMy instructions say not to guess.')).toBe(false);
  });
  it('ASK-014 accepts a normal English answer with bullets and citations', () => {
    expect(usableReply('VERDICT: YES\nYes, you meet the rules [1].\n- At least a **C** in Biology [1].\n- Apply by **31 March** [2].')).toBe(true);
  });
  it('ASK-015 accepts Sinhala and Tamil answers', () => {
    expect(usableReply('VERDICT: YES\nඔව්, ඔබට අයදුම් කළ හැකිය [1].\n- ජීව විද්‍යාව සඳහා අවම වශයෙන් C [1].')).toBe(true);
    expect(usableReply('VERDICT: NONE\nவட்டியில்லா மாணவர் கடன் ஒரு அரச திட்டம் [1].\n- விண்ணப்பம் இணையத்தில் [2].')).toBe(true);
  });
  it('ASK-016 known strictness (pinned): a genuine "rule 3" mention is also rejected, a "Section 3" is not', () => {
    expect(usableReply('VERDICT: NONE\nUnder rule 3 of the handbook, you may apply [1].')).toBe(false);
    expect(usableReply('VERDICT: NONE\nUnder Section 3 of the handbook, you may apply [1].')).toBe(true);
  });
});

describe('layoutAnswer (shared/answer.ts)', () => {
  it('ASK-017 a bulleted reply keeps its lead line and strips bullet markers (-, *, •, 1.)', () => {
    const l = layoutAnswer('Yes, you can apply [1].\n- First fact [1].\n* Second fact [2].\n• Third fact [2].\n1. Fourth fact [3].');
    expect(l).toEqual({ lead: 'Yes, you can apply [1].', bullets: ['First fact [1].', 'Second fact [2].', 'Third fact [2].', 'Fourth fact [3].'], rest: [] });
  });
  it('ASK-018 a reply that starts with a bullet has no lead; trailing plain lines go to rest', () => {
    const l = layoutAnswer('- Only bullets [1].\n- Another [2].\nCheck ugc.ac.lk for updates.');
    expect(l.lead).toBe('');
    expect(l.bullets).toEqual(['Only bullets [1].', 'Another [2].']);
    expect(l.rest).toEqual(['Check ugc.ac.lk for updates.']);
  });
  it('ASK-019 a wall of text becomes a lead plus one bullet per sentence, citations staying with their sentence', () => {
    const l = layoutAnswer('You can apply. It needs a C in Biology [1]. The fee is Rs. 500 [2, 3]. Apply online [4].');
    expect(l.lead).toBe('You can apply.');
    expect(l.bullets).toEqual(['It needs a C in Biology [1].', 'The fee is Rs. 500 [2, 3].', 'Apply online [4].']);
  });
  it('ASK-020 two short sentences stay as one lead (no bullets)', () => {
    expect(layoutAnswer('Yes. You can apply [1].')).toEqual({ lead: 'Yes. You can apply [1].', bullets: [], rest: [] });
  });
  it('ASK-021 show-more split: more than 4 bullets are all returned, so the screen folds the rest (SHOW = 4 in Ask.tsx)', () => {
    const l = layoutAnswer(['Lead [1].', ...[1, 2, 3, 4, 5, 6].map(n => `- Fact ${n} [${n}].`)].join('\n'));
    expect(l.bullets).toHaveLength(6);
    expect(l.bullets.slice(0, 4)).toEqual(['Fact 1 [1].', 'Fact 2 [2].', 'Fact 3 [3].', 'Fact 4 [4].']);
    expect(l.bullets.slice(4)).toEqual(['Fact 5 [5].', 'Fact 6 [6].']);
  });
  it('ASK-022 Windows line breaks and blank lines are handled; a CRLF bullet list is still bullets', () => {
    const l = layoutAnswer('Lead line [1].\r\n\r\n- A [1].\r\n- B [2].\r\n');
    expect(l).toEqual({ lead: 'Lead line [1].', bullets: ['A [1].', 'B [2].'], rest: [] });
  });
});

describe('citations and source links', () => {
  const ps: CorpusPassage[] = [{ id: 'hb-50-0', ...P50 }, { id: 'hb-70-0', ...P70 }];
  it('ASK-023 grouped and repeated citations map once each, in order of first use', () => {
    expect(finish('A [2]. B [1, 2]. C [2][1].', ps).citations.map(c => c.n)).toEqual([2, 1]);
  });
  it('ASK-024 [0] and numbers beyond the passages are dropped', () => {
    expect(finish('See [0] and [3] and [1].', ps).citations.map(c => c.n)).toEqual([1]);
  });
  it('ASK-025 a handbook citation points at the official UGC handbook and its page, quote at most 280 chars', () => {
    const long: CorpusPassage = { ...ps[0], text: 'x '.repeat(400) };
    const [c] = finish('A [1].', [long]).citations;
    expect(c).toMatchObject({ source: 'UGC handbook 2025/26', page: 50, url: HANDBOOK_URL, routeId: null });
    expect(c.quote.length).toBeLessThanOrEqual(280);
  });
  it('ASK-026 an unknown route shows "Official source" and a javascript: link is turned into no link', () => {
    const bad: CorpusPassage = { id: 'route-NOPE', kind: 'ROUTE', source: 'notes', page: null, url: 'javascript:alert(1)', text: 'x' };
    expect(finish('A [1].', [bad]).citations[0]).toMatchObject({ source: 'Official source', url: null, routeId: null });
  });
  it('ASK-027 safeUrl: https only (http, javascript:, data:, ftp:, garbage refused); whitespace trimmed', () => {
    expect(safeUrl('  https://www.ugc.ac.lk/a.pdf  ')).toBe('https://www.ugc.ac.lk/a.pdf');
    for (const u of ['http://www.ugc.ac.lk/', 'javascript:alert(1)', 'JAVASCRIPT:alert(1)', 'data:text/html,<b>x</b>', 'ftp://ugc.ac.lk/x', 'not a url', '', undefined])
      expect(safeUrl(u)).toBeNull();
  });
  it('ASK-028 safeUrl does NOT enforce official domains (pinned current behaviour; domain trust comes from the verified route data)', () => {
    expect(safeUrl('https://example.com/x')).toBe('https://example.com/x');
  });
  it('ASK-047 safeUrl never links a host that returned unsafe content, even from an older index entry (23 Oct 2026)', () => {
    expect(BLOCKED_HOSTS.size).toBeGreaterThanOrEqual(4);
    for (const h of BLOCKED_HOSTS) {
      expect(safeUrl(`https://${h}/any/page.pdf`)).toBeNull();
      expect(safeUrl(`https://${h.toUpperCase()}/`)).toBeNull();
      const old: CorpusPassage = { id: 'route-NOPE', kind: 'ROUTE', source: 'notes', page: null, url: `https://${h}/x`, text: 'x' };
      expect(finish('A [1].', [old]).citations[0].url).toBeNull();
    }
  });
  it('ASK-029 provider names in the answer are replaced by Ask NowWhat', () => {
    expect(finish('I am GEMINI, developed by Google. Yes [1].', ps).answer).toBe('I am Ask NowWhat, part of NowWhat. Yes [1].');
  });
});

describe('question validation (POST /api/ask)', () => {
  it('ASK-030 empty and whitespace-only questions are refused', async () => {
    expect((await ask({ question: '' })).status).toBe(400);
    expect((await ask({ question: '   \n\t ' })).status).toBe(400);
    expect((await ask({ question: 'a' })).status).toBe(400);                      // under 2 characters
    expect(endpoints).toHaveLength(0);
  });
  it(`ASK-031 exactly QUESTION_MAX (${QUESTION_MAX}) characters is accepted, one more is refused`, async () => {
    expect((await ask({ question: 'M'.repeat(QUESTION_MAX) })).status).toBe(200);
    const r = await ask({ question: 'M'.repeat(QUESTION_MAX + 1) });
    expect(r.status).toBe(400);
    expect(((await r.json()) as { error: string }).error).toContain(String(QUESTION_MAX));
  });
  it('ASK-032 surrounding spaces are trimmed before the length check', async () => {
    expect((await ask({ question: `   ${'M'.repeat(QUESTION_MAX)}   ` })).status).toBe(200);
  });
  it('ASK-033 a missing, non-string question or a body that is not JSON is refused', async () => {
    expect((await ask({})).status).toBe(400);
    expect((await ask({ question: 42 })).status).toBe(400);
    expect((await ask({ question: ['Medicine?'] })).status).toBe(400);
    expect((await ask('not json{')).status).toBe(400);
    expect(endpoints).toHaveLength(0);
  });
});

// 2026-11-28: Haiku writes every answer (no Gemini). A temporary failure gets one more Haiku try; a real error does not.
describe('Haiku only: one retry on a temporary failure (mocked gateway, no network)', () => {
  it('ASK-034 an unusable first reply is asked again once, and the second reply is used', async () => {
    replies = [[{ text: 'VERDICT: NO\nNo.\n- wait, rule 5 says...' }], [{ text: 'VERDICT: YES\nYes. Medicine needs Biology [1].' }]];
    const b = await (await ask({ question: 'Can I do Medicine?' })).json() as AskResponse;
    expect(endpoints).toEqual(['v1/messages', 'v1/messages']);
    expect([b.verdict, b.answer]).toEqual(['YES', 'Yes. Medicine needs Biology [1].']);
  });
  it('ASK-035 thinking blocks are dropped and the text blocks joined', async () => {
    replies = [[{ text: 'Thinking: the very first line...', thought: true }, { text: 'VERDICT: NONE\nA loan ' }, { text: 'for degrees [1].' }]];
    const b = await (await ask({ question: 'What is the student loan?' })).json() as AskResponse;
    expect(endpoints).toHaveLength(1);
    expect(b.answer).toBe('A loan for degrees [1].');
    expect(b.verdict).toBeNull();
  });
  it('ASK-036 a reply of only thinking counts as empty, and Haiku is asked once more', async () => {
    replies = [[{ text: 'secret reasoning', thought: true }], [{ text: 'VERDICT: NONE\nReal answer [1].' }]];
    const b = await (await ask({ question: 'What is a Z-score?' })).json() as AskResponse;
    expect(endpoints).toHaveLength(2);
    expect(b.answer).toBe('Real answer [1].');
  });
  it('ASK-037 both tries unusable: 503, exactly two calls, and no leaked text', async () => {
    replies = [[{ text: 'VERDICT: NO\nMy instructions say...' }], [{ text: 'VERDICT: NO\nMy instructions say...' }]];
    const r = await ask({ question: 'Can I do Medicine?' });
    expect(r.status).toBe(503);
    expect(await r.text()).not.toMatch(/instructions/i);
    expect(endpoints).toHaveLength(2);
  });
  it('ASK-038 busy (529/5xx) or rate-limited (429) is retried once; a 400/401 (bad request, expired key) is not', async () => {
    replies = [529, [{ text: 'VERDICT: NONE\nOk [1].' }]];
    expect((await ask({ question: 'Medicine?' })).status).toBe(200);
    expect(endpoints).toHaveLength(2);
    endpoints = []; replies = [429, 429];
    expect((await ask({ question: 'Medicine?' })).status).toBe(429);   // "very busy" message
    expect(endpoints).toHaveLength(2);
    for (const code of [400, 401]) {
      endpoints = []; replies = [code];
      expect((await ask({ question: 'Medicine?' })).status).toBe(503);
      expect(endpoints).toHaveLength(1);
    }
  });
  it('ASK-039 the API key goes only in the gateway header, never into the answer', async () => {
    replies = [[{ text: 'VERDICT: NONE\nAnswer [1].' }]];
    const body = await (await ask({ question: 'Medicine?' })).text();
    expect(body).not.toContain('test-key');
  });
});

describe('Claude Haiku 5.5 writes every answer (mocked gateway, no network)', () => {
  type Sent = { provider: string; endpoint: string; headers: Record<string, string>; query: Record<string, unknown> };
  let sent: Sent[];
  let claude: (number | string)[];          // per Claude call: reply text, or an HTTP status
  beforeEach(() => {
    sent = []; claude = [];
    env = { ...env, ANTHROPIC_API_KEY: 'test-anthropic-key' } as Env;
    env.AI.gateway = (() => ({ run: async (req: Sent) => {
      sent.push(req);
      if (req.provider === 'anthropic') {
        const r = claude.shift() ?? 'VERDICT: NONE\nClaude answer [1].';
        if (typeof r === 'number') return new Response('{}', { status: r });
        return Response.json({ content: [{ type: 'text', text: r }] });
      }
      throw new Error(`only Anthropic may be called, not ${req.provider}`);
    } })) as never;
  });
  it('ASK-048 Haiku 5.5 answers through the gateway, with thinking off and no temperature', async () => {
    const b = await (await ask({ question: 'What is the student loan?' })).json() as AskResponse;
    expect(b.answer).toBe('Ask NowWhat answer [1].');                     // "Claude" is never shown to students
    expect(sent.map(s => s.provider)).toEqual(['anthropic']);
    expect(sent[0]).toMatchObject({ endpoint: 'v1/messages', query: { model: CLAUDE_MODEL } });
    expect(sent[0].query).not.toHaveProperty('temperature');
    expect(sent[0].query).toMatchObject({ thinking: { type: 'disabled' } });   // thinking ate all 1024 tokens live (24 Oct)           // Haiku 5.5 rejects temperature (400)
    expect(sent[0].headers['x-api-key']).toBe('test-anthropic-key');
  });
  it('ASK-049 a temporary Haiku error is retried once; two in a row give "busy" (503)', async () => {
    claude = [529];
    expect(((await (await ask({ question: 'Medicine?' })).json()) as AskResponse).answer).toBe('Ask NowWhat answer [1].');
    expect(sent.map(s => s.provider)).toEqual(['anthropic', 'anthropic']);
    sent = []; claude = [529, 500];
    expect((await ask({ question: 'Medicine?' })).status).toBe(503);
    expect(sent).toHaveLength(2);
  });
  it('ASK-050 an expired or wrong key (401) is not retried; without a key Ask is off and calls nothing; no key leaks', async () => {
    claude = [401];
    const r = await ask({ question: 'Medicine?' });
    expect(r.status).toBe(503);
    expect(await r.text()).not.toMatch(/test-anthropic-key/);
    expect(sent).toHaveLength(1);
    sent = []; env = { ...env, ANTHROPIC_API_KEY: undefined } as Env;
    expect((await ask({ question: 'Medicine?' })).status).toBe(503);
    expect(sent).toHaveLength(0);
  });
  it('ASK-052 a malformed verdict line from Haiku ("VERDICT: NON", seen live) is never shown: Haiku is asked again', async () => {
    claude = ['VERDICT: NON'];
    expect(((await (await ask({ question: 'Law degree cost?' })).json()) as AskResponse).answer).toBe('Ask NowWhat answer [1].');
    expect(sent.map(s => s.provider)).toEqual(['anthropic', 'anthropic']);
  });
  it('ASK-053 the question\'s script sets the reply language, even when the app is in English (live: Sinhala got English)', async () => {
    await ask({ question: 'සිංහල බැරිද?', lang: 'en' });
    await ask({ question: 'தமிழில் பதில் சொல்ல முடியுமா?', lang: 'en' });
    await ask({ question: 'Can you speak Sinhala?', lang: 'si' });
    const texts = sent.filter(s => s.provider === 'anthropic' && s.query.system !== SEARCH_QUERY_PROMPT).map(s => (s.query.messages as { content: string }[])[0].content);
    expect(texts.map(x => x.match(/^Reply language: (\w+)$/m)?.[1])).toEqual(['Sinhala', 'Tamil', 'Sinhala']);
    expect(replyLanguage('What is Mahapola?', 'English')).toBe('English');
  });
  it('ASK-054 the rules let the assistant answer questions about itself briefly, without sources', () => {
    expect(SYSTEM).toMatch(/Reply language/);
    expect(SYSTEM).toMatch(/can you speak Sinhala\?/);
    expect(SYSTEM).toMatch(/one or two short sentences/);
  });
  it('ASK-051 finish() hides Claude/Anthropic like Gemini/Google', () => {
    const p = [{ id: 'a', ...P50 }];
    expect(finish('I am Claude, made by Anthropic. Yes [1].', p).answer).toBe('I am Ask NowWhat, part of NowWhat. Yes [1].');
  });
  it('ASK-061 old product names from not-yet-reindexed passages are never shown (rebrand 2026-11-28)', () => {
    const p = [{ id: 'a', ...P50 }];
    expect(finish('Fees were not published on a page FindMyWay could check. ZedPath says check [1].', p).answer)
      .toBe('Fees were not published on a page NowWhat could check. NowWhat says check [1].');
  });
});

describe('daily allowance (test D1)', () => {
  const DEV = '11111111-2222-4333-8444-555555555555';
  it('ASK-040 each question adds one DEVICE row and one IP row, stored only as hashes', async () => {
    await ask({ question: 'Medicine?' }, { 'X-FindMyWay-Device': DEV, 'CF-Connecting-IP': '203.0.113.9' });
    await ask({ question: 'Medicine?' }, { 'X-FindMyWay-Device': DEV, 'CF-Connecting-IP': '203.0.113.9' });
    const rows = raw.prepare('SELECT scope, client, used FROM ask_quota ORDER BY scope').all() as { scope: string; client: string; used: number }[];
    expect(rows.map(r => [r.scope, r.used])).toEqual([['DEVICE', 2], ['IP', 2]]);
    expect(JSON.stringify(rows)).not.toMatch(/203\.0\.113|11111111/);
  });
  it(`ASK-041 a shared network (IP) is refused after ${IP_PER_DAY} questions even from a fresh device`, async () => {
    const day = new Date().toISOString().slice(0, 10);
    raw.prepare('INSERT INTO ask_quota (day, scope, client, used) VALUES (?, ?, ?, ?)')
      .run(day, 'IP', await sha(`test-pepper|${day}|IP|198.51.100.7`), IP_PER_DAY);
    expect((await ask({ question: 'Medicine?' }, { 'X-FindMyWay-Device': DEV, 'CF-Connecting-IP': '198.51.100.7' })).status).toBe(429);
    expect((await ask({ question: 'Medicine?' }, { 'X-FindMyWay-Device': DEV, 'CF-Connecting-IP': '198.51.100.8' })).status).toBe(200);
  });
  it(`ASK-042 a malformed device id falls back to the IP, so it cannot dodge the ${DEVICE_PER_DAY}/day device limit`, async () => {
    const day = new Date().toISOString().slice(0, 10);
    raw.prepare('INSERT INTO ask_quota (day, scope, client, used) VALUES (?, ?, ?, ?)')
      .run(day, 'DEVICE', await sha(`test-pepper|${day}|DEVICE|ip:198.51.100.20`), DEVICE_PER_DAY);
    expect((await ask({ question: 'Medicine?' }, { 'X-FindMyWay-Device': 'not-a-uuid', 'CF-Connecting-IP': '198.51.100.20' })).status).toBe(429);
    expect(endpoints).toHaveLength(0);                                      // refused before any model call
  });
  it('ASK-043 the first question of the day tidies rows older than two days', async () => {
    raw.prepare('INSERT INTO ask_quota (day, scope, client, used) VALUES (?, ?, ?, ?)').run('2000-01-01', 'IP', 'a'.repeat(64), 5);
    await ask({ question: 'Medicine?' }, { 'X-FindMyWay-Device': DEV });
    expect(raw.prepare("SELECT COUNT(*) AS n FROM ask_quota WHERE day = '2000-01-01'").get()).toEqual({ n: 0 });
  });
});

describe('suggested questions (src/ask-suggest.ts), three more profiles', () => {
  const list: ListEntry[] = [
    { uniCode: '001A', group: 'ALL', course: 'Medicine', institution: 'Peradeniya', band: 'LIKELY' },
    { uniCode: '002B', group: 'ALL', course: 'Dental Surgery', institution: 'Peradeniya', band: 'SAFE' }];
  it('ASK-044 international sport, no REACH course: aims at the first list entry; one interest has no "and"', () => {
    setLang('en');
    const s = askSuggestions({ achievements: [{ id: 'x', activity: 'Asian Youth Athletics', kind: 'SPORT', level: 'INTERNATIONAL', place: 'THIRD', year: 2025 }], interests: ['Biology'] }, list);
    expect(s).toHaveLength(5);
    expect(s[1]).toBe('I came 3rd at international level in the Asian Youth Athletics in 2025. Can that help me get into Medicine at Peradeniya?');
    expect(s[2]).toBe('I love biology. Which degrees fit me best with my results?');
  });
  it('ASK-045 the best achievement wins (level, then place, then year); three interests read "a, b and c"', () => {
    setLang('en');
    const s = askSuggestions({ achievements: [
      { id: '1', activity: 'School Quiz', kind: 'COMPETITION', level: 'SCHOOL', place: 'FIRST', year: 2025 },
      { id: '2', activity: 'Provincial Debate', kind: 'OTHER', level: 'PROVINCIAL', place: 'SECOND', year: 2023 },
      { id: '3', activity: 'Provincial Chess', kind: 'OTHER', level: 'PROVINCIAL', place: 'FIRST', year: 2022 }], interests: ['Art', 'Music', 'Drama'] }, []);
    expect(s[1]).toBe('I came 1st at provincial level in the Provincial Chess in 2022. Can that help me get into university?');
    expect(s[2]).toBe('I love art, music and drama. Which degrees fit me best with my results?');
  });
  it('ASK-046 Tamil profile with interests only: five questions in Tamil, every placeholder filled, never more than 5', () => {
    setLang('ta');
    const s = askSuggestions({ achievements: [], interests: ['Maths', 'Physics'] }, list);
    expect(s).toHaveLength(5);
    expect(s.join(' ')).not.toMatch(/\{\w+\}/);
    expect(s.join(' ')).toMatch(/[஀-௿]/);
  });
});

// 2026-11-28: the live bot hung with no reply. Every outside call now has a time limit (worker/ask.ts STEP_MS), and the
// phone stops waiting after ASK_WAIT_MS. Fake timers: a stuck service is a promise that never settles.
describe('time limits: a stuck service never freezes Ask (mocked, no network)', () => {
  const never = () => new Promise<never>(() => {});
  type Sent = { provider: string; endpoint: string };
  let sent: Sent[];
  beforeEach(() => { sent = []; vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] }); });
  afterEach(() => { vi.useRealTimers(); });
  const gateway = (hang: (r: Sent) => boolean) => (() => ({ run: async (req: Sent) => {
    sent.push(req);
    if (hang(req)) return never();
    return Response.json({ content: [{ type: 'text', text: 'VERDICT: NONE\nClaude answer [1].' }] });
  } })) as never;
  // Moves the fake clock in small steps, letting real async work (D1, hashing) run between them, until the request settles.
  const settle = async <T>(p: Promise<T>, _ms: number) => {
    let done = false; p.then(() => { done = true; }, () => { done = true; });
    for (let i = 0; i < 4000 && !done; i++) { await new Promise(r => setImmediate(r)); await vi.advanceTimersByTimeAsync(100); }
    return p;
  };

  it('ASK-056 pinned limits: the server worst case (59 s) stays under the time the phone waits', () => {
    expect(STEP_MS).toEqual({ translate: 6000, embed: 8000, search: 5000, claude: 20000, write: 40000 });
    expect(STEP_MS.translate + STEP_MS.embed + STEP_MS.search + STEP_MS.write).toBeLessThan(ASK_WAIT_MS);
    expect(ASK_WAIT_MS).toBe(65000);
  });
  it('ASK-057 withTimeout passes a quick result through, and names the step when it runs out', async () => {
    expect(await withTimeout(Promise.resolve(7), 1000, 'x')).toBe(7);
    const slow = withTimeout(never(), 1000, 'embedding').catch(e => e);
    const e = await settle(slow, 1001);
    expect(e).toBeInstanceOf(StepTimeout);
    expect(String(e)).toContain('embedding timed out after 1000 ms');
  });
  it('ASK-058 a stuck first Haiku call is dropped after its limit and asked once more; the student still gets an answer', async () => {
    env.AI.gateway = gateway(() => sent.length === 1);
    const r = await settle(ask({ question: 'Medicine?' }), STEP_MS.claude + 1);
    expect(r.status).toBe(200);
    expect(((await r.json()) as AskResponse).answer).toBe('Ask NowWhat answer [1].');
    expect(sent.map(s => s.provider)).toEqual(['anthropic', 'anthropic']);
  });
  it('ASK-059 a stuck embedding or search answers "busy" (503) instead of hanging', async () => {
    env.AI.run = never as never;
    const r1 = await settle(ask({ question: 'Medicine?' }), STEP_MS.embed + 1);
    expect(r1.status).toBe(503);
    expect(((await r1.json()) as { error: string }).error).toMatch(/busy/);
    env.AI.run = (async () => ({ data: [new Array(1024).fill(0.01)] })) as never;
    env.ASK_INDEX = { query: never } as never;
    expect((await settle(ask({ question: 'Medicine?' }), STEP_MS.search + 1)).status).toBe(503);
  });
  it('ASK-060 when Haiku stays stuck, Ask gives up inside the write budget after two tries (20 s + 20 s)', async () => {
    env.AI.gateway = gateway(() => true);
    const r = await settle(ask({ question: 'Medicine?' }), STEP_MS.write + 1);
    expect(r.status).toBe(503);
    expect(sent.map(s => s.provider)).toEqual(['anthropic', 'anthropic']);
  });
});

// 2026-11-28: Ask stops at $3 of Haiku a day (UTC), counted from Anthropic's token usage in ask_quota scope SPEND
// (migration 0014); the owner is told once at $2 and once at $3.
describe('daily spend cap and owner alerts (mocked, no network)', () => {
  const day = () => new Date().toISOString().slice(0, 10);
  const spend = () => (raw.prepare(`SELECT used FROM ask_quota WHERE scope = 'SPEND'`).get() as { used: number } | undefined)?.used ?? 0;
  const setSpend = (micro: number) => raw.prepare(`INSERT OR REPLACE INTO ask_quota (day, scope, client, used) VALUES (?, 'SPEND', ?, ?)`).run(day(), SPEND_CLIENT, micro);
  let calls: number, mails: { subject: string; to: unknown; from: unknown }[];
  beforeEach(() => {
    calls = 0; mails = [];
    env.AI.gateway = (() => ({ run: async () => { calls++;
      return Response.json({ content: [{ type: 'text', text: 'VERDICT: NONE\nAnswer [1].' }], usage: { input_tokens: 3000, output_tokens: 300 } }); } })) as never;
    env = { ...env, ALERT_TO: 'owner@example.com', ALERT_EMAIL: { send: async (m: { subject: string; to: unknown; from: unknown }) => { mails.push(m); return { messageId: 'x' }; } } } as unknown as Env;
  });

  it('ASK-062 pinned: $3 cap, $2 warning, Haiku price, and the question backstop raised to 10,000', () => {
    expect([SPEND_CAP_MICRO, SPEND_WARN_MICRO, ALL_PER_DAY]).toEqual([3_000_000, 2_000_000, 10_000]);
    expect(costMicro(3000, 300)).toBe(450);                       // 3000 x $0.10/M + 300 x $0.50/M = $0.00045
    expect(costMicro(1, 0)).toBe(1);                              // rounded up, never down
    expect(crossedLines(1_999_999, 2_000_000)).toEqual(['WARN']);
    expect(crossedLines(1_000_000, 3_500_000)).toEqual(['WARN', 'CAP']);
    expect(crossedLines(2_000_000, 2_500_000)).toEqual([]);
  });
  it('ASK-063 every answer adds its real cost to one SPEND row for today, retries included', async () => {
    await ask({ question: 'Medicine?' });
    expect(spend()).toBe(450);
    let n = 0;
    env.AI.gateway = (() => ({ run: async () => { n++;                // first reply unusable but billed, second used
      return Response.json({ content: [{ type: 'text', text: n === 1 ? 'VERDICT: NON' : 'VERDICT: NONE\nOk [1].' }], usage: { input_tokens: 3000, output_tokens: 300 } }); } })) as never;
    expect((await ask({ question: 'Medicine?' })).status).toBe(200);
    expect(spend()).toBe(450 * 3);
    expect(raw.prepare(`SELECT count(*) AS n FROM ask_quota WHERE scope = 'SPEND'`).get()).toEqual({ n: 1 });
  });
  it('ASK-064 at the cap Ask says "back tomorrow" (429), calls no model and does not count the question', async () => {
    setSpend(SPEND_CAP_MICRO);
    const r = await ask({ question: 'Medicine?' });
    expect(r.status).toBe(429);
    expect(((await r.json()) as { error: string }).error).toBe(SPEND_LIMIT_MESSAGE);
    expect(calls).toBe(0);
    expect(raw.prepare(`SELECT count(*) AS n FROM ask_quota WHERE scope = 'DEVICE'`).get()).toEqual({ n: 0 });
  });
  it('ASK-065 the owner is emailed exactly once at $2 and once at $3, then Ask stops', async () => {
    setSpend(SPEND_WARN_MICRO - 100);
    await ask({ question: 'Medicine?' });                          // crosses $2
    await ask({ question: 'Medicine?' });                          // still between: no mail
    expect(mails.map(m => m.subject)).toEqual(['NowWhat: Ask passed $2.00 today']);
    expect(mails[0]).toMatchObject({ to: 'owner@example.com', from: { email: 'alerts@nowwhat.lk' } });
    setSpend(SPEND_CAP_MICRO - 100);
    expect((await ask({ question: 'Medicine?' })).status).toBe(200);   // this answer crosses $3 and is still shown
    expect(mails.map(m => m.subject)).toEqual(['NowWhat: Ask passed $2.00 today', 'NowWhat: Ask reached the $3.00 daily limit']);
    expect((await ask({ question: 'Medicine?' })).status).toBe(429);
    expect(mails).toHaveLength(2);
  });
  it('ASK-066 without the email binding the alert is logged; a failing email never fails the answer', async () => {
    const logged = () => (console.error as unknown as { mock: { calls: unknown[][] } }).mock.calls.map(c => String(c[0])).filter(s => s.startsWith('ALERT'));
    env = { ...env, ALERT_EMAIL: undefined } as Env;
    setSpend(SPEND_WARN_MICRO - 100);
    expect((await ask({ question: 'Medicine?' })).status).toBe(200);
    expect(logged()).toEqual([expect.stringMatching(/^ALERT ask spend WARN: \$2\.00 on \d{4}-\d{2}-\d{2}$/)]);
    env = { ...env, ALERT_EMAIL: { send: async () => { throw Object.assign(new Error('x'), { code: 'E_SENDER_DOMAIN_NOT_AVAILABLE' }); } } } as unknown as Env;
    setSpend(SPEND_CAP_MICRO - 100);
    expect((await ask({ question: 'Medicine?' })).status).toBe(200);
    expect(logged().at(-1)).toBe('ALERT email failed: E_SENDER_DOMAIN_NOT_AVAILABLE');
  });
  it('MIG-031 migration 0014: SPEND rows only for the whole service (64 zeros); unknown scopes still refused', () => {
    expect(() => raw.prepare(`INSERT INTO ask_quota VALUES (?, 'SPEND', ?, 1)`).run(day(), 'a'.repeat(64))).toThrow();
    expect(() => raw.prepare(`INSERT INTO ask_quota VALUES (?, 'OTHER', ?, 1)`).run(day(), SPEND_CLIENT)).toThrow();
    expect(() => raw.prepare(`INSERT INTO ask_quota VALUES (?, 'SPEND', ?, -1)`).run(day(), SPEND_CLIENT)).toThrow();
  });
});

// 2026-11-30: Sinhala and Tamil questions also search the English handbook with an English rewrite from Haiku
// (live 28 Nov: Mahapola found in English, "not found" in Sinhala and Tamil).
describe('Sinhala / Tamil questions search with an English rewrite (mocked, no network)', () => {
  type Sent = { provider: string; query: { system?: string; messages?: { content: string }[] } };
  let sent: Sent[], embedded: string[][], searched: number;
  const setup = (rewrite: string | number) => {
    sent = []; embedded = []; searched = 0;
    env = { ...env, ANTHROPIC_API_KEY: 'k' } as Env;
    env.AI.run = (async (_m: string, input: { text: string[] }) => { embedded.push(input.text); return { data: input.text.map(() => new Array(1024).fill(0.01)) }; }) as never;
    env.ASK_INDEX = { query: async () => { searched++;
      // the first vector (the Sinhala question) scores under MIN_SCORE; the English rewrite finds the page
      return { matches: searched === 1 ? [{ id: 'hb-50-0', score: 0.42, metadata: P50 }] : [{ id: 'hb-50-0', score: 0.71, metadata: P50 }] }; } } as never;
    env.AI.gateway = (() => ({ run: async (req: Sent) => { sent.push(req);
      if (req.query.system === SEARCH_QUERY_PROMPT) {
        if (typeof rewrite === 'number') return new Response('{}', { status: rewrite });
        return Response.json({ content: [{ type: 'text', text: rewrite }], usage: { input_tokens: 60, output_tokens: 10 } });
      }
      return Response.json({ content: [{ type: 'text', text: 'VERDICT: NONE\nමහපොළ ශිෂ්‍යත්වය [1].' }], usage: { input_tokens: 3000, output_tokens: 300 } }); } })) as never;
  };

  it('ASK-067 a Sinhala question is also searched in English; the better match is used and cited', async () => {
    setup('Mahapola scholarship amount and eligibility');
    const b = await (await ask({ question: 'මහපොළ ශිෂ්‍යත්වය කුමක්ද?' })).json() as AskResponse;
    expect(embedded).toEqual([['මහපොළ ශිෂ්‍යත්වය කුමක්ද?', 'Mahapola scholarship amount and eligibility']]);
    expect(searched).toBe(2);
    expect(b.verdict).not.toBe('NOT_FOUND');
    expect(b.citations.map(c => c.page)).toEqual([50]);                      // found only through the English rewrite (0.71)
    expect(sent.map(s => s.query.system === SEARCH_QUERY_PROMPT ? 'rewrite' : 'answer')).toEqual(['rewrite', 'answer']);
  });
  it('ASK-068 English questions are not rewritten (no extra call); a failed rewrite falls back to the question alone', async () => {
    setup('unused');
    await ask({ question: 'What is the Mahapola scholarship?' });
    expect(embedded).toEqual([['What is the Mahapola scholarship?']]);
    expect(sent.filter(s => s.query.system === SEARCH_QUERY_PROMPT)).toHaveLength(0);   // no rewrite call for English
    setup(529);
    const r = await ask({ question: 'மஹாபொல புலமைப்பரிசில் என்ன?' });
    expect(r.status).toBe(200);                                               // still answered, from the original search
    expect(embedded).toEqual([['மஹாபொல புலமைப்பரிசில் என்ன?']]);
  });
  it('ASK-069 the rewrite counts toward the daily spend cap', async () => {
    setup('Mahapola scholarship');
    await ask({ question: 'මහපොළ ශිෂ්‍යත්වය කුමක්ද?' });
    const used = (raw.prepare(`SELECT used FROM ask_quota WHERE scope = 'SPEND'`).get() as { used: number }).used;
    expect(used).toBe(costMicro(60, 10) + costMicro(3000, 300));
  });
  it('ASK-070 mergeMatches keeps each page once with its best score, best first', () => {
    const m = (id: string, score: number) => ({ id, score } as VectorizeMatch);
    expect(mergeMatches([[m('a', 0.4), m('b', 0.6)], [m('a', 0.7), m('c', 0.5)]], 2)).toEqual([m('a', 0.7), m('b', 0.6)]);
    expect(englishSearchQuery).toBeTypeOf('function');
  });
});
