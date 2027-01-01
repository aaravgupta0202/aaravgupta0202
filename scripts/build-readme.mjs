// Rebuilds README.md from the live portfolio (https://aarav-cc.netlify.app).
// Projects/games with "Show on my GitHub profile" ticked in the portfolio admin appear here.
// Local test: SOURCE_DIR=<path to portfolio folder> node scripts/build-readme.mjs
import fs from 'node:fs';
import path from 'node:path';

const SITE = process.env.SITE_URL || 'https://aarav-cc.netlify.app';
const SRC = process.env.SOURCE_DIR || '';
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

async function getData(name) {
  if (SRC) return JSON.parse(fs.readFileSync(path.join(SRC, 'data', `${name}.json`), 'utf8'));
  try {
    const r = await fetch(`${SITE}/api/data/${name}`);
    if (r.ok && (r.headers.get('content-type') || '').includes('json')) return await r.json();
  } catch { /* fall through to bundled file */ }
  const r = await fetch(`${SITE}/data/${name}.json`);
  if (!r.ok) throw new Error(`Cannot load ${name}`);
  return r.json();
}
async function getFile(p) {
  if (SRC && !/^(https?:|\/api\/)/.test(p)) return Buffer.from(fs.readFileSync(path.join(SRC, p.replace(/^\//, ''))));
  const url = /^https?:/.test(p) ? p : `${SITE}/${p.replace(/^\//, '')}`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return Buffer.from(await r.arrayBuffer());
}
const extOf = (p) => ((p.split('?')[0].match(/\.(webp|png|jpe?g|gif|svg)$/i) || [])[1] || 'webp').toLowerCase();
const isPublicRepo = async (url) => { try { return (await fetch(url, { method: 'HEAD', redirect: 'follow' })).status === 200; } catch { return false; } };

const [projects, games, experience, awards] = await Promise.all(['projects', 'games', 'experience', 'awards'].map(getData));

// Safety: never overwrite the README from an old/broken site build
const shownAll = [...projects, ...games];
if (shownAll.length < 5 || shownAll.filter((x) => x.banner).length < shownAll.length / 2) {
  console.log('Portfolio data looks incomplete (no banners yet). Leaving README unchanged.');
  process.exit(0);
}

fs.mkdirSync('assets/projects', { recursive: true });
const keep = new Set();
async function cell(a) {
  const src = a.banner || a.icon;
  let img = '';
  if (src) {
    const rel = `assets/projects/${a.id}.${extOf(src)}`;
    try { fs.writeFileSync(rel, await getFile(src)); keep.add(path.basename(rel)); img = `<a href="${SITE}/#/app/${a.id}"><img src="${rel}" alt="${esc(a.name)}"></a><br>`; }
    catch (e) { console.warn('image failed', a.id, e.message); }
  }
  // HTML links: GitHub does not read Markdown inside a table cell
  const link = (label, url) => `<a href="${esc(url)}">${esc(label)}</a>`;
  const links = [link('Details', `${SITE}/#/app/${a.id}`)];
  for (const l of a.links || []) {
    if (/github\.com/.test(l.url) && !(await isPublicRepo(l.url))) continue;
    links.push(link(l.label, l.url));
  }
  return `<td width="50%" valign="top">${img}<b>${esc(a.name)}</b>${a.started ? ` <sub>· ${esc(a.started)}</sub>` : ''}<br>${esc(a.subtitle)}<br><sub>${links.join(' · ')}</sub></td>`;
}
async function grid(items) {
  if (!items.length) return '_Coming soon._';
  const cells = []; for (const a of items) cells.push(await cell(a));
  const rows = [];
  for (let i = 0; i < cells.length; i += 2) rows.push(`<tr>${cells[i]}${cells[i + 1] || '<td width="50%"></td>'}</tr>`);
  return `<table>\n${rows.join('\n')}\n</table>`;
}
const show = (x) => x.github !== false;

const exp = experience.map((e) => `**${e.role} — ${e.org}**  \n*${e.period}*\n\n${(e.points || []).map((p) => `- ${p}`).join('\n')}`).join('\n\n');
const icons = { trophy: '🥇', medal: '🥉', star: '🏅', badge: '🎖️' };
const honors = awards.map((a) => `- ${/^2nd/i.test(a.title) ? '🥈' : icons[a.icon] || '🏅'} **${a.title}** · ${a.event}`).join('\n');

let md = fs.readFileSync('scripts/README.template.md', 'utf8');
md = md.replace('<!--PROJECTS-->', await grid(projects.filter(show)))
  .replace('<!--GAMES-->', await grid(games.filter(show)))
  .replace('<!--EXPERIENCE-->', exp)
  .replace('<!--HONORS-->', honors);
fs.writeFileSync('README.md', md);

for (const f of fs.readdirSync('assets/projects')) if (!keep.has(f)) fs.rmSync(path.join('assets/projects', f));

// Resume: keep the PDF in sync with the portfolio
try {
  const socials = await getData('socials');
  if (socials.resumeLink) fs.writeFileSync('Aarav_Gupta_Resume.pdf', await getFile(socials.resumeLink));
} catch (e) { console.warn('resume not synced:', e.message); }
console.log('README rebuilt.');
