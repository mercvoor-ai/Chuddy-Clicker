"""Check the two finished files of a film and print PASS or FAIL with the measured number.
    python3 src/qa.py v1            checks out/v1/clean.mp4 + out/v1/captioned.mp4, sheet in previews/v1-qa.jpg
Exit code 0 when every check passes. Pictures are measured on clean.mp4, captions on the difference of the two files.
"""
import json, os, re, subprocess, sys, tempfile
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.normpath(os.path.join(HERE, '..')); bad = []


def say(ok, name, value, want=''):
    print(f'{"PASS" if ok else "FAIL"}  {name:<22} {value}' + (f'   (want {want})' if want else ''), flush=True)
    if not ok: bad.append(name)


def sh(*c): return subprocess.run([str(x) for x in c], capture_output=True, text=True)


def probe(f):
    d = json.loads(sh('ffprobe', '-v', 'error', '-count_packets', '-show_streams', '-show_format', '-of', 'json', f).stdout); v = [s for s in d['streams'] if s['codec_type'] == 'video'][0]; a = ([s for s in d['streams'] if s['codec_type'] == 'audio'] or [None])[0]
    return v, a, d['format']


def faststart(f):
    """True when the index (moov) sits before the picture data (mdat)."""
    with open(f, 'rb') as h:
        pos, size = 0, os.path.getsize(f)
        while pos < size:
            h.seek(pos); b = h.read(16); n = int.from_bytes(b[:4], 'big'); kind = b[4:8]
            if n == 1: n = int.from_bytes(b[8:16], 'big')
            if kind in (b'moov', b'mdat'): return kind == b'moov'
            pos += max(8, n)
    return False


def frames(f, w, h, pix='gray', extra=''):
    """Every frame at a small size, one after the other."""
    n = w * h * (3 if pix == 'rgb24' else 1); p = subprocess.Popen(['ffmpeg', '-v', 'error', '-i', f, '-vf', f'{extra}scale={w}:{h}:flags=area,format={pix}', '-f', 'rawvideo', '-'], stdout=subprocess.PIPE)
    while True:
        b = p.stdout.read(n)
        if len(b) < n: break
        yield np.frombuffer(b, np.uint8).reshape((h, w, 3) if pix == 'rgb24' else (h, w))
    p.wait()


def ssim(a, b):
    from scipy.ndimage import uniform_filter as u
    a, b = a.astype(float), b.astype(float); ma, mb = u(a, 7), u(b, 7); va, vb = u(a * a, 7) - ma ** 2, u(b * b, 7) - mb ** 2; cv = u(a * b, 7) - ma * mb
    return float((((2 * ma * mb + 6.5) * (2 * cv + 58.5)) / ((ma ** 2 + mb ** 2 + 6.5) * (va + vb + 58.5))).mean())


def flashes(y, fps=30, step=.10):
    """Most hard flashes in any one second. One flash = the whole picture gets brighter AND darker again (or the reverse),
    each way by 10% of full scale or more within a quarter of a second. A single cut from dark to bright is half a flash."""
    piv, d, lo, hi = [0], 0, 0, 0                          # piv = turning points; lo, hi = the running low and high
    for i in range(1, len(y)):
        if d <= 0 and y[i] < y[lo]: lo = i
        if d >= 0 and y[i] > y[hi]: hi = i
        if d <= 0 and y[i] - y[lo] >= step: piv.append(lo); d, hi = 1, i
        elif d >= 0 and y[hi] - y[i] >= step: piv.append(hi); d, lo = -1, i
    piv.append(hi if d > 0 else lo); hard = []; k = round(fps / 4)
    for a, b in zip(piv, piv[1:]):                         # each leg between two turning points: how fast is its fastest part?
        jump = [(abs(y[min(b, i + k)] - y[i]), i) for i in range(a, b)]
        if jump and max(jump)[0] >= step: hard.append(max(jump)[1])
    count = lambda t: sum(1 for u in hard if t <= u < t + fps); at = max(hard, key=count) if hard else 0
    return (count(at) / 2 if hard else 0), len(hard), at / fps


