// Search pages (programmatic SEO, 30 Nov 2026), built from the same bundled rulebook the app answers from
// (worker/generated/rulebook-*.json). Nothing here is new data: every number and rule is the official source's own,
// shown with that source. Plain HTML + inline CSS, no JavaScript: fast on a low-end phone, readable by every search engine.
// The app itself stays at "/" (hash routes), so these real paths never collide with it.
//   /courses/                 index: districts + every course       /courses/<course-university-unicode>/   one offering
//   /cutoffs/<district>/      every course's cut-off in one district
//   /paths/                   index of other paths by group          /paths/<name-id>/                       one path
// Each page exists in English (no prefix), Sinhala (/si) and Tamil (/ta), linked with hreflang. Interface text is
// translated (tools/seo/strings.ts, src/i18n); official names and wording stay in English as published.
// Trust rules: past minimums only, never "you will get in"; independent, not affiliated with the UGC.
import type { Rulebook } from '../../shared/rulebook.ts';
import { describe } from '../../shared/describe.ts';
import { titleCase, shortInstitution, shortDuration } from '../../shared/names.ts';
import { ROUTE_GROUP_CODES } from '../../shared/route-groups.ts';
import { en as appEn, type Key } from '../../src/i18n/en.ts';
import { si as appSi } from '../../src/i18n/si.ts';
import { ta as appTa } from '../../src/i18n/ta.ts';
import { S, LANGS, LANG_NAMES, DISTRICT_NAMES, type Lang, type SKey } from './strings.ts';

export const SITE = 'https://nowwhat.lk';
type Offering = Rulebook['offerings'][number];
type Route = Rulebook['routes'][number];
type District = Rulebook['districts'][number];
export interface Page { path: string; lang: Lang; html: string }

/** Official copies on ugc.ac.lk for the cut-off tables that have one in data/ugc/sources_manifest.csv; others cite by title. */
const SOURCE_URLS: Record<string, string> = {
  'UGC cut-off table 2023/24': 'https://ugc.ac.lk/downloads/admissions/cutoff_2024/COP_2023_2024-ENGLISH_AR_A4.pdf',
  'UGC cut-off table 2022/23': 'https://ugc.ac.lk/downloads/admissions/cutoff_2023/COP_2022_2023-ENGLISH_AR_A4.pdf',
  'UGC cut-off table 2021/22': 'https://ugc.ac.lk/downloads/admissions/cutoff_2022/COP_2021_2022-ENGLISH_AR_FINAL_A4.pdf',
};
const APP: Record<Lang, Record<Key, string>> = { en: appEn, si: appSi, ta: appTa };

export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fill = (s: string, v: Record<string, string | number> = {}) => s.replace(/\{(\w+)\}/g, (m, k: string) => (k in v ? String(v[k]) : m));
const T = (l: Lang, k: SKey, v?: Record<string, string | number>) => fill(S[l][k], v);
const A = (l: Lang, k: Key, v?: Record<string, string | number>) => fill(APP[l][k] ?? appEn[k], v);
const slugify = (s: string) => s.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const z = (e4: number | null | undefined) => (e4 === null || e4 === undefined ? 'NQC' : (e4 / 10000).toFixed(4));
const shortYear = (y: string) => y.replace(/^\d{2}(\d{2})\/\d{2}(\d{2})$/, '$1/$2');
const pre = (l: Lang) => (l === 'en' ? '' : `/${l}`);

export const courseName = (o: Offering) => titleCase(o.course);
export const institutionName = (o: Offering) => titleCase(o.institution).replace(/,\s*Sri Lanka$/i, '');   // full official name
export const districtName = (d: District, l: Lang) => (l === 'en' ? titleCase(d.name) : DISTRICT_NAMES[d.code]?.[l] ?? titleCase(d.name));

// Paths without the language prefix; every link adds pre(lang).
const offeringBase = (o: Offering) => `/courses/${slugify(`${courseName(o)} ${shortInstitution(o.institution)}`)}-${o.uniCode.toLowerCase()}/`;
const districtBase = (d: District) => `/cutoffs/${slugify(d.name)}/`;
const routeBase = (r: Route) => {
  const words = slugify(r.name).split('-'); let s = '';
  for (const w of words) { if ((s + '-' + w).length > 60) break; s = s ? `${s}-${w}` : w; }
  return `/paths/${s}-${r.id.toLowerCase()}/`;
};
/** English path of an offering page (kept for callers and tests). */
export const pathFor = (o: Offering) => offeringBase(o);

