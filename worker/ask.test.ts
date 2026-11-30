// Ask NowWhat (POST /api/ask) with stand-ins for Workers AI, Vectorize and the language model (no network).
// Covers: safe default, validation, citations, the "not found" path, engine facts from the real rule engine,
// what the model is sent, the assistant's name, the daily allowance, upstream errors and privacy of the quota table.
import { beforeEach, describe, expect, it } from 'vitest';
import app from './index.ts';
import { createTestD1 } from './testing/d1-sqlite.ts';
import { DEVICE_PER_DAY, MIN_SCORE, SEARCH_QUERY_PROMPT, usableReply, askActions, coursesFor, engineFacts, extrasFacts, finish, safeUrl, tidyName } from './ask.ts';
import { HANDBOOK_URL, takeVerdict } from '../shared/ask.ts';
import type { AskResponse, CorpusPassage } from '../shared/ask.ts';

const P50: Omit<CorpusPassage, 'id'> = { kind: 'HANDBOOK', source: 'UGC handbook 2025/26', page: 50, url: null,
  text: '2.2.3.1 Medicine (Course Code : 001) Minimum eligibility requirements: at least C grades in two of Biology, Chemistry and Physics and S in the third.' };
const P70: Omit<CorpusPassage, 'id'> = { kind: 'HANDBOOK', source: 'UGC handbook 2025/26', page: 70, url: null,
  text: '2.2.4.5 Physical Science (Course Code - 013) Minimum eligibility requirements: at least S grades in three subjects incl. Combined Mathematics.' };
const STUDENT = { stream: 'PHYS', district: 'KUR', zE4: 14821, al: { CMATH: 'B', PHY: 'C', ICT: 'A' } };

let env: Env, raw: ReturnType<typeof createTestD1>['raw'];
let matches: { id: string; score: number; metadata: Record<string, unknown> }[];
let modelReply: { status: number; text?: string };
let sentToModel: { endpoint: string; body: { system: string; messages: { role: string; content: string }[] } }[];

beforeEach(() => {
  const t = createTestD1(); raw = t.raw;
  matches = [{ id: 'hb-50-0', score: 0.67, metadata: P50 }, { id: 'hb-70-0', score: 0.55, metadata: P70 }];
  modelReply = { status: 200, text: 'Medicine needs Biology, Chemistry and Physics [1].' };
  sentToModel = [];
  const ai = {
    run: async () => ({ data: [new Array(1024).fill(0.01)] }),
    gateway: () => ({ run: async (req: { endpoint: string; query: never }) => {
      sentToModel.push({ endpoint: req.endpoint, body: req.query });
      if (modelReply.status !== 200) return new Response('{}', { status: modelReply.status });
      return Response.json({ content: [{ type: 'text', text: modelReply.text }] });
    } }),
  };
  env = { DB: t.d1, PEPPER: 'test-pepper', ANTHROPIC_API_KEY: 'test-key', AI: ai,
    ASK_INDEX: { query: async () => ({ matches }) } } as unknown as Env;
});

const ask = (body: unknown, headers: Record<string, string> = {}) => app.request('/api/ask', { method: 'POST',
  headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) }, env);

