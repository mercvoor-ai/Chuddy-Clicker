"""Mix one short: voice + music bed + sound effects.   python3 mix.py v1

Reads  audio/<id>.wav, audio/<id>.words.json, cues/<id>.json (optional)
Writes audio/<id>.mix.wav: 44.1 kHz stereo, exactly as long as the video, -14.5 LUFS, true peak under -1.4 dBTP.

Cue file: {"bed": "curious", "bed_g": 0, "sfx": [{"t": 1.23, "n": "clang", "g": 0, "rate": 1, "d": 2.0}, ...]}
  t     first sample of the sound, seconds.  n  its name.  g  dB louder or quieter than normal.
  rate  pitch and speed (1 = normal).        d  length in seconds (loops: engine, wind, crowd, fire, hum, warble).
  bed_g dB on the whole bed. "bed": "none" switches it off. "quiet": [[a, b], ...] drops the bed out between a and b seconds.
A sound that overlaps a word is held 6 dB under the voice, unless its cue sets g above 0."""
import json, os, re, subprocess, sys
from fractions import Fraction
import numpy as np
from scipy import ndimage, signal
from scipy.io import wavfile
import sfx
from sfx import SR, db

P = os.path.join(sfx.HERE, '..')
TARGET, CEIL = -14.5, -1.4        # LUFS, dBTP
BED_UNDER = 16.0                  # dB from the voice down to the ducked bed while someone speaks
DUCK, DUCK_MID = 8.0, 3.0         # dB the bed drops under words, and a little more where consonants live
UNDER = 6.0                       # dB an effect stays below a word it overlaps
# normal level of each effect against the voice, dB, taken over its loudest 100 ms (loops: overall)
LEVEL = dict(whoosh=-4, whoosh_long=-4, swish=-6, clang=3, thud=3, crash=3, spark=-5, tick=-9, pop=-6, ding=-5, riser=-3, sub=0, flyby=0, rewind=-2,
             drill=-3, slurp=-3, glass_hit=1, hydraulic=-6, creak=-6, shimmer=-7, stamp=0, buzz=-4, heartbeat=-1, camera=-4, boing=-3, splash_down=0,
             chain=-7, page=-6, engine=-11, wind=-14, crowd=-11, fire=-12, hum=-14, warble=-10)
B = 220                           # control-rate block, 5 ms


# ------------------------------------------------------------------ measuring
def kweight(x):
    """ITU-R BS.1770 weighting: what loudness meters hear."""
    k = np.tan(np.pi * 1681.9745 / SR); q = .70717524; v = 10 ** (3.99984385 / 20); w = v ** .49966677; a = 1 + k / q + k * k
    x = signal.lfilter([(v + w * k / q + k * k) / a, 2 * (k * k - v) / a, (v - w * k / q + k * k) / a], [1, 2 * (k * k - 1) / a, (1 - k / q + k * k) / a], x, axis=0)
    k = np.tan(np.pi * 38.1354709 / SR); q = .50032704; a = 1 + k / q + k * k
    return signal.lfilter([1, -2, 1], [1, 2 * (k * k - 1) / a, (1 - k / q + k * k) / a], x, axis=0)


def power(x):
    x = kweight(x); return x ** 2 if x.ndim == 1 else (x ** 2).mean(1)


def lev(p): return 10 * np.log10(np.mean(p) + 1e-12)


def measure(path):
    r = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', path, '-af', 'ebur128=peak=true:framelog=quiet', '-f', 'null', '-'], capture_output=True, text=True).stderr
    return float(re.findall(r'I:\s+(-?[\d.]+|-inf) LUFS', r)[-1]), float(re.findall(r'Peak:\s+(-?[\d.]+|-inf) dBFS', r)[-1])


# ------------------------------------------------------------------ processing
def biquad(x, f, g, q):
    a = db(g / 2); w = 2 * np.pi * f / SR; s = np.sin(w) / (2 * q); c = np.cos(w); n = 1 + s / a
    return signal.lfilter([(1 + s * a) / n, -2 * c / n, (1 - s * a) / n], [1, -2 * c / n, (1 - s / a) / n], x)