const CSS = `:root{--ink:#1a1c20;--muted:#5b6170;--line:#dde1e8;--brand:#2A4A7F;--bg:#f7f8fb;--card:#fff;--gold:#f2c14e}
@media (prefers-color-scheme:dark){:root{--ink:#e6e8ee;--muted:#a4abba;--line:#2f3542;--brand:#9fbaf0;--bg:#121418;--card:#1b1e24}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans Sinhala","Noto Sans Tamil",sans-serif}
main{max-width:760px;margin:0 auto;padding:16px 16px 48px;overflow-wrap:anywhere}a{color:var(--brand)}
header.top{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:12px 16px;max-width:760px;margin:0 auto}
.logo{font-weight:700;font-size:20px;text-decoration:none;color:var(--brand);margin-right:auto;display:inline-flex;align-items:center;gap:8px}.logo img{display:block;background:#fff;border-radius:7px;padding:2px;box-sizing:border-box}.langs{font-size:14px;display:flex;gap:10px}
.langs a,.langs span{padding:6px 2px}.langs span{font-weight:700}
nav.crumbs{font-size:14px;color:var(--muted);margin:4px 0 8px}h1{font-size:26px;line-height:1.25;margin:4px 0 6px}h2{font-size:19px;margin:28px 0 8px}h3{font-size:16px;margin:16px 0 6px}
.sub{color:var(--muted);margin:0 0 16px}.facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;margin:12px 0}
.facts div{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:10px 12px}.facts b{display:block;font-size:17px}.facts span{font-size:13px;color:var(--muted)}
.cta{display:block;text-align:center;background:var(--gold);color:#1a1c20;font-weight:700;text-decoration:none;border-radius:999px;padding:14px 18px;margin:18px 0}
.btn2{display:block;text-align:center;border:1px solid var(--brand);color:var(--brand);text-decoration:none;border-radius:999px;padding:12px 18px;margin:10px 0;font-weight:600}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px 14px;margin:8px 0}.card p{margin:0}
blockquote{margin:8px 0;padding:8px 12px;border-left:3px solid var(--brand);background:var(--card)}
.scroll{overflow-x:auto;border:1px solid var(--line);border-radius:12px;background:var(--card)}table{border-collapse:collapse;width:100%;font-size:14px}
th,td{padding:7px 9px;border-bottom:1px solid var(--line);text-align:right;white-space:nowrap}th:first-child,td:first-child{text-align:left;position:sticky;left:0;background:var(--card)}
table.wide td:nth-child(-n+2),table.wide th:nth-child(-n+2){white-space:normal;text-align:left;min-width:110px}table.wide td:first-child{position:static}
thead th{font-size:13px;color:var(--muted)}td{font-variant-numeric:tabular-nums}.note{font-size:14px;color:var(--muted)}
ul.links{padding-left:20px}ul.links li{margin:6px 0}.chips{display:flex;flex-wrap:wrap;gap:8px;padding:0;list-style:none}
.chips a{display:inline-block;border:1px solid var(--line);background:var(--card);border-radius:999px;padding:8px 12px;text-decoration:none}
footer{max-width:760px;margin:0 auto;padding:16px;font-size:13px;color:var(--muted);border-top:1px solid var(--line)}`;

const crumbs = (items: [string, string][]) => ({ '@type': 'BreadcrumbList', itemListElement: items.map(([name, path], i) =>
  ({ '@type': 'ListItem', position: i + 1, name, item: `${SITE}${path}` })) });

