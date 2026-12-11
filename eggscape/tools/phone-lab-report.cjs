// Joins every device the phone lab ran (tools/phone-lab.cjs) into one summary: summary.md (also the Actions page's
// summary) and index.html (every page's screenshot, side by side per phone). Usage: node tools/phone-lab-report.cjs <labDir>
const fs = require('fs');
const path = require('path');
const dir = path.resolve(process.argv[2] || 'qa/phone-lab');
const devs = fs.readdirSync(dir).filter((d) => fs.existsSync(path.join(dir, d, 'report.json'))).sort();
const R = devs.map((d) => JSON.parse(fs.readFileSync(path.join(dir, d, 'report.json'), 'utf8')));
const ok = (v) => (v && !v.error ? `${v.fps} fps · p95 ${v.p95ms} ms · ${v.janky} hitch${v.janky === 1 ? '' : 'es'}${v.jsMs != null ? ` · game code ${v.jsMs} ms` : ''}` : 'error');
const md = ['# Eggscape phone lab', '', `${R.length} screen(s). Frame rates come from an emulator on a cloud machine (software drawing, CPU slowed where the throttle says so): compare phones and builds with each other, not with a real phone's numbers. "game code" is the game's own work per frame (update + draw calls, before the GPU): the fairest number here, since a frame has 16.7 ms at 60 fps.`, ''];
const lv = [...new Set(R.flatMap((r) => Object.keys(r.levels)))];
md.push(`| Phone | Screen (dp) | Throttle | Opening | ${lv.join(' | ')} |`, `|---|---|---|---|${lv.map(() => '---').join('|')}|`);
for (const r of R) md.push(`| ${r.label} | ${r.screen.w}x${r.screen.h} @${r.screen.dpr} | ${r.throttle}x | ${ok(r.opening)}, worst ${r.opening.worstMs} ms | ${lv.map((k) => ok(r.levels[k])).join(' | ')} |`);
md.push('', '## Layout findings', '');
let any = 0;
for (const r of R) for (const [p, v] of Object.entries(r.pages)) {
  const f = v.error ? ['could not open: ' + v.error] : [...(v.overlaps || []).map((o) => 'overlap ' + o), ...(v.lint || [])];
  if (f.length) { any++; md.push(`- **${r.label} / ${p}**: ${f.slice(0, 6).join('; ')}${f.length > 6 ? ` (+${f.length - 6} more)` : ''}`); }
}
if (!any) md.push('None: no overlaps or layout-rule breaks on any page of any phone.');
md.push('', '## Errors', '');
const errs = R.filter((r) => r.errors.length);
md.push(errs.length ? errs.map((r) => `- **${r.label}**: ${[...new Set(r.errors)].slice(0, 5).join(' | ')}`).join('\n') : 'None.');
fs.writeFileSync(path.join(dir, 'summary.md'), md.join('\n') + '\n');
const shots = (d) => fs.readdirSync(path.join(dir, d)).filter((f) => f.endsWith('.png') && !f.endsWith('-phone.png')).sort().map((f) => (fs.existsSync(path.join(dir, d, f.replace('.png', '-phone.png'))) ? f.replace('.png', '-phone.png') : f));
const html = `<!doctype html><meta charset=utf-8><title>Eggscape phone lab</title><style>body{font:14px system-ui;margin:16px;background:#f4f1ea}h2{margin:24px 0 8px}.row{display:flex;gap:8px;overflow-x:auto;align-items:flex-start}figure{margin:0;text-align:center;font-size:11px}img{height:360px;border-radius:8px;box-shadow:0 1px 4px #0003}</style>
<h1>Eggscape phone lab</h1>${R.map((r, i) => `<h2>${r.label} · ${r.screen.w}x${r.screen.h} dp @${r.screen.dpr}</h2><div class=row>${shots(devs[i]).map((f) => `<figure><img src="${devs[i]}/${f}"><figcaption>${f.replace(/-phone\.png|\.png/, '')}</figcaption></figure>`).join('')}</div>`).join('')}`;
fs.writeFileSync(path.join(dir, 'index.html'), html);
console.log(md.join('\n'));
