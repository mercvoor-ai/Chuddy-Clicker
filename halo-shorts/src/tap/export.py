"""Render, join with the music and check a tap reel:  python3 src/tap/export.py t1 [--workers 3] [--encode | --check]
out/t1/t1.mp4 = 1080 x 1920, 60 fps, under 28 MB for sending; out/t1/t1-master.mp4 = the same picture at full quality for uploading. --encode reuses the rendered picture.
The checks read the finished file: size, frames, black frames, loudness, true peak, pads lighting up on the beat, sound on the beat, and the loop.
"""
import json, os, subprocess, sys, math
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.normpath(os.path.join(HERE, '..', '..')); vid = sys.argv[1]; out = os.path.join(ROOT, 'out', vid); os.makedirs(out, exist_ok=True)
pic, dst, wav = os.path.join(out, 'picture.mp4'), os.path.join(out, vid + '.mp4'), os.path.join(ROOT, 'audio', vid + '.mix.wav'); chart = json.load(open(os.path.join(ROOT, 'audio', vid + '.chart.json'))); dur = chart['duration']; F = round(dur * 60); spb = 60 / chart['bpm']; LIMIT = 27.5e6
sh = lambda *c: subprocess.run([str(x) for x in c], capture_output=True, text=True)
if '--check' not in sys.argv and '--encode' not in sys.argv:
    wk = sys.argv[sys.argv.index('--workers') + 1] if '--workers' in sys.argv else '3'
    r = subprocess.run(['node', os.path.join(ROOT, 'src/render.cjs'), vid, '--video', '--fps', '60', '--w', '1080', '--gs', '.72', '--workers', wk, '-o', pic + '.new.mp4'], cwd=ROOT)
    if r.returncode: sys.exit('the picture did not render')
if os.path.exists(pic + '.new.mp4') and '--check' not in sys.argv: os.replace(pic + '.new.mp4', pic)
if '--check' not in sys.argv:
    rate = int(LIMIT * .97 * 8 / dur - 256e3); src = ['ffmpeg', '-y', '-v', 'error', '-i', pic, '-i', wav, '-map', '0:v', '-map', '1:a', '-af', f'volume=-0.4dB,apad,atrim=0:{dur:.6f}', '-c:a', 'aac', '-b:a', '256k', '-ar', 48000, '-frames:v', F, '-movflags', '+faststart', '-map_metadata', -1]
    for a, f in ((['-c:v', 'copy'], dst.replace('.mp4', '-master.mp4')), (['-c:v', 'libx264', '-profile:v', 'high', '-preset', 'faster', '-b:v', rate, '-maxrate', int(rate * 1.6), '-bufsize', rate * 2, '-pix_fmt', 'yuv420p', '-g', 120, '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'], dst)):
        r = sh(*src, *a, f)
        if r.returncode: sys.exit(r.stderr)
bad = []
def say(ok, name, v): print('PASS' if ok else 'FAIL', f'{name:<20}', v); (None if ok else bad.append(name))
v = json.loads(sh('ffprobe', '-v', 'error', '-count_packets', '-show_streams', '-show_format', '-of', 'json', dst).stdout); s = [x for x in v['streams'] if x['codec_type'] == 'video'][0]
say(s['width'] == 1080 and s['height'] == 1920 and s['r_frame_rate'] == '60/1' and int(s['nb_read_packets']) == F, 'picture', f"{s['width']}x{s['height']} {s['r_frame_rate']} {s['nb_read_packets']} frames, want {F}"); say(os.path.getsize(dst) < 28e6, 'file', f'{os.path.getsize(dst) / 1e6:.1f} MB')
e = sh('ffmpeg', '-hide_banner', '-i', dst, '-vn', '-af', 'ebur128=peak=true', '-f', 'null', '-').stderr; e = e[e.rfind('Summary'):]; I, pk = (float(e.split(k)[1].split()[0]) for k in ('I:', 'Peak:')); say(-15 < I < -12, 'loudness', f'{I} LUFS'); say(pk < -1, 'true peak', f'{pk} dBTP')
w, h = 270, 480; raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', dst, '-vf', f'scale={w}:{h}:flags=area,format=gray', '-f', 'rawvideo', '-'], capture_output=True).stdout; V = np.frombuffer(raw, np.uint8).reshape(-1, h, w); m = V.mean((1, 2)); say((m < 6).sum() == 0, 'black frames', f'{(m < 6).sum()}, darkest frame {m.min():.1f} of 255 at {m.argmin() / 60:.2f} s')
gap = {'t1': 1.62, 't2': 1.62, 't3': .86}[vid]; lanes = chart['lanes']; p = math.atan2(3.42, 10.3); f = h / 2 / math.tan(math.radians(26))
def px(x, y, z): dy, dz = y - 3.42, 6.15 - z; d = dz * math.cos(p) - dy * math.sin(p); u = dy * math.cos(p) + dz * math.sin(p); return w / 2 + f * x / d, h / 2 - f * u / d
errs = []; miss = []
for i, l in enumerate(lanes):
    X = (i - (len(lanes) - 1) / 2) * gap; x, y = px(X, .11, -.50); r = 9
    if len(lanes) > 2 and i in (0, len(lanes) - 1): x, y = px(X + math.copysign(.545, X), .02, -.1); r = 3; x = min(w - 5, max(4, x))     # yellow notes are as bright as their pad, so read the floor beside it
    y, x = int(y), int(x); q = V[:, y - 4:y + 5, x - r:x + r + 1].mean((1, 2)); d = np.diff(np.r_[q[-1], q])
    for n in [n for n in chart['notes'] if n['lane'] == l]: k = round(n['beat'] * spb * 60); j = [(k + a) % F for a in range(-4, 6)]; b = int(np.argmax(d[j])) - 4; errs.append(b); (miss.append((l, n['beat'], b, round(d[j].max(), 1))) if abs(b) > 1 or d[j].max() < 6 else None)
say(len(miss) <= .1 * len(errs), 'pads on the beat', f'{sum(abs(b) <= 1 for b in errs)} of {len(errs)} light up within 1 frame (17 ms); others: {miss[:6]}')
a = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', dst, '-ac', '1', '-ar', '44100', '-f', 'f32le', '-'], capture_output=True).stdout, np.float32).astype(float); N, H = 512, 128; X = np.abs(np.fft.rfft(np.lib.stride_tricks.sliding_window_view(np.r_[np.zeros(N), a], N)[::H] * np.hanning(N), axis=1)); fl = np.maximum(0, np.diff(np.log1p(30 * X), axis=0)).sum(1); tt = (np.arange(len(fl)) * H - N / 2 + H) / 44100; o = []
for b in sorted({n['beat'] for n in chart['notes']}): z = (tt > b * spb - .045) & (tt < b * spb + .045); o.append(tt[np.argmax(np.where(z, fl, -1))] - b * spb)
say(abs(np.median(o)) < .012 and np.mean(np.abs(o) < .02) > .9, 'sound on the beat', f'median {1e3 * np.median(o):.1f} ms, {np.mean(np.abs(o) < .02) * 100:.0f}% within 20 ms')
g = lambda k: V[k, 130:].astype(np.float32); j = np.abs(g(-1) - g(0)).mean(); n = np.median([np.abs(g(k + 1) - g(k)).mean() for k in range(0, F - 1, 12)]); say(j < 3 * n + 2, 'loop', f'last to first frame differs by {j:.1f}, a normal step is {n:.1f}')
print('ALL PASS' if not bad else 'FAILED: ' + ', '.join(bad)); sys.exit(bool(bad))
