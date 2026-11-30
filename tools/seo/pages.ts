// Search pages (programmatic SEO, 30 Nov 2026): one static HTML page per university course offering (Uni-Code), plus an
// index, built from the same bundled rulebook the app answers from (worker/generated/rulebook-*.json). Nothing here is new
// data: every number is the UGC's own, shown with its source. Pages are plain HTML + inline CSS (no JavaScript), so they
// load fast on a low-end phone and every search engine can read them. The app itself stays at "/" (hash routes).
// Trust rules: past minimums only, never "you will get in"; independent, not affiliated with the UGC.
import type { Rulebook } from '../../shared/rulebook.ts';
import { describe } from '../../shared/describe.ts';
import { titleCase, shortInstitution, shortDuration } from '../../shared/names.ts';

export const SITE = 'https://nowwhat.lk';
type Offering = Rulebook['offerings'][number];

/** Official copies on ugc.ac.lk for the cut-off tables that have one in data/ugc/sources_manifest.csv; others cite by title. */
const SOURCE_URLS: Record<string, string> = {
  'UGC cut-off table 2023/24': 'https://ugc.ac.lk/downloads/admissions/cutoff_2024/COP_2023_2024-ENGLISH_AR_A4.pdf',
  'UGC cut-off table 2022/23': 'https://ugc.ac.lk/downloads/admissions/cutoff_2023/COP_2022_2023-ENGLISH_AR_A4.pdf',
  'UGC cut-off table 2021/22': 'https://ugc.ac.lk/downloads/admissions/cutoff_2022/COP_2021_2022-ENGLISH_AR_FINAL_A4.pdf',
};

export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const slugify = (s: string) => s.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const z = (e4: number | null) => (e4 === null ? 'NQC' : (e4 / 10000).toFixed(4));
const shortYear = (y: string) => y.replace(/^\d{2}(\d{2})\/\d{2}(\d{2})$/, '$1/$2');

export const courseName = (o: Offering) => titleCase(o.course);
export const institutionName = (o: Offering) => titleCase(o.institution).replace(/,\s*Sri Lanka$/i, '');   // full official name ("Rajarata University of Sri Lanka")
export const pathFor = (o: Offering) => `/courses/${slugify(`${courseName(o)} ${shortInstitution(o.institution)}`)}-${o.uniCode.toLowerCase()}/`;

const CSS = `:root{--ink:#1a1c20;--muted:#5b6170;--line:#dde1e8;--brand:#2A4A7F;--bg:#f7f8fb;--card:#fff;--gold:#f2c14e}
@media (prefers-color-scheme:dark){:root{--ink:#e6e8ee;--muted:#a4abba;--line:#2f3542;--brand:#9fbaf0;--bg:#121418;--card:#1b1e24}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:760px;margin:0 auto;padding:16px 16px 48px}a{color:var(--brand)}header.top{display:flex;align-items:center;justify-content:space-between;padding:12px 16px;max-width:760px;margin:0 auto}
.logo{font-weight:700;font-size:20px;text-decoration:none;color:var(--brand)}nav.crumbs{font-size:14px;color:var(--muted);margin:4px 0 8px}
h1{font-size:26px;line-height:1.25;margin:4px 0 6px}h2{font-size:19px;margin:28px 0 8px}.sub{color:var(--muted);margin:0 0 16px}
.facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;margin:12px 0}.facts div{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:10px 12px}
.facts b{display:block;font-size:17px}.facts span{font-size:13px;color:var(--muted)}
.cta{display:block;text-align:center;background:var(--gold);color:#1a1c20;font-weight:700;text-decoration:none;border-radius:999px;padding:14px 18px;margin:18px 0}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px 14px}blockquote{margin:8px 0;padding:8px 12px;border-left:3px solid var(--brand);background:var(--card)}
.scroll{overflow-x:auto;border:1px solid var(--line);border-radius:12px;background:var(--card)}table{border-collapse:collapse;width:100%;font-size:14px}
th,td{padding:7px 9px;border-bottom:1px solid var(--line);text-align:right;white-space:nowrap}th:first-child,td:first-child{text-align:left;position:sticky;left:0;background:var(--card)}
thead th{font-size:13px;color:var(--muted)}td{font-variant-numeric:tabular-nums}.note{font-size:14px;color:var(--muted)}ul.links{padding-left:20px}ul.links li{margin:4px 0}
footer{max-width:760px;margin:0 auto;padding:16px;font-size:13px;color:var(--muted);border-top:1px solid var(--line)}`;