/** One HTML document. `base` is the path without the language prefix (the same page in every language). */
function doc(o: { base: string; lang: Lang; title: string; description: string; body: string; jsonLd: object[] }): Page {
  const path = pre(o.lang) + o.base, l = o.lang;
  const alternates = LANGS.map(x => `<link rel="alternate" hreflang="${x}" href="${SITE}${pre(x)}${o.base}" />`).join('\n') +
    `\n<link rel="alternate" hreflang="x-default" href="${SITE}${o.base}" />`;
  const langs = LANGS.map(x => x === l ? `<span lang="${x}">${LANG_NAMES[x]}</span>` : `<a lang="${x}" hreflang="${x}" href="${pre(x)}${o.base}">${LANG_NAMES[x]}</a>`).join('');
  const html = `<!doctype html>
<html lang="${l}">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="theme-color" content="#2A4A7F" />
<title>${esc(o.title)} | NowWhat</title>
<meta name="description" content="${esc(o.description)}" />
<link rel="canonical" href="${SITE}${path}" />
${alternates}
<meta property="og:type" content="website" />
<meta property="og:site_name" content="NowWhat" />
<meta property="og:url" content="${SITE}${path}" />
<meta property="og:title" content="${esc(o.title)}" />
<meta property="og:description" content="${esc(o.description)}" />
<meta property="og:image" content="${SITE}/og.png" />
<link rel="icon" href="/favicon.svg" type="image/svg+xml" />
<link rel="icon" href="/favicon-32.png" type="image/png" sizes="32x32" />
<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': o.jsonLd }).replace(/</g, '\\u003c')}</script>
<style>${CSS}</style>
</head>
<body>
<header class="top"><a class="logo" href="/"><img src="/logo-mark.png" width="28" height="28" alt="">NowWhat</a><nav class="langs" aria-label="Language">${langs}</nav><a href="/">${esc(T(l, 'checkMine'))}</a></header>
<main>
${o.body}
${S[l].englishNote ? `<p class="note">${esc(S[l].englishNote)}</p>` : ''}
</main>
<footer>${esc(T(l, 'footer'))} <a href="https://ugc.ac.lk/">ugc.ac.lk</a></footer>
</body>
</html>
`;
  return { path, lang: l, html };
}

const yearsSpan = (l: Lang, ys: { academicYear: string }[]) => ys.length ? T(l, 'years', { a: shortYear(ys[ys.length - 1].academicYear), b: shortYear(ys[0].academicYear) }) : '';

// ------------------------------------------------------------------ one offering
function offeringPage(book: Rulebook, o: Offering, siblings: Offering[], l: Lang): Page {
  const base = offeringBase(o), p = pre(l), name = courseName(o), inst = institutionName(o), course = book.courses[o.courseCode];
  const names = Object.fromEntries(book.subjects.map(s => [s.code, s.name]));
  const needs = !course ? [] : course.groups
    ? o.groups.flatMap(g => [`${g.label ?? `Group ${g.code}`}:`, ...describe(course.groups![g.code]?.al ?? course.al, names).map(x => `  ${x}`)])
    : describe(course.al, names);
  const olNeeds = course?.ol ? describe(course.ol, names) : [];
  const years = yearsSpan(l, o.groups[0]?.years ?? []);

  const tables = o.groups.map(g => {
    const sources = [...new Map(g.years.map(y => [y.sourceLabel, y])).values()];
    return `${o.groups.length > 1 ? `<h3>${esc(g.label ?? `Group ${g.code}`)}</h3>` : ''}
<div class="scroll"><table>
<caption class="note" style="text-align:left;padding:8px 9px">${esc(T(l, 'caption'))}</caption>
<thead><tr><th scope="col">${esc(T(l, 'district'))}</th>${g.years.map(y => `<th scope="col">${esc(shortYear(y.academicYear))}</th>`).join('')}</tr></thead>
<tbody>
${book.districts.map((d, i) => `<tr><th scope="row"><a href="${p}${districtBase(d)}">${esc(districtName(d, l))}</a></th>${g.years.map(y => `<td>${z(y.zE4[i])}</td>`).join('')}</tr>`).join('\n')}
</tbody></table></div>
<p class="note">${esc(T(l, 'sources'))}: ${sources.map(y => { const url = SOURCE_URLS[y.sourceLabel]; const label = `${esc(y.sourceLabel)}, p.${y.page}`;
      return url ? `<a href="${url}" rel="nofollow">${label}</a>` : label; }).join(' · ')}.</p>`;
  }).join('\n');

  const facts: [string, string][] = [
    [o.uniCode, 'Uni-Code'],
    ...(o.proposedIntake ? [[String(o.proposedIntake), T(l, 'intake', { y: shortYear(book.academicYear) })] as [string, string]] : []),
    ...(o.duration ? [[shortDuration(o.duration), T(l, 'duration')] as [string, string]] : []),
    [o.meritOnly ? T(l, 'merit') : T(l, 'meritDistrict'), T(l, 'selection')],
    [o.hasAptitudeTest ? T(l, 'yes') : T(l, 'no'), T(l, 'aptitude')],
  ];
  const others = siblings.filter(s => s.uniCode !== o.uniCode);
  const v = { course: name, inst, code: o.uniCode, years, ay: book.academicYear };

  const body = `<nav class="crumbs"><a href="${p}/courses/">${esc(T(l, 'coursesCrumb'))}</a> › ${esc(name)}</nav>
<h1>${esc(T(l, 'offeringH1', v))}</h1>
<p class="sub">${esc(T(l, 'offeringSub', v))}</p>
<div class="facts">${facts.map(([b, s]) => `<div><b>${esc(b)}</b><span>${esc(s)}</span></div>`).join('')}</div>
<a class="cta" href="/">${esc(T(l, 'cta1'))}</a>
<h2>${esc(T(l, 'needs'))}</h2>
<div class="card" lang="en">${[...needs, ...olNeeds].map(x => `<div>${esc(x.trim())}</div>`).join('')}</div>
${course ? `<p class="note">${esc(T(l, 'wording', { ay: book.academicYear, p: course.page }))}</p><blockquote lang="en">${esc(course.quote)}</blockquote>` : ''}
${o.other ? `<p class="note" lang="en">${esc(o.other)}</p>` : ''}
<h2>${esc(T(l, 'cutoffsH'))}</h2>
${tables}
<p class="note">${esc(T(l, 'cutoffNote'))}</p>
${others.length ? `<h2>${esc(T(l, 'otherUnis', { course: name }))}</h2>
<ul class="links">${others.map(s => `<li><a href="${p}${offeringBase(s)}">${esc(institutionName(s))}</a></li>`).join('')}</ul>` : ''}
<a class="cta" href="/">${esc(T(l, 'cta2'))}</a>
<p class="note"><a href="${p}/courses/">${esc(T(l, 'allCourses'))}</a> · <a href="${p}/paths/">${esc(T(l, 'allPaths'))}</a></p>`;

  const jsonLd = [
    crumbs([[T(l, 'coursesCrumb'), `${p}/courses/`], [name, p + base]]),
    { '@type': 'EducationalOccupationalProgram', name: `${name} (${o.uniCode})`, url: `${SITE}${p}${base}`, inLanguage: l,
      provider: { '@type': 'CollegeOrUniversity', name: inst, address: { '@type': 'PostalAddress', addressCountry: 'LK' } },
      ...(o.proposedIntake ? { maximumEnrollment: o.proposedIntake } : {}), ...(o.duration ? { timeToComplete: shortDuration(o.duration) } : {}),
      educationalProgramMode: 'full-time', programPrerequisites: course?.quote },
  ];
  return doc({ base, lang: l, title: T(l, 'offeringTitle', v), description: T(l, 'offeringDesc', v), body, jsonLd });
}

