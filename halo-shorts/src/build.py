"""Turn a film into the two files that get delivered.
    python3 src/build.py v1                    sound, picture, captions -> out/v1/clean.mp4 and out/v1/captioned.mp4
    python3 src/build.py v1 --skip-picture     reuse out/v1/picture.mp4 (new captions or new sound only)
    python3 src/build.py v1 --preview          360 px wide with captions and sound -> previews/v1-preview.mp4
Options: --w 1080   --workers 2   --film kittest (another film's picture with v1's sound, goes to out/v1-kittest)   --from 3 --to 6 (preview only)
         --no-mix (plain voice)   --gs 1 (3D at full size)   --qa (run qa.py at the end)
"""
import argparse, json, os, subprocess, sys, time

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.normpath(os.path.join(HERE, '..'))
FONTS = os.path.join(ROOT, 'assets', 'fonts'); LIMIT = 27.5e6                       # bytes; both files must stay under 28 MB
TAGS = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv']
T0 = time.time()


def step(name, t, note=''): print(f'[{time.time() - T0:6.1f} s] {name:<9} {time.time() - t:6.1f} s  {note}', flush=True)


def run(cmd, quiet=True, **kw):
    r = subprocess.run([str(c) for c in cmd], capture_output=quiet, text=True, **kw)
    if r.returncode: raise SystemExit(f'FAILED: {" ".join(str(c) for c in cmd[:6])} ...\n{((r.stderr or "") + (r.stdout or ""))[-1800:]}')
    return r.stdout


def probe(f, what='format=duration'): return subprocess.run(['ffprobe', '-v', 'error', '-show_entries', what, '-of', 'csv=p=0', f], capture_output=True, text=True).stdout.strip()
def mb(f): return os.path.getsize(f) / 1e6


def sound(vid, plain):
    """mix.py writes audio/<id>.mix.wav. Without it (or if it fails) the plain voice is used, and that is said out loud."""
    t = time.time(); voice = os.path.join(ROOT, 'audio', vid + '.wav'); mix = os.path.join(ROOT, 'audio', vid + '.mix.wav'); src = os.path.join(HERE, 'mix.py')
    if plain or not os.path.exists(src): step('sound', t, 'PLAIN VOICE ONLY' + ('' if plain else ' (src/mix.py does not exist yet)')); return voice
    before = os.path.getmtime(mix) if os.path.exists(mix) else 0
    r = subprocess.run([sys.executable, src, vid], capture_output=True, text=True, cwd=ROOT)
    if r.returncode or not os.path.exists(mix) or os.path.getmtime(mix) <= before:
        step('sound', t, 'PLAIN VOICE ONLY, mix.py did not write audio/%s.mix.wav: %s' % (vid, (r.stderr or r.stdout).strip()[-400:])); return voice
    step('sound', t, f'audio/{vid}.mix.wav, {float(probe(mix)):.2f} s'); return mix