function page(o: { path: string; title: string; description: string; body: string; jsonLd: object[] }): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="theme-color" content="#2A4A7F" />
<title>${esc(o.title)}</title>
<meta name="description" content="${esc(o.description)}" />
<link rel="canonical" href="${SITE}${o.path}" />
<meta property="og:type" content="website" />
<meta property="og:site_name" content="NowWhat" />
<meta property="og:url" content="${SITE}${o.path}" />
<meta property="og:title" content="${esc(o.title)}" />
<meta property="og:description" content="${esc(o.description)}" />
<meta property="og:image" content="${SITE}/og.png" />
<link rel="icon" href="/favicon.svg" type="image/svg+xml" />
<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': o.jsonLd }).replace(/</g, '\\u003c')}</script>
<style>${CSS}</style>
</head>
<body>
<header class="top"><a class="logo" href="/">NowWhat</a><a href="/">Check my results</a></header>
<main>
${o.body}
</main>
<footer>NowWhat is free and independent. It is not affiliated with the University Grants Commission (UGC). Figures are copied from the UGC's published handbook and cut-off tables; always confirm on <a href="https://ugc.ac.lk/">ugc.ac.lk</a> before you apply.</footer>
</body>
</html>
`;
}

const crumbs = (items: [string, string][]) => ({ '@type': 'BreadcrumbList', itemListElement: items.map(([name, path], i) =>
  ({ '@type': 'ListItem', position: i + 1, name, item: `${SITE}${path}` })) });

/** The page for one offering. `siblings` = the same course at other universities (internal links). */
export function offeringPage(book: Rulebook, o: Offering, siblings: Offering[]): { path: string; html: string } {
  const path = pathFor(o), name = courseName(o), inst = institutionName(o), course = book.courses[o.courseCode];
  const names = Object.fromEntries(book.subjects.map(s => [s.code, s.name]));
  const needs = !course ? [] : course.groups
    ? o.groups.flatMap(g => [`${g.label ?? `Group ${g.code}`}:`, ...describe(course.groups![g.code]?.al ?? course.al, names).map(l => `  ${l}`)])
    : describe(course.al, names);
  const olNeeds = course?.ol ? describe(course.ol, names) : [];
  const yearsLabel = (() => { const ys = o.groups[0]?.years ?? []; return ys.length ? `${shortYear(ys[ys.length - 1].academicYear)} to ${shortYear(ys[0].academicYear)}` : ''; })();

  const tables = o.groups.map(g => {
    const sources = [...new Map(g.years.map(y => [y.sourceLabel, y])).values()];
    return `${o.groups.length > 1 ? `<h3>${esc(g.label ?? `Group ${g.code}`)}</h3>` : ''}
<div class="scroll"><table>
<caption class="note" style="text-align:left;padding:8px 9px">Minimum Z-score that was selected, by district and intake year</caption>
<thead><tr><th scope="col">District</th>${g.years.map(y => `<th scope="col">${esc(shortYear(y.academicYear))}</th>`).join('')}</tr></thead>
<tbody>
${book.districts.map((d, i) => `<tr><th scope="row">${esc(titleCase(d.name))}</th>${g.years.map(y => `<td>${z(y.zE4[i] ?? null)}</td>`).join('')}</tr>`).join('\n')}
</tbody></table></div>
<p class="note">Sources: ${sources.map(y => { const url = SOURCE_URLS[y.sourceLabel]; const label = `${esc(y.sourceLabel)}, p.${y.page}`;
      return url ? `<a href="${url}" rel="nofollow">${label}</a>` : label; }).join(' · ')}.</p>`;
  }).join('\n');

  const facts: [string, string][] = [
    ['Uni-Code', o.uniCode],
    ...(o.proposedIntake ? [[String(o.proposedIntake), `Proposed intake ${shortYear(book.academicYear)}`] as [string, string]] : []),
    ...(o.duration ? [[shortDuration(o.duration), 'Duration'] as [string, string]] : []),
    [o.meritOnly ? 'All-island merit' : 'Merit + district', 'How students are selected'],
    [o.hasAptitudeTest ? 'Yes' : 'No', 'Aptitude test'],
  ];
  const others = siblings.filter(s => s.uniCode !== o.uniCode);
  const title = `${name} at ${inst}: Z-score cut-offs by district | NowWhat`;
  const description = `${name} at ${inst} (Uni-Code ${o.uniCode}): minimum Z-scores for all 25 districts${yearsLabel ? `, ${yearsLabel}` : ''}, subject requirements and intake, from UGC sources.`;

  const body = `<nav class="crumbs"><a href="/">NowWhat</a> › <a href="/courses/">University courses</a> › ${esc(name)}</nav>