def blocks(p, win=1):
    """Block levels in dB, averaged over win blocks."""
    n = -(-len(p) // B); m = np.pad(p, (0, n * B - len(p))).reshape(n, B).mean(1)
    return 10 * np.log10(ndimage.uniform_filter1d(m, win, mode='nearest') + 1e-12)


def expand(g, n): return db(np.interp(np.arange(n), np.arange(len(g)) * B + B / 2, g))


def compress(x, ratio=2.6, attack=.004, release=.11):
    """Light levelling above the voice's own average."""
    e = blocks(x ** 2, 2); on = e > e.max() - 30; th = np.median(e[on]) - 1; over = np.maximum(0, e - th + 3); knee = np.where(over < 6, over ** 2 / 12, over - 3)
    want = -knee * (1 - 1 / ratio); g = np.empty_like(want); s = 0.0; ka, kr = np.exp(-B / SR / attack), np.exp(-B / SR / release)
    for i, w in enumerate(want): k = ka if w < s else kr; s = k * s + (1 - k) * w; g[i] = s
    return x * expand(g, len(x))


def voice_chain(x):
    x = signal.sosfilt(signal.butter(2, 85, 'highpass', fs=SR, output='sos'), x)
    return biquad(biquad(compress(x), 3300, 2.5, .8), 260, -1.2, .9)


def limit(y, ceil):
    """Look-ahead true-peak limiter."""
    pk = np.zeros(len(y))
    for c in range(y.shape[1]): u = np.abs(signal.resample_poly(y[:, c], 4, 1)); pk = np.maximum(pk, np.pad(u, (0, max(0, 4 * len(y) - len(u))))[:4 * len(y)].reshape(-1, 4).max(1))
    n = -(-len(y) // 32); p = np.pad(ndimage.maximum_filter1d(pk, 5), (0, n * 32 - len(y))).reshape(n, 32).max(1)
    want = np.minimum(1, db(ceil) / np.maximum(p, 1e-9)); g = np.empty(n); s = 1.0; k = np.exp(-32 / SR / .07)
    for i, w in enumerate(want): s = min(w, k * s + (1 - k) * 1.0); g[i] = s
    g = ndimage.uniform_filter1d(ndimage.minimum_filter1d(g, 7, mode='nearest'), 5, mode='nearest')
    return y * np.interp(np.arange(len(y)), np.arange(n) * 32 + 16, g)[:, None]


# ------------------------------------------------------------------ parts
def spans(words, n, gap):
    """Spoken stretches in samples, joining words closer than gap seconds."""
    o = []
    for w in sorted(words, key=lambda w: w[1]):
        a, b = max(0, int(w[1] * SR)), min(n, int(w[2] * SR))
        if b <= a: continue
        if o and a - o[-1][1] < gap * SR: o[-1][1] = max(b, o[-1][1])
        else: o.append([a, b])
    return o


def ramp(n, sp, before, after, hold=.0):
    """0 to 1 curve that is 1 inside every span, with smooth cosine sides."""
    y = np.zeros(n); t = np.arange(n) / SR
    for a, b in sp:
        a, b = a / SR, b / SR + hold; i, j = max(0, int((a - before) * SR)), min(n, int((b + after) * SR) + 1); q = t[i:j]
        u = np.clip(np.minimum((q - a + before) / before, (b + after - q) / after), 0, 1); y[i:j] = np.maximum(y[i:j], .5 - .5 * np.cos(np.pi * u))
    return y


def get_bed(name, seconds, n, notes):
    if str(name).lower() in ('none', 'off'): return np.zeros((n, 2))
    if name not in sfx.BEDS:
        f = next((f for f in (f'{sfx.OUT}/bed_{name}.wav', f'{sfx.OUT}/{name}.wav') if name and os.path.exists(f)), None)
        if f:                                                  # a bed someone dropped in as a file: loop it, and blend the end into the start
            sr, x = wavfile.read(f); x = x.astype(float) / 32768; x = np.stack([x, x], 1) if x.ndim == 1 else x[:, :2]; x = np.tile(x, (n // len(x) + 2, 1)); k = int(.25 * SR)
            y = x[:n].copy(); u = np.linspace(0, 1, k)[:, None]; pre = x[:k][::-1]; y[-k:] = y[-k:] * (1 - u) + pre * u; return y
        notes.append(f'bed "{name}" is unknown, used sunny_drive' if name else 'no bed named, used sunny_drive'); name = 'sunny_drive'
    y = sfx.make_bed(name, seconds)[:n]; return np.pad(y, ((0, n - len(y)), (0, 0)))


def get_sfx(name):
    f = f'{sfx.OUT}/{name}.wav'
    if not os.path.exists(f): sfx.save(f, sfx.make(name))
    return wavfile.read(f)[1].astype(float) / 32768


def num(c, k, d):
    try: return float(c.get(k, d))
    except (TypeError, ValueError): return d


def main(vid):
    J = json.load(open(f'{P}/audio/{vid}.words.json')); words = J['words']; seconds = float(J['duration']); n = int(round(seconds * SR)); notes = []
    sr, v = wavfile.read(f'{P}/audio/{vid}.wav'); v = v.astype(float) / (32768 if v.dtype == np.int16 else 1); v = v if v.ndim == 1 else v.mean(1)
    if sr != SR: v = signal.resample_poly(v, *Fraction(SR, sr).as_integer_ratio())
    v = np.pad(voice_chain(v), (0, max(0, n - len(v))))[:n]
    try: cues = json.load(open(f'{P}/cues/{vid}.json'))
    except FileNotFoundError: cues = {}; notes.append('no cue file: bed only')
    except ValueError as e: cues = {}; notes.append(f'cue file is broken ({e}): bed only')
    if isinstance(cues, list): cues = {'sfx': cues}

    said = np.zeros(n, bool)
    for a, b in spans(words, n, 0): said[a:b] = True
    if not said.any(): said[:] = True
    pv = power(v); V = lev(pv[said])

    # bed: ducked under the words, a bit deeper in the band the consonants need
    bed = get_bed(cues.get('bed'), seconds, n, notes); d = ramp(n, spans(words, n, .3), .13, .38, .03)
    for q in cues.get('quiet', []) or []:
        try: bed = bed * (1 - ramp(n, [[int(float(q[0]) * SR), int(float(q[1]) * SR)]], .05, .05))[:, None]
        except (TypeError, ValueError, IndexError): notes.append(f'bad "quiet" entry {q}')
    mid = signal.sosfiltfilt(signal.butter(1, [1000, 4500], 'bandpass', fs=SR, output='sos'), bed, axis=0)
    bed = (bed - mid * (1 - db(-DUCK_MID * d))[:, None]) * db(-DUCK * d)[:, None]
    if np.abs(bed).max() > 0: bed *= db(V - BED_UNDER - lev(power(bed)[said]) + num(cues, 'bed_g', 0))

    # effects: two buses, one that gives way to the voice and one for cues that asked to be loud
    soft, loud, used, unknown = np.zeros(n), np.zeros(n), 0, []
    for c in cues.get('sfx', []) or []:
        name = c.get('n') if isinstance(c, dict) else None
        if name not in sfx.SFX: unknown.append(f'{name}@{c.get("t") if isinstance(c, dict) else c}'); continue
        t = num(c, 't', -1); g = num(c, 'g', 0); rate = min(4, max(.25, num(c, 'rate', 1))); x = get_sfx(name)
        if t >= seconds or t < -.5: notes.append(f'{name}@{t} is outside the film, skipped'); continue
        if abs(rate - 1) > .005: x = signal.resample_poly(np.pad(x, (0, 64)), *Fraction(1 / rate).limit_denominator(60).as_integer_ratio())
        loop = name in sfx.LOOPS; dur = num(c, 'd', 2.0 if loop else 0)
        if loop:
            m = max(int(.1 * SR), int(dur * SR)); x = np.tile(x, m // len(x) + 1)[:m]; a, b = int(min(.06, dur / 4) * SR), int(min(.3, dur / 3) * SR)
            x[:a] *= np.sin(np.linspace(0, np.pi / 2, a)); x[-b:] *= np.cos(np.linspace(0, np.pi / 2, b))
        elif 0 < dur * SR < len(x): x = x[:int(dur * SR)].copy(); b = min(len(x), int(.04 * SR)); x[-b:] *= np.linspace(1, 0, b)
        p = power(np.pad(x, (0, 2205))); now = lev(p) if loop else blocks(p, 20).max()
        x = x * db(V + LEVEL.get(name, -4) + g - now); i = int(round(t * SR)); x = x[max(0, -i):]; i = max(0, i); k = min(len(x), n - i)
        if k < len(x): e = min(k, int(.03 * SR)); x = x[:k].copy(); x[-e:] *= np.linspace(1, 0, e)
        (loud if g > 0 else soft)[i:i + k] += x[:k]; used += 1
    talk = ramp(n, spans(words, n, .12), .03, .06); nb = -(-n // B); lim = np.full(nb, 99.0)
    for a, b in spans(words, n, 0): lim[a // B:b // B + 1] = np.minimum(lim[a // B:b // B + 1], lev(pv[a:b]) - UNDER - .3)
    gaps = lim > 90; tb = talk[np.minimum(np.arange(nb) * B + B // 2, n - 1)]
    if (~gaps).any(): lim[gaps] = np.interp(np.flatnonzero(gaps), np.flatnonzero(~gaps), lim[~gaps])
    if soft.any():
        cut = np.minimum(0, lim - blocks(power(soft), 6)) * tb; cut = ndimage.uniform_filter1d(ndimage.minimum_filter1d(cut, 7, mode='nearest'), 7, mode='nearest')
        soft = soft * expand(cut, n)
    hit = blocks(power(soft + loud), 4); dip = np.clip((hit - V + 4) / 6, 0, 1) * 5; s = 0.0      # the bed steps back for big hits
    for i in range(nb): s = max(dip[i], s * np.exp(-B / SR / .22)); dip[i] = s
    bed = bed * expand(-ndimage.uniform_filter1d(dip, 3), n)[:, None]

    y = np.stack([v + soft + loud] * 2, 1) + bed; e = int(.0015 * SR); y[:e] *= np.linspace(0, 1, e)[:, None]; y[-e:] *= np.linspace(1, 0, e)[:, None]
    out = f'{P}/audio/{vid}.mix.wav'; tmp = f'{P}/audio/.{vid}.{os.getpid()}.tmp.wav'; g = TARGET + .691 - 10 * np.log10(2 * (kweight(y) ** 2).mean()) - 1; ceil = CEIL; best = None
    try:
        for _ in range(9):
            wavfile.write(tmp, SR, np.round(np.clip(limit(y * db(g), ceil), -1, 1) * 32767).astype(np.int16)); I, tp = measure(tmp)
            if abs(I - TARGET) <= .1 and tp <= CEIL + .05: break
            g += np.clip(TARGET - I, -6, 6); ceil -= max(0, tp - CEIL)
        os.replace(tmp, out)
    finally:
        if os.path.exists(tmp): os.remove(tmp)
    under = lambda x: V - lev(power(x)[said]) if np.abs(x).max() > 0 else float('inf')
    print(f'{vid}: {n / SR:.3f} s  loudness {I:.1f} LUFS  true peak {tp:.1f} dBTP  voice over bed while speaking {under(bed):.1f} dB  bed {cues.get("bed")}  effects {used}')
    if unknown: print('  unknown sounds, skipped:', ', '.join(unknown))
    for q in notes: print('  note:', q)
    if abs(I - TARGET) > .5 or tp > -1: print('  WARNING: outside the loudness or peak target')


if __name__ == '__main__':
    if len(sys.argv) < 2: sys.exit(__doc__)
    for vid in sys.argv[1:]: main(vid)