// ------------------------------------------------------------------ courses index
function coursesIndex(book: Rulebook, l: Lang): Page {
  const p = pre(l), byName = new Map<string, Offering[]>();
  for (const o of book.offerings) byName.set(courseName(o), [...(byName.get(courseName(o)) ?? []), o]);
  const names = [...byName.keys()].sort((a, b) => a.localeCompare(b));
  const v = { ay: book.academicYear };
  const body = `<nav class="crumbs">${esc(T(l, 'coursesCrumb'))}</nav>
<h1>${esc(T(l, 'indexH1'))}</h1>
<p class="sub">${esc(T(l, 'indexSub', v))}</p>
<a class="cta" href="/">${esc(T(l, 'cta1'))}</a>
<h2>${esc(T(l, 'yourDistrict'))}</h2>
<ul class="chips">${book.districts.map(d => `<li><a href="${p}${districtBase(d)}">${esc(districtName(d, l))}</a></li>`).join('')}</ul>
${names.map(n => `<h2 lang="en">${esc(n)}</h2><ul class="links">${byName.get(n)!.map(o => `<li><a href="${p}${offeringBase(o)}">${esc(institutionName(o))}</a></li>`).join('')}</ul>`).join('\n')}
<a class="btn2" href="${p}/paths/">${esc(T(l, 'allPaths'))}</a>`;
  return doc({ base: '/courses/', lang: l, title: T(l, 'indexTitle'), description: T(l, 'indexDesc', v), body,
    jsonLd: [crumbs([[T(l, 'coursesCrumb'), `${p}/courses/`]])] });
}