<h1>${esc(name)} at ${esc(inst)}</h1>
<p class="sub">Z-score cut-offs for every district${yearsLabel ? `, ${esc(yearsLabel)}` : ''}, with the subjects you need. ${esc(book.academicYear)} UGC data.</p>
<div class="facts">${facts.map(([b, s]) => `<div><b>${esc(b)}</b><span>${esc(s)}</span></div>`).join('')}</div>
<a class="cta" href="/">See your own chances: enter your A/L results</a>
<h2>Subjects you need</h2>
<div class="card">${[...needs, ...olNeeds].map(l => `<div>${esc(l.trim())}</div>`).join('')}</div>
${course ? `<p class="note">Exact wording, UGC handbook ${esc(book.academicYear)}, p.${course.page}:</p><blockquote>${esc(course.quote)}</blockquote>` : ''}
${o.other ? `<p class="note">${esc(o.other)}</p>` : ''}
<h2>Cut-offs by district</h2>
${tables}
<p class="note">A cut-off is the lowest Z-score that was selected in that district that year. It changes every year, so a past cut-off is a guide, never a promise of a place.
NQC means no qualified candidates were selected from that district. Some courses are not taught in all three languages, so meeting the cut-off does not guarantee selection (UGC cut-off table note).</p>
${others.length ? `<h2>${esc(name)} at other universities</h2>
<ul class="links">${others.map(s => `<li><a href="${pathFor(s)}">${esc(courseName(s))} at ${esc(institutionName(s))}</a></li>`).join('')}</ul>` : ''}
<a class="cta" href="/">Check which courses your results can reach</a>
<p class="note"><a href="/courses/">All university courses</a></p>`;

  const jsonLd = [
    crumbs([['NowWhat', '/'], ['University courses', '/courses/'], [name, path]]),
    { '@type': 'EducationalOccupationalProgram', name: `${name} (${o.uniCode})`, url: `${SITE}${path}`,
      provider: { '@type': 'CollegeOrUniversity', name: inst, address: { '@type': 'PostalAddress', addressCountry: 'LK' } },
      ...(o.proposedIntake ? { maximumEnrollment: o.proposedIntake } : {}), ...(o.duration ? { timeToComplete: shortDuration(o.duration) } : {}),
      educationalProgramMode: 'full-time', programPrerequisites: course?.quote },
  ];
  return { path, html: page({ path, title, description, body, jsonLd }) };
}

/** The index: every course name, each with its universities. */
export function indexPage(book: Rulebook): { path: string; html: string } {
  const byName = new Map<string, Offering[]>();
  for (const o of book.offerings) byName.set(courseName(o), [...(byName.get(courseName(o)) ?? []), o]);
  const names = [...byName.keys()].sort((a, b) => a.localeCompare(b));
  const body = `<nav class="crumbs"><a href="/">NowWhat</a> › University courses</nav>
<h1>State university courses in Sri Lanka: Z-score cut-offs</h1>
<p class="sub">Every course in the UGC handbook ${esc(book.academicYear)}, with district cut-offs from past years and the subjects each one needs.</p>
<a class="cta" href="/">See your own chances: enter your A/L results</a>
${names.map(n => `<h2>${esc(n)}</h2><ul class="links">${byName.get(n)!.map(o => `<li><a href="${pathFor(o)}">${esc(institutionName(o))}</a></li>`).join('')}</ul>`).join('\n')}`;
  return { path: '/courses/', html: page({ path: '/courses/',
    title: 'Sri Lanka state university courses: Z-score cut-offs by district | NowWhat',
    description: `Every state university course in the UGC handbook ${book.academicYear}: district Z-score cut-offs from past years, subject requirements and intake.`,
    body, jsonLd: [crumbs([['NowWhat', '/'], ['University courses', '/courses/']])] }) };
}

/** All pages plus the sitemap (home, index, every offering). */
export function buildAll(book: Rulebook): { pages: { path: string; html: string }[]; sitemap: string } {
  const byCourse = new Map<string, Offering[]>();
  for (const o of book.offerings) byCourse.set(o.courseCode, [...(byCourse.get(o.courseCode) ?? []), o]);
  const pages = [indexPage(book), ...book.offerings.map(o => offeringPage(book, o, byCourse.get(o.courseCode) ?? []))];
  const lastmod = book.generatedAt.slice(0, 10);
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${['/', ...pages.map(p => p.path)].map(p => `  <url><loc>${SITE}${p}</loc><lastmod>${lastmod}</lastmod></url>`).join('\n')}
</urlset>
`;
  return { pages, sitemap };
}
