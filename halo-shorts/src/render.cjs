#!/usr/bin/env node
// Render a film. Pure function of the frame number, so any frame can be drawn alone and in any order.
//   node src/render.cjs v1 --sheet 0,1.2,3 [--w 360] [--cols 6] [-o previews/v1.jpg]   contact sheet at those seconds
//   node src/render.cjs v1 --sheet auto:12                                             12 evenly spaced frames
//   node src/render.cjs v1 --video [--w 1080] [--from 0 --to 3] [--workers 2] -o out/v1.mp4   (picture only)
//   --gs 0.72    draw the 3D at 72% size and scale it up (the default for full-size video, twice as fast); labels are always full size
//   --film name   use src/films/name.js with the words of v1 (for experiments)
//   --q "samples=0&shadow=pcf"   extra settings for the host page (experiments)
// At most HALO_SLOTS (default 3) browsers run at once on this machine; the rest wait their turn.
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path'), os = require('os'); const { spawn, execFileSync } = require('child_process');
const ROOT = path.resolve(__dirname, '..'), a = process.argv.slice(2), id = a[0], opt = (k, d) => { const i = a.indexOf(k); return i < 0 ? d : a[i + 1]; };
const w = +opt('--w', a.includes('--video') ? 1080 : 360), film = opt('--film', ''), gs = opt('--gs', w >= 1080 && a.includes('--video') ? '.72' : '1'), MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.ttf': 'font/ttf', '.jpg': 'image/jpeg', '.png': 'image/png' };
const FPS = +opt('--fps', 30);   // 60 for the tap reels
const FINAL = a.includes('--video') && w >= 1080 && !a.includes('--from'); if (!FINAL) try { os.setPriority(10); } catch { }   // previews give way to final renders, which have their own queue of one
const SLOTS = FINAL ? 1 : +(process.env.HALO_SLOTS || 3), LOCK = path.join(os.tmpdir(), FINAL ? 'halo-final' : 'halo-slots'); fs.mkdirSync(LOCK, { recursive: true });
const alive = p => { try { process.kill(p, 0); return true; } catch { return false; } };
async function slot() { for (; ;) { for (let i = 0; i < SLOTS; i++) { const f = path.join(LOCK, 's' + i); try { fs.writeFileSync(f, String(process.pid), { flag: 'wx' }); process.on('exit', () => { try { fs.unlinkSync(f); } catch { } }); return; } catch { try { if (!alive(+fs.readFileSync(f, 'utf8'))) fs.unlinkSync(f); } catch { } } } await new Promise(r => setTimeout(r, 400)); } }
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(1));
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
async function open(port) {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-dev-shm-usage'] }); const p = await b.newPage(); let err = '';
  p.on('pageerror', e => { err = e.stack || e.message; }); p.on('console', m => { const t = m.text(); if (!/GPU stall|GL Driver Message|favicon/.test(t) && !(m.type() === 'error' && /404/.test(t))) console.log('[page]', t.slice(0, 1200)); });
  await p.goto(`http://localhost:${port}/src/${opt('--host', 'film.html')}?v=${id}&w=${w}&gs=${gs}${film ? '&film=' + film : ''}${FPS !== 30 ? '&fps=' + FPS : ''}${opt('--q', '') && '&' + opt('--q')}`); const t0 = Date.now();
  while (!(await p.evaluate('!!window.ready'))) { if (err) throw new Error(err); if (Date.now() - t0 > 240000) throw new Error('film did not become ready in 240 s'); await new Promise(r => setTimeout(r, 100)); }
  return { b, p, frame: async i => Buffer.from(await p.evaluate(`window.frame(${i})`), 'base64'), dur: await p.evaluate('window.duration') };
}
(async () => {
  await slot(); await new Promise(r => srv.listen(0, r)); const port = srv.address().port, T0 = Date.now(), first = await open(port), total = Math.round(first.dur * FPS);
  if (a.includes('--video')) {
    const from = Math.round(+opt('--from', 0) * FPS), to = Math.min(total, Math.round(+opt('--to', first.dur) * FPS)), n = Math.min(+opt('--workers', 1), to - from), out = path.resolve(opt('-o', path.join(ROOT, 'previews', id + '.mp4'))); fs.mkdirSync(path.dirname(out), { recursive: true });
    const tabs = [first]; while (tabs.length < n) tabs.push(await open(port)); let next = from, done = 0, write = from; const buf = new Map();
    const ff = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(FPS), '-i', '-', '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', 'medium', '-crf', w >= 1080 ? '17' : '23', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] });
    const flush = async () => { while (buf.has(write)) { const d = buf.get(write); buf.delete(write++); if (!ff.stdin.write(d)) await new Promise(r => ff.stdin.once('drain', r)); } };
    await Promise.all(tabs.map(async tab => { while (next < to) { const i = next++; while (i - write > 120) await new Promise(r => setTimeout(r, 50)); buf.set(i, await tab.frame(i)); await flush(); if (++done % 60 === 0) console.log(`${id} ${done}/${to - from} frames, ${((Date.now() - T0) / done / 1000).toFixed(2)} s/frame`); } }));
    await flush(); ff.stdin.end(); await new Promise(r => ff.on('close', r)); for (const tab of tabs) await tab.b.close(); console.log('wrote', out, `${((Date.now() - T0) / 1000).toFixed(0)} s`);
  } else {
    const s = opt('--sheet', 'auto:12'), times = s.startsWith('auto:') ? Array.from({ length: +s.slice(5) }, (_, i) => (i + .5) / +s.slice(5) * first.dur) : s.split(',').map(Number), out = path.resolve(opt('-o', path.join(ROOT, 'previews', id + '.jpg'))); fs.mkdirSync(path.dirname(out), { recursive: true });
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sheet-')), t1 = Date.now(); const files = []; for (const [k, t] of times.entries()) { const f = path.join(dir, `${String(k).padStart(3, '0')}_${t.toFixed(2)}.jpg`); fs.writeFileSync(f, await first.frame(Math.min(total - 1, Math.round(t * FPS)))); files.push(f); }
    const per = (Date.now() - t1) / times.length; await first.b.close(); execFileSync('python3', [path.join(__dirname, 'sheet.py'), out, opt('--cols', String(Math.min(6, times.length))), ...files], { stdio: 'inherit' }); fs.rmSync(dir, { recursive: true }); console.log('wrote', out, `${per.toFixed(0)} ms/frame at ${w}px`);
  }
  srv.close(); process.exit(0);
})().catch(e => { console.error('RENDER FAILED:', e.message); process.exit(1); });