// ------------------------------------------------------------------ one district
function districtPage(book: Rulebook, di: number, l: Lang): Page {
  const d = book.districts[di], p = pre(l), dn = districtName(d, l), base = districtBase(d);
  const recent = [...new Set(book.offerings.flatMap(o => o.groups.flatMap(g => g.years.map(y => y.academicYear))))].sort().reverse().slice(0, 2);
  const years = yearsSpan(l, recent.map(academicYear => ({ academicYear })));
  const rows = book.offerings.flatMap(o => o.groups.map(g => ({ o, g })))
    .sort((a, b) => courseName(a.o).localeCompare(courseName(b.o)) || institutionName(a.o).localeCompare(institutionName(b.o)));
  const cell = (g: Offering['groups'][number], y: string) => { const yr = g.years.find(x => x.academicYear === y); return yr ? z(yr.zE4[di]) : '–'; };
  const v = { d: dn, years };
  const body = `<nav class="crumbs"><a href="${p}/courses/">${esc(T(l, 'coursesCrumb'))}</a> › ${esc(dn)}</nav>
<h1>${esc(T(l, 'districtH1', v))}</h1>
<p class="sub">${esc(T(l, 'districtSub', v))}</p>
<a class="cta" href="/">${esc(T(l, 'cta1'))}</a>
<div class="scroll"><table class="wide">
<thead><tr><th scope="col">${esc(T(l, 'course'))}</th><th scope="col">${esc(T(l, 'university'))}</th>${recent.map(y => `<th scope="col">${esc(shortYear(y))}</th>`).join('')}</tr></thead>
<tbody lang="en">
${rows.map(({ o, g }) => `<tr><td><a href="${p}${offeringBase(o)}">${esc(courseName(o))}</a>${o.groups.length > 1 ? ` <span class="note">(${esc(g.label ?? g.code)})</span>` : ''}</td><td>${esc(shortInstitution(o.institution))}</td>${recent.map(y => `<td>${cell(g, y)}</td>`).join('')}</tr>`).join('\n')}
</tbody></table></div>
<p class="note">${esc(T(l, 'cutoffNote'))}</p>
<p class="note">${esc(T(l, 'sources'))}: UGC cut-off table 2025/26 · UGC handbook 2025/26, Section 9 (2024/25).</p>
<h2>${esc(T(l, 'otherDistricts'))}</h2>
<ul class="chips">${book.districts.filter(x => x.code !== d.code).map(x => `<li><a href="${p}${districtBase(x)}">${esc(districtName(x, l))}</a></li>`).join('')}</ul>
<a class="cta" href="/">${esc(T(l, 'cta2'))}</a>`;
  return doc({ base, lang: l, title: T(l, 'districtTitle', v), description: T(l, 'districtDesc', v), body,
    jsonLd: [crumbs([[T(l, 'coursesCrumb'), `${p}/courses/`], [dn, p + base]])] });
}