def main(vid):
    out = os.path.join(ROOT, 'out', vid); clean, cap = os.path.join(out, 'clean.mp4'), os.path.join(out, 'captioned.mp4')
    words = lambda i: os.path.join(ROOT, 'audio', i + '.words.json'); want = json.load(open(words(vid) if os.path.exists(words(vid)) else words(vid.rsplit('-', 1)[0])))['duration']      # v1-kittest uses the words of v1
    for f in (clean, cap):
        if not os.path.exists(f): raise SystemExit(f'FAIL  {f} is missing, run build.py first')
    print(f'--- {vid}')
    for f in (clean, cap):                                   # container, codecs, length
        n = os.path.basename(f)[:-4]; r = sh('ffmpeg', '-v', 'error', '-xerror', '-i', f, '-f', 'null', '-'); say(r.returncode == 0 and not r.stderr.strip(), f'{n} decodes', 'no errors' if not r.stderr.strip() else r.stderr.strip()[:200])
        v, a, fm = probe(f); num, den = map(int, v['r_frame_rate'].split('/')); fps = num / den; mb = int(fm['size']) / 1e6
        say((v['width'], v['height'], fps) == (1080, 1920, 30), f'{n} size', f'{v["width"]}x{v["height"]} at {fps:g} fps', '1080x1920 at 30')
        tags = [v.get('color_space'), v.get('color_primaries'), v.get('color_transfer')]; say(v['codec_name'] == 'h264' and v['profile'] == 'High' and v['pix_fmt'] == 'yuv420p' and tags == ['bt709'] * 3, f'{n} video', f'{v["codec_name"]} {v["profile"]} {v["pix_fmt"]} {"/".join(map(str, tags))}')
        say(bool(a) and a['codec_name'] == 'aac' and a['sample_rate'] == '44100' and a['channels'] == 2, f'{n} audio', f'{a["codec_name"]} {a["sample_rate"]} Hz {a["channels"]} ch {int(a["bit_rate"]) / 1000:.0f}k' if a else 'none', 'aac 44100 stereo')
        say(mb < 28 and faststart(f), f'{n} file', f'{mb:.1f} MB, {"faststart" if faststart(f) else "NO faststart"}', 'under 28 MB')
        dv, da = float(v['duration']), float(a['duration']) if a else 0; say(abs(dv - want) < .04 and abs(da - dv) < .04, f'{n} length', f'picture {dv:.3f} s, sound {da:.3f} s', f'{want:.3f} s')
    r = sh('ffmpeg', '-hide_banner', '-nostats', '-i', cap, '-vn', '-af', 'ebur128=peak=true', '-f', 'null', '-').stderr; s = r[r.rfind('Summary:'):]; I = float(re.search(r'I:\s+(-?[\d.]+|-inf)', s)[1]); TP = float(re.search(r'Peak:\s+(-?[\d.]+|-inf)', s)[1]); LRA = float(re.search(r'LRA:\s+(-?[\d.]+)', s)[1])
    say(-16 <= I <= -12, 'loudness', f'{I:.1f} LUFS, range {LRA:.1f} LU', '-16 to -12'); say(TP <= -.9, 'true peak', f'{TP:.1f} dBTP', '-0.9 or lower')

    r = sh('ffmpeg', '-hide_banner', '-nostats', '-i', clean, '-an', '-vf', 'scale=360:-2,blackdetect=d=0.06:pix_th=0.08:pic_th=0.97,freezedetect=n=-62dB:d=0.4', '-f', 'null', '-').stderr
    bl = re.findall(r'black_start:([\d.]+) black_end:([\d.]+)', r); say(not bl, 'black stretches', ', '.join(f'{float(a):.2f}-{float(b):.2f} s' for a, b in bl) or 'none')
    fs = [float(x) for x in re.findall(r'freeze_start: ([\d.]+)', r)]; fd = [float(x) for x in re.findall(r'freeze_duration: ([\d.]+)', r)]; fd += [want - fs[-1]] * (len(fs) - len(fd)) if fs else []
    say(not fs, 'frozen stretches', ', '.join(f'{a:.2f} s for {b:.2f} s' for a, b in zip(fs, fd)) or 'none', 'none of 0.4 s or more')
    small = list(frames(clean, 180, 320)); y = np.array([f.mean() / 255 for f in small]); n, total, at = flashes(y); say(n <= 3, 'flashes', f'{n:g} in the worst second' + (f' (from {at:.2f} s), {total} hard brightness turns in all' if total else ''), '3 or fewer')
    first, last = small[0], small[-1]; near = ssim(small[0], small[1]); s = ssim(first, last); d = float(np.abs(first.astype(float) - last).mean() / 2.55); say(s >= .55, 'loop, last to first', f'similarity {s:.2f} (two neighbouring frames: {near:.2f}), mean difference {d:.1f}%', '0.55 or higher')

    c = json.load(open(os.path.join(out, 'captions.json'))); caps = c['captions']; W, H = 540, 960; box = [W, H, 0, 0]; missing = []; k = 0; extra = []
    mids = {min(len(small) - 1, int(round((q['start'] + min(q['end'], q['start'] + .9)) / 2 * 30))): q for q in caps}
    for i, (a, b) in enumerate(zip(frames(clean, W, H), frames(cap, W, H))):
        diff = np.abs(a.astype(int) - b) > 45; on = diff.sum() > 60; t = i / 30; should = any(q['start'] + .02 <= t < q['end'] - .02 for q in caps); near = any(q['start'] - .05 <= t < q['end'] + .05 for q in caps)
        if on: solid = diff & (diff.sum(1, keepdims=True) >= 4) & (diff.sum(0, keepdims=True) >= 3); ys, xs = np.where(solid if solid.any() else diff); box = [min(box[0], xs.min()), min(box[1], ys.min()), max(box[2], xs.max()), max(box[3], ys.max())]
        if on and not near: extra.append(round(t, 2))
        if should and not on: missing.append(round(t, 2))
    x0, y0, x1, y1 = [int(v * 2) for v in box]; word = c['style'].get('mode') == 'word'; lo, hi = (1360, 1595) if word else (1410, 1550); say(x0 >= 60 and x1 <= 1020 and y0 >= lo and y1 <= hi, 'caption area', f'x {x0} to {x1}, y {y0} to {y1}', f'x 60-1020, y {lo}-{hi}')
    say(not missing and not extra, 'captions on screen', f'{len(caps)} captions, ' + (f'missing at {missing[:6]}, unexpected at {extra[:6]}' if missing or extra else 'all there when they should be'))
    short = min(q['end'] - q['start'] for q in caps); wide = max(q['w'] for q in caps); least = .12 if word else .349; say(short >= least and wide <= 900, 'caption lines', f'shortest {short:.2f} s, widest {wide} px', f'{least:.2f} s or longer, 900 px or less')

    os.makedirs(os.path.join(ROOT, 'previews'), exist_ok=True); sheet = os.path.join(ROOT, 'previews', f'{vid}-qa.jpg'); n = len(small)
    with tempfile.TemporaryDirectory() as tmp:
        want_i = sorted({0, n - 1, *range(0, n, 30)}); sel = '+'.join(f'eq(n,{i})' for i in want_i); sh('ffmpeg', '-v', 'error', '-i', cap, '-vf', f"select='{sel}',scale=270:480", '-fps_mode', 'passthrough', '-q:v', 2, os.path.join(tmp, 'r%03d.jpg')); names = []
        for j, i in enumerate(want_i):
            src = os.path.join(tmp, f'r{j + 1:03d}.jpg'); dst = os.path.join(tmp, f'{j:03d}_{i / 30:.2f}.jpg')
            if os.path.exists(src): os.rename(src, dst); names.append(dst)
        r = sh(sys.executable, os.path.join(HERE, 'sheet.py'), sheet, 7, *names)
    print(f'      sheet: {os.path.relpath(sheet, ROOT)}' if r.returncode == 0 else 'sheet failed: ' + r.stderr[-200:]); print(f'RESULT {vid}: ' + ('ALL PASS' if not bad else f'{len(bad)} FAIL: ' + ', '.join(bad))); return 1 if bad else 0


if __name__ == '__main__':
    if len(sys.argv) < 2: raise SystemExit(__doc__)
    raise SystemExit(main(sys.argv[1]))