def encode(src, wav, dst, frames, vf=None, copy=False, crf=18, small=False):
    """Picture + sound, exactly `frames` long. Falls back to a fixed bit rate when the file would be too big."""
    dur = frames / 30; a = ['-map', '0:v:0', '-map', '1:a:0', '-af', f'volume=-0.4dB,aresample=44100,apad,atrim=0:{dur:.6f}', '-c:a', 'aac', '-b:a', '192k', '-ar', 44100, '-ac', 2]
    tail = ['-frames:v', frames, '-t', f'{dur:.6f}', '-movflags', '+faststart', '-map_metadata', -1]; base = ['ffmpeg', '-y', '-v', 'error', '-i', src, '-i', wav]; tmp = dst + '.tmp.mp4'
    x264 = ['-c:v', 'libx264', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-preset', 'veryfast' if small else 'medium', '-r', 30, '-g', 60, *TAGS]; f = ['-vf', vf] if vf else []
    if copy: run([*base, *a, '-c:v', 'copy', *tail, tmp]); how = 'picture copied'
    if not copy or os.path.getsize(tmp) > LIMIT:
        heavy = not small and os.path.getsize(src) > 4 * LIMIT           # lots of grain: crf would never fit, so save that pass
        if not heavy: run([*base, *f, *a, *x264, '-crf', crf, *tail, tmp]); how = f'crf {crf}'
        if heavy or os.path.getsize(tmp) > LIMIT:
            rate = int(LIMIT * .955 * 8 / dur - 200e3); log = dst + '.2pass'; how = f'2 passes at {rate / 1e6:.1f} Mbit/s'
            run(['ffmpeg', '-y', '-v', 'error', '-i', src, *f, '-an', *x264, '-b:v', rate, '-pass', 1, '-passlogfile', log, '-frames:v', frames, '-f', 'null', '-'])
            run([*base, *f, *a, *x264, '-b:v', rate, '-maxrate', int(rate * 1.6), '-bufsize', rate * 2, '-pass', 2, '-passlogfile', log, *tail, tmp])
            for e in ('-0.log', '-0.log.mbtree'):
                if os.path.exists(log + e): os.remove(log + e)
    os.replace(tmp, dst); return how


def burn(ass_file, w=1080):
    """Captions are drawn in RGB, so their yellow is the exact yellow, then the picture goes back to bt709."""
    esc = lambda p: p.replace('\\', '/').replace(':', '\\:').replace("'", "\\'")
    return f"scale=in_color_matrix=bt709:in_range=tv,format=gbrp,ass='{esc(ass_file)}':fontsdir='{esc(FONTS)}',scale=out_color_matrix=bt709:out_range=tv,format=yuv420p"


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); p.add_argument('id')
    p.add_argument('--w', type=int); p.add_argument('--workers', type=int, default=2); p.add_argument('--film', default=''); p.add_argument('--gs', default='')
    for f in ('skip-picture', 'preview', 'no-mix', 'qa'): p.add_argument('--' + f, action='store_true')
    p.add_argument('--from', dest='a', type=float, default=0); p.add_argument('--to', dest='b', type=float); o = p.parse_args(); vid = o.id
    words = os.path.join(ROOT, 'audio', vid + '.words.json')
    if not os.path.exists(words): raise SystemExit(f'no {words}')
    tag = vid + ('-' + o.film if o.film else ''); out = os.path.join(ROOT, 'out', tag); os.makedirs(out, exist_ok=True); dur = json.load(open(words))['duration']; w = o.w or (360 if o.preview else 1080)

    wav = sound(vid, o.no_mix)
    pic = os.path.join(out, 'preview-picture.mp4' if o.preview else 'picture.mp4'); t = time.time()
    if o.skip_picture and os.path.exists(pic): step('picture', t, f'reused {os.path.relpath(pic, ROOT)}, {mb(pic):.1f} MB')
    else:
        cmd = ['node', os.path.join(HERE, 'render.cjs'), vid, '--video', '--w', w, '--workers', o.workers, '-o', pic + '.new.mp4']
        if o.film: cmd += ['--film', o.film]
        if o.gs: cmd += ['--gs', o.gs]
        if o.preview and (o.a or o.b): cmd += ['--from', o.a, '--to', o.b or dur]
        r = subprocess.Popen([str(c) for c in cmd], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, cwd=ROOT); tail = []
        for ln in r.stdout: tail.append(ln.rstrip()); print('   ', ln.rstrip()[:300], flush=True)
        if r.wait() or not os.path.exists(pic + '.new.mp4'): raise SystemExit('FAILED: the picture did not render\n' + '\n'.join(tail[-8:]))
        os.replace(pic + '.new.mp4', pic); step('picture', t, f'{mb(pic):.1f} MB, {w} px wide')
    frames = int(probe(pic, 'stream=nb_frames').split('\n')[0].strip(',')); want = round(dur * 30)
    if frames != want and not (o.preview and (o.a or o.b)): print(f'    note: picture has {frames} frames, the words file says {want}')

    t = time.time(); import captions; caps, st, _ = captions.write(vid, out); ass = os.path.join(out, 'captions.ass'); step('captions', t, f'{len(caps)} lines, {st["font"]} {st["size"]} px')
    if o.preview:
        t = time.time(); dst = os.path.join(ROOT, 'previews', tag + '-preview.mp4'); vf = burn(ass)
        if o.a:                                                         # part of a film: shift the clock so captions and sound still match
            vf = f'setpts=PTS+{o.a}/TB,{vf},setpts=PTS-{o.a}/TB'; cut = os.path.join(out, 'preview-cut.wav'); run(['ffmpeg', '-y', '-v', 'error', '-ss', o.a, '-i', wav, cut]); wav = cut
        encode(pic, wav, dst, frames, vf, crf=23, small=True); step('preview', t, f'{os.path.relpath(dst, ROOT)}, {mb(dst):.1f} MB'); return
    t = time.time(); clean = os.path.join(out, 'clean.mp4'); how = encode(pic, wav, clean, frames, copy=True); step('clean', t, f'{mb(clean):.1f} MB, {how}')
    t = time.time(); cap = os.path.join(out, 'captioned.mp4'); how = encode(pic, wav, cap, frames, burn(ass)); step('captioned', t, f'{mb(cap):.1f} MB, {how}')
    print(f'done in {time.time() - T0:.0f} s: {os.path.relpath(clean, ROOT)}  {os.path.relpath(cap, ROOT)}  {os.path.relpath(out, ROOT)}/captions.srt', flush=True)
    if o.qa: raise SystemExit(subprocess.run([sys.executable, os.path.join(HERE, 'qa.py'), tag]).returncode)


if __name__ == '__main__': main()