// ------------------------------------------------------------------ paths
function routePage(book: Rulebook, r: Route, l: Lang): Page {
  const p = pre(l), base = routeBase(r), byId = new Map(book.routes.map(x => [x.id, x]));
  const scholarship = r.group === 'SCHOLARSHIP_LOAN', group = A(l, `rg.${r.group}` as Key);
  const linked = (ids: string[] | undefined) => (ids ?? []).map(id => byId.get(id)).filter((x): x is Route => !!x);
  const list = (rs: Route[]) => `<ul class="links" lang="en">${rs.map(x => `<li><a href="${p}${routeBase(x)}">${esc(x.name)}</a></li>`).join('')}</ul>`;
  const paysFor = linked(r.forRoutes), waysToPay = linked(r.waysToPay);
  const more = book.routes.filter(x => x.group === r.group && x.id !== r.id).slice(0, 8);
  const cost = r.free ? A(l, 'routes.free') : r.costText;
  const body = `<nav class="crumbs"><a href="${p}/paths/">${esc(T(l, 'pathsCrumb'))}</a> › ${esc(group)}</nav>
<h1 lang="en">${esc(r.name)}</h1>
<p class="sub" lang="en">${esc(r.provider)}</p>
${r.duration || cost ? `<div class="facts" lang="en">${r.duration ? `<div><b>${esc(r.duration)}</b><span>${esc(A(l, 'routes.duration'))}</span></div>` : ''}${cost ? `<div><b>${esc(cost)}</b><span>${esc(r.costBasis === 'TOTAL' ? A(l, 'routes.cost') : A(l, `routes.cost.${r.costBasis}` as Key))}</span></div>` : ''}</div>` : ''}
${r.intakeTiming ? `<h2>${esc(A(l, 'routes.when'))}</h2><div class="card" lang="en"><p>${esc(r.intakeTiming)}</p></div>` : ''}
<h2>${esc(A(l, 'routes.req'))}</h2>
<div class="card"><p${r.requirements ? ' lang="en"' : ''}>${esc(r.requirements ?? A(l, 'routes.reqNone'))}</p></div>
<p class="note">${esc(A(l, r.requirements ? 'routes.official' : 'routes.source', { s: r.sourceLocator, d: r.retrievedOn }))}</p>
${r.programmes.length ? `<h2>${esc(A(l, 'routes.progs', { n: r.programmes.length }))}</h2><ul class="links" lang="en">${r.programmes.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
${r.warning ? `<h2>${esc(scholarship ? A(l, 'routes.award') : T(l, 'note'))}</h2><div class="card" lang="en"><p>${esc(r.warning)}</p></div>` : ''}
${paysFor.length ? `<h2>${esc(A(l, 'routes.paysFor'))}</h2>${list(paysFor)}` : ''}
${waysToPay.length ? `<h2>${esc(A(l, 'routes.waysToPay'))}</h2>${list(waysToPay)}` : ''}
${r.officialUrl ? `<a class="btn2" href="${esc(r.officialUrl)}" rel="nofollow noopener">${esc(A(l, 'routes.site'))}</a>` : ''}
${r.sourceUrl ? `<a class="btn2" href="${esc(r.sourceUrl)}" rel="nofollow noopener">${esc(A(l, 'routes.doc'))}</a>` : ''}
<a class="cta" href="/">${esc(T(l, 'pathsCta'))}</a>
${more.length ? `<h2>${esc(T(l, 'morePaths', { group }))}</h2>${list(more)}` : ''}
<p class="note"><a href="${p}/paths/">${esc(T(l, 'allPaths'))}</a> · <a href="${p}/courses/">${esc(T(l, 'allCourses'))}</a></p>`;
  const v = { name: r.name, provider: r.provider };
  return doc({ base, lang: l, title: T(l, 'routeTitle', v), description: T(l, 'routeDesc', v), body,
    jsonLd: [crumbs([[T(l, 'pathsCrumb'), `${p}/paths/`], [r.name, p + base]])] });
}

function pathsIndex(book: Rulebook, l: Lang): Page {
  const p = pre(l);
  const body = `<nav class="crumbs">${esc(T(l, 'pathsCrumb'))}</nav>
<h1>${esc(T(l, 'pathsH1'))}</h1>
<p class="sub">${esc(T(l, 'pathsSub'))}</p>
<a class="cta" href="/">${esc(T(l, 'pathsCta'))}</a>
${ROUTE_GROUP_CODES.map(g => { const rs = book.routes.filter(r => r.group === g); return rs.length
    ? `<h2>${esc(A(l, `rg.${g}` as Key))}</h2><ul class="links" lang="en">${rs.map(r => `<li><a href="${p}${routeBase(r)}">${esc(r.name)}</a></li>`).join('')}</ul>` : ''; }).join('\n')}
<a class="btn2" href="${p}/courses/">${esc(T(l, 'allCourses'))}</a>`;
  return doc({ base: '/paths/', lang: l, title: T(l, 'pathsTitle'), description: T(l, 'pathsDesc'), body,
    jsonLd: [crumbs([[T(l, 'pathsCrumb'), `${p}/paths/`]])] });
}

// ------------------------------------------------------------------ everything
/** All pages in all three languages, plus the sitemap (home + every page). */
export function buildAll(book: Rulebook): { pages: Page[]; sitemap: string } {
  const byCourse = new Map<string, Offering[]>();
  for (const o of book.offerings) byCourse.set(o.courseCode, [...(byCourse.get(o.courseCode) ?? []), o]);
  const pages = LANGS.flatMap(l => [
    coursesIndex(book, l),
    ...book.offerings.map(o => offeringPage(book, o, byCourse.get(o.courseCode) ?? [], l)),
    ...book.districts.map((_, i) => districtPage(book, i, l)),
    pathsIndex(book, l),
    ...book.routes.map(r => routePage(book, r, l)),
  ]);
  const lastmod = book.generatedAt.slice(0, 10);
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${['/', ...pages.map(x => x.path)].map(x => `  <url><loc>${SITE}${x}</loc><lastmod>${lastmod}</lastmod></url>`).join('\n')}
</urlset>
`;
  return { pages, sitemap };
}