describe('Ask NowWhat', () => {
  it('is switched off (503) until every piece exists, and nothing else breaks', async () => {
    env = { ...env, ANTHROPIC_API_KEY: undefined } as Env;
    expect((await ask({ question: 'What is needed for Medicine?' })).status).toBe(503);
  });

  it('validates the question and the profile on the server', async () => {
    expect((await ask({ question: ' ' })).status).toBe(400);
    expect((await ask({ question: 'x'.repeat(501) })).status).toBe(400);
    expect((await ask({ question: 'Medicine?', profile: { stream: 'MAGIC' } })).status).toBe(400);
    expect((await ask({ question: 'Medicine?' }, { Origin: 'https://evil.example' })).status).toBe(403);
  });

  it('answers with citations that point at the exact passages used', async () => {
    const r = await ask({ question: 'What are the entry requirements for Medicine?' });
    expect(r.status).toBe(200);
    const b = await r.json() as AskResponse;
    expect(b.answer).toContain('[1]');
    expect(b.citations).toEqual([{ n: 1, source: 'UGC handbook 2025/26', page: 50, url: HANDBOOK_URL, routeId: null, quote: expect.stringContaining('Medicine') }]);
  });

  it('sends the model only the relevant passages, the rules, and never the provider name to the student', async () => {
    matches.push({ id: 'hb-9-0', score: MIN_SCORE - 0.01, metadata: { ...P50, page: 9, text: 'Unrelated page about fees.' } });
    modelReply.text = 'I am Gemini, trained by Google. Medicine needs three science subjects [1][2].';
    const b = await (await ask({ question: 'Medicine requirements?' })).json() as AskResponse;
    const sent = sentToModel[0];
    expect(sent.endpoint).toBe('v1/messages');
    expect(sent.body.system).toContain('Use ONLY the numbered sources');
    expect(sent.body.messages[0].content).toContain('page 50');
    expect(sent.body.messages[0].content).not.toContain('Unrelated page about fees');   // below the threshold
    expect(b.answer).not.toMatch(/gemini|google/i);
    expect(b.citations.map(c => c.page)).toEqual([50, 70]);
  });

  it('says "not found" for off-topic English questions without spending a model call', async () => {
    matches = [{ id: 'hb-1-0', score: 0.43, metadata: P50 }];
    const b = await (await ask({ question: 'What is the best cricket bat to buy?' })).json() as AskResponse;
    expect(b.answer).toMatch(/could not find/i);
    expect(sentToModel).toHaveLength(0);
  });

  it('ASK-055 greetings and questions about the assistant still reach the model (live 24 Oct: replies felt robotic)', async () => {
    matches = [];
    for (const q of ['Can you speak Sinhala?', 'hi', 'Thank you!', 'Who are you?', 'What can you do?', 'Can you answer in Tamil?']) {
      sentToModel = [];
      await ask({ question: q });
      expect(sentToModel, q).toHaveLength(1);
    }
    sentToModel = [];
    await ask({ question: 'What is the best cricket bat to buy?' });
    expect(sentToModel).toHaveLength(0);                                   // off-topic still costs nothing
  });

  it('still asks the model for Sinhala or Tamil questions, so the reply is in that language (plus one English search rewrite)', async () => {
    matches = [];
    await ask({ question: 'වෛද්‍ය විද්‍යාව ගැන කියන්න' });
    expect(sentToModel).toHaveLength(2);                                     // the search rewrite (28 Nov), then the answer
    expect(sentToModel[0].body.system).toBe(SEARCH_QUERY_PROMPT);
    expect(sentToModel[1].body.system).toContain('Use ONLY the numbered sources');
  });

  it('adds facts from NowWhat\'s own rule engine for the student\'s results', async () => {
    // Same verdicts as the results screen for this student: Computer Science (012) eligible; Physical Science (013)
    // not, because ICT is not an allowed third subject for 013 (handbook p.70); Medicine (001) not.
    const b = await (await ask({ question: 'Can I do Computer Science?', profile: STUDENT })).json() as AskResponse;
    const cs = b.engineFacts.find(f => f.includes('course 012'))!;
    expect(cs).toMatch(/Computer science \(course 012\): the student's subjects meet the A\/L entry rules/);
    expect(cs).toMatch(/(Safe|Likely|Reach)/);
    expect(b.engineFacts.find(f => f.includes('course 013'))).toMatch(/do NOT meet the entry rules \(UGC handbook p\.70\)/);
    expect(sentToModel[0].body.messages[0].content).toContain('NowWhat engine facts');
    const med = await (await ask({ question: 'Can I do Medicine?', profile: STUDENT })).json() as AskResponse;
    expect(med.engineFacts.find(f => f.includes('course 001'))).toMatch(/do NOT meet the entry rules/);
  });

  it('finds courses by name in the question and by course code in the passages', () => {
    expect(coursesFor('Can I do computer science?', [])).toContain('012');
    expect(coursesFor('what about this?', [{ id: 'x', ...P50 }])).toEqual(['001']);
    expect(engineFacts(['001'], null)).toEqual([]);                       // no results entered: no personal facts
  });

  it('turns the source tables\' capitals into readable names in engine facts', () => {
    expect(tidyName('UNIVERSITY OF SRI JAYEWARDENEPURA')).toBe('University of Sri Jayewardenepura');
    expect(tidyName('UNIVERSITY OF COLOMBO SCHOOL OF COMPUTING (UCSC)')).toBe('University of Colombo School of Computing (UCSC)');
    expect(engineFacts(['012'], STUDENT as never)[0]).not.toMatch(/UNIVERSITY|KURUNEGALA/);
  });

  it('shows a route by its name and official document, never the research notes (video 2)', () => {
    const route: CorpusPassage = { id: 'route-R001', kind: 'ROUTE', source: 'Student Handbook IFSLS, Section 1.2 (p.5); timing from sources/ifsl_faq.html', page: null,
      url: 'https://example.invalid/x', text: 'Interest Free Student Loan Scheme ...' };
    const [c] = finish('It is a loan [1].', [route]).citations;
    expect(c.source).toMatch(/^Interest Free Student Loan Scheme/);
    expect(c.source).not.toContain('sources/');
    expect(c.routeId).toBe('R001');
    expect(c.url).toMatch(/^https:\/\/studentloans\.mohe\.gov\.lk\//);
  });

  it('escapes spaces in official links and refuses anything but https', () => {
    expect(safeUrl('https://documents.gov.lk/api/x?file=/a b (1).pdf')).toBe('https://documents.gov.lk/api/x?file=/a%20b%20(1).pdf');
    expect(safeUrl('https://documents.gov.lk/a%20b.pdf')).toBe('https://documents.gov.lk/a%20b.pdf');   // not escaped twice
    expect(safeUrl('javascript:alert(1)')).toBeNull();
    expect(safeUrl('http://example.com')).toBeNull();
    expect(safeUrl(null)).toBeNull();
  });

  it('turns achievements into facts, with NowWhat (not the model) deciding the special intake', () => {
    const national = { achievements: [{ id: '', activity: 'Cricket', kind: 'SPORT' as const, level: 'NATIONAL' as const, place: 'FIRST' as const, year: 2024 }], interests: [] };
    expect(extrasFacts(national).join(' ')).toMatch(/MAY qualify for the special intake .*p\.166-167.*Sports Science/);
    const school = { achievements: [{ ...national.achievements[0], level: 'SCHOOL' as const }], interests: ['Maths'] };
    expect(extrasFacts(school).join(' ')).toMatch(/none of these achievements/);
    expect(extrasFacts(null)).toEqual([]);
    expect(extrasFacts({ achievements: [], interests: [] })).toEqual([]);   // safe default: nothing added
  });

  it('sends the achievements to the model only for that answer, and validates them', async () => {
    const extras = { achievements: [{ activity: 'Chess', kind: 'OTHER', level: 'INTERNATIONAL', place: 'SECOND', year: 2025 }], interests: [] };
    expect((await ask({ question: 'Does chess help me?', extras })).status).toBe(200);
    expect(sentToModel.at(-1)!.body.messages[0].content).toContain('Chess (other, international level, 2nd place, 2025)');
    expect((await ask({ question: 'Does chess help me?', extras: { achievements: [{ activity: '', kind: 'X' }] } })).status).toBe(400);
  });

  it('keeps only citations that exist', () => {
    const { citations } = finish('See [1], [3] and [9].', [{ id: 'a', ...P50 }, { id: 'b', ...P70 }, { id: 'c', ...P70 }]);
    expect(citations.map(c => c.n)).toEqual([1, 3]);
  });

  it('allows 30 questions a day per device, while other devices on the same network carry on', async () => {
    const dev = (n: number) => ({ 'X-FindMyWay-Device': `00000000-0000-4000-8000-${String(n).padStart(12, '0')}` });
    for (let i = 0; i < DEVICE_PER_DAY; i++) expect((await ask({ question: 'Medicine?' }, dev(1))).status).toBe(200);
    expect((await ask({ question: 'Medicine?' }, dev(1))).status).toBe(429);
    expect((await ask({ question: 'Medicine?' }, dev(2))).status).toBe(200);
    const rows = raw.prepare('SELECT client FROM ask_quota').all() as { client: string }[];
    expect(rows.every(r => /^[0-9a-f]{64}$/.test(r.client))).toBe(true);           // only hashes, no device ids
    expect(JSON.stringify(rows)).not.toContain('00000000-0000-4000');
  });

  it('tries Haiku once more when it is busy, and says so kindly only if it stays busy', async () => {
    let calls = 0;
    env.AI.gateway = (() => ({ run: async (req: { endpoint: string }) => {
      calls++;
      sentToModel.push({ endpoint: req.endpoint, body: {} as never });
      if (calls === 1) return new Response('{"error":{"type":"overloaded_error"}}', { status: 529 });   // "overloaded"
      return Response.json({ content: [{ type: 'text', text: 'Answer [1].' }] });
    } })) as never;
    const ok = await ask({ question: 'Medicine?' });
    expect(ok.status).toBe(200);
    expect(sentToModel.map(s => s.endpoint)).toEqual(['v1/messages', 'v1/messages']);
    env.AI.gateway = (() => ({ run: async () => new Response('{}', { status: 529 }) })) as never;
    expect((await ask({ question: 'Medicine?' })).status).toBe(503);
    env.AI.gateway = (() => ({ run: async () => new Response('{}', { status: 429 }) })) as never;
    expect((await ask({ question: 'Medicine?' })).status).toBe(429);
  });

  it('keeps the developer tools off unless DEV_TOOLS=1 and the request is to localhost', async () => {
    const r = await app.request('https://zedpath.example/api/dev/embed', { method: 'POST', body: '{"texts":["x"]}' }, { ...env, DEV_TOOLS: '1' } as Env);
    expect(r.status).toBe(404);
    expect((await app.request('/api/dev/search', { method: 'POST', body: '{"q":"x"}' }, env)).status).toBe(404);
  });
});

describe('answer layout, actions and feedback (CR-004)', () => {
  it('reads the verdict line and removes it from the text; no line means no verdict', () => {
    expect(takeVerdict('VERDICT: YES\nYes. It needs a C [1].')).toEqual({ verdict: 'YES', text: 'Yes. It needs a C [1].' });
    expect(takeVerdict('**VERDICT: depends**\n- In Colombo... [2]')).toEqual({ verdict: 'DEPENDS', text: '- In Colombo... [2]' });
    expect(takeVerdict('VERDICT: NONE\nIt is a government loan [1].')).toEqual({ verdict: null, text: 'It is a government loan [1].' });   // "what is": no chip
    expect(takeVerdict('Yes, you can [1].')).toEqual({ verdict: null, text: 'Yes, you can [1].' });
    expect(takeVerdict('VERDICT: MAYBE\nHmm').verdict).toBeNull();
  });
  it('returns the verdict and never shows the verdict line', async () => {
    modelReply = { status: 200, text: 'VERDICT: YES\nYes. Medicine needs Biology, Chemistry and Physics [1].' };
    const b = await (await ask({ question: 'Can I do Medicine?' })).json() as AskResponse;
    expect(b.verdict).toBe('YES');
    expect(b.answer.startsWith('Yes.')).toBe(true);
    expect(b.answer).not.toContain('VERDICT');
  });
  it('marks the off-topic "not found" reply as NOT_FOUND', async () => {
    matches = [];
    const b = await (await ask({ question: 'Who won the cricket match yesterday?' })).json() as AskResponse;
    expect([b.verdict, b.actions]).toEqual(['NOT_FOUND', []]);
  });
  it('builds actions from its own matches: best chance first, at most 3 places, and named Gazette notices', () => {
    const a = askActions('Can I do Physical Science?', ['013'], STUDENT as never);
    expect(a.length).toBeGreaterThan(0);
    expect(a.length).toBeLessThanOrEqual(3);
    const order = ['SAFE', 'LIKELY', 'REACH', 'NOT_ENOUGH_DATA', 'OUT_OF_RANGE'];
    const ranks = a.map(x => x.kind === 'COURSE' && x.band ? order.indexOf(x.band) : 9);
    expect(ranks).toEqual([...ranks].sort((x, y) => x - y));
    expect(askActions('How do I apply for the Customs inspector exam?', [], null)).toEqual([expect.objectContaining({ kind: 'NOTICE', routeId: 'R043' })]);
    expect(askActions('What is a Z-score?', [], null)).toEqual([]);
  });
  it('stores feedback without anything that identifies the student, and validates it', async () => {
    const fb = (body: unknown, headers: Record<string, string> = {}) => app.request('/api/ask/feedback', { method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) }, env);
    const ok = { question: 'Can I do Medicine?', answer: 'Yes. It needs a C [1].', pages: [50], rating: 'WRONG', note: 'Wrong page', lang: 'si' };
    expect((await fb(ok)).status).toBe(204);
    expect((await fb({ ...ok, rating: 'MEH' })).status).toBe(400);
    expect((await fb({ ...ok, question: '' })).status).toBe(400);
    expect((await fb(ok, { Origin: 'https://evil.example' })).status).toBe(403);
    const rows = raw.prepare('SELECT * FROM answer_feedback').all() as Record<string, unknown>[];
    expect(rows).toHaveLength(1);
    expect(Object.keys(rows[0]).sort()).toEqual(['answer', 'created_at', 'feedback_id', 'lang', 'note', 'pages', 'question', 'rating', 'state']);
    expect(rows[0]).toMatchObject({ rating: 'WRONG', pages: '[50]', lang: 'si', state: 'OPEN' });
  });
});

describe('a model thinking aloud is never shown (2026-10-11)', () => {
  it('rejects replies that talk about their own instructions, accepts normal answers', () => {
    expect(usableReply('VERDICT: NO\nNo, you cannot get in.\n- But wait, rule 5: "the very first line is exactly VERDICT: YES"')).toBe(false);
    expect(usableReply('No, you cannot...\n- However, the question did not ask. Wait, VERDICT: NO')).toBe(false);
    expect(usableReply('VERDICT: YES\nYes. Medicine needs Biology, Chemistry and Physics [1].\n- At least a C in two of them [1].')).toBe(true);
    expect(usableReply('VERDICT: NONE\nIt is a government loan for approved private degrees [1].')).toBe(true);
  });
  it('drops thinking blocks and asks Haiku once more when a reply is unusable', async () => {
    let calls = 0;
    const ai = {
      run: async () => ({ data: [new Array(1024).fill(0.01)] }),
      gateway: () => ({ run: async () => { calls++;
        const content = calls === 1 ? [{ type: 'text', text: 'VERDICT: NO\nNo.\n- wait, rule 5 says...' }]
          : [{ type: 'thinking', thinking: 'Let me think about the rules...' }, { type: 'text', text: 'VERDICT: YES\nYes. Medicine needs Biology [1].' }];
        return Response.json({ content }); } }),
    };
    env = { ...env, AI: ai } as unknown as Env;
    const b = await (await ask({ question: 'What do I need for Medicine?' })).json() as AskResponse;
    expect(calls).toBe(2);
    expect(b.answer).toBe('Yes. Medicine needs Biology [1].');
    expect(b.answer).not.toMatch(/think|rule 5/i);
  });
});
