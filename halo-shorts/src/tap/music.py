"""Original music for the tap reels. Every playable note in the chart makes its own sound, so the picture and the beat cannot drift apart.
    python3 src/tap/music.py t1      writes audio/t1.mix.wav, audio/t1.words.json (duration only) and audio/t1.chart.json
Everything is written onto a circular buffer (tails wrap round to the start), so the track loops without a seam.
BPM is chosen so that a beat is a whole number of frames at 60 fps.
"""
import json, os, subprocess, sys
import numpy as np
from scipy.signal import butter, sosfilt
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.normpath(os.path.join(HERE, '..', '..')); SR = 44100
rnd = np.random.default_rng(7)
T = lambda d: np.arange(int(d * SR)) / SR
bp = lambda x, a, b, o=2: sosfilt(butter(o, [a, b], 'band', fs=SR, output='sos'), x)
hp = lambda x, a, o=2: sosfilt(butter(o, a, 'high', fs=SR, output='sos'), x)
lp = lambda x, a, o=2: sosfilt(butter(o, a, 'low', fs=SR, output='sos'), x)
hz = lambda n: 440 * 2 ** ((n - 69) / 12)
fade = lambda x, a=.002, r=.01: x * np.minimum(1, np.minimum(np.arange(len(x)) / (a * SR), (len(x) - np.arange(len(x))) / (r * SR)))

# ---- drums
def kick(p=48, d=.42, click=.5): t = T(d); f = p + 150 * np.exp(-t * 34); x = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 7.5); return fade(np.tanh(2.1 * x) + click * hp(rnd.normal(size=len(t)), 2500) * np.exp(-t * 320) * .5)
def clap(): t = T(.34); n = bp(rnd.normal(size=len(t)), 900, 3600); e = sum(np.where(t >= o, np.exp(-(t - o) * 170), 0) for o in (0, .010, .021)) + np.where(t >= .03, np.exp(-(t - .03) * 17), 0) * .75; return fade(1.5 * n * e)
def snare(): t = T(.26); return fade(.75 * np.sin(2 * np.pi * (185 * t + 1.6 * (1 - np.exp(-t * 40)))) * np.exp(-t * 22) + .8 * hp(rnd.normal(size=len(t)), 1600) * np.exp(-t * 19))
def hat(d=.05): t = T(max(.06, d * 3)); return fade(hp(rnd.normal(size=len(t)), 7600, 4) * np.exp(-t / d * 1.4), .001)
def shaker(): t = T(.11); return fade(bp(rnd.normal(size=len(t)), 5000, 11000) * np.sin(np.pi * np.clip(t / .11, 0, 1)) ** 2)
def crash(): t = T(2.2); return fade(hp(rnd.normal(size=len(t)), 4200) * np.exp(-t * 2.1), .001, .3)
def drum(f, d=.4, snap=.4): t = T(d); w = f * (1 + .55 * np.exp(-t * 46)); return fade(np.tanh(1.5 * np.sin(2 * np.pi * np.cumsum(w) / SR) * np.exp(-t * 9)) + .3 * np.sin(2 * np.pi * np.cumsum(w * 1.59) / SR) * np.exp(-t * 20) + snap * bp(rnd.normal(size=len(t)), 1200, 5200) * np.exp(-t * 90))
def boom(): t = T(1.9); return fade(np.tanh(1.8 * np.sin(2 * np.pi * np.cumsum(34 + 70 * np.exp(-t * 9)) / SR) * np.exp(-t * 2.1)), .001, .4)
def riser(d):
    t = T(d); n = rnd.normal(size=len(t)); k = t / d; out = np.zeros(len(t)); m = 14                       # noise swept upward through 14 bands
    for i in range(m): c = 300 * (9000 / 300) ** (i / (m - 1)); out += bp(n, c * .8, min(c * 1.25, 20000)) * np.exp(-((k * (m - 1) - i) / 1.5) ** 2)
    return fade(out * k ** 1.6 + .12 * k ** 2 * np.sin(2 * np.pi * np.cumsum(220 * 2 ** (2 * k)) / SR), .05, .01)

# ---- tones, all additive so nothing aliases
def pluck(n, d=.5, bright=9, decay=6.0):
    t = T(d); f = hz(n); x = np.zeros(len(t))
    for h in range(1, 28):
        if f * h > 15000: break
        x += np.sin(2 * np.pi * f * h * t * (1 + .00004 * h * h) + h) / h * np.exp(-t * (decay + h * bright * .55))
    return fade(x)
def mallet(n, d=.7): t = T(d); f = hz(n); return fade(np.sin(2 * np.pi * f * t) * np.exp(-t * 6) + .42 * np.sin(2 * np.pi * f * 3.93 * t) * np.exp(-t * 17) + .16 * np.sin(2 * np.pi * f * 9.1 * t) * np.exp(-t * 42))
def bell(n, d=1.3): t = T(d); f = hz(n); return fade(np.sin(2 * np.pi * f * t + 1.9 * np.exp(-t * 5) * np.sin(2 * np.pi * f * 2.004 * t)) * np.exp(-t * 3.4) + .3 * np.sin(2 * np.pi * f * 3.01 * t) * np.exp(-t * 8))
def saw(f, d, cut, ph=0): t = T(d); hs = np.arange(1, max(2, int(min(cut * 2.4, 15000) / f)) + 1); return sum(np.sin(2 * np.pi * f * h * t + ph * h) / h / np.sqrt(1 + (f * h / cut) ** 4) for h in hs)
def chord(ns, d, cut=3200, wide=.007):
    L, R = np.zeros(int(d * SR)), np.zeros(int(d * SR))
    for n in ns:
        for j, c in enumerate((-1, -.45, 0, .5, 1)):
            x = saw(hz(n) * (1 + wide * c), d, cut, rnd.uniform(0, 6.28)); L += x * (1 - .38 * c); R += x * (1 + .38 * c)
    return np.array([fade(L, .004, .03), fade(R, .004, .03)]) / len(ns) / 3
def bass(n, d, cut=700, drive=2.2): x = saw(hz(n), d, cut) + .8 * np.sin(2 * np.pi * hz(n) * T(d)); return fade(np.tanh(drive * x * .55), .004, .025)
def growl(n, d, rate, cut=1400):                                      # wobble: two brightnesses of the same note swapped in time
    t = T(d); a, b = saw(hz(n), d, 260), saw(hz(n), d, cut) + .4 * saw(hz(n) * 1.006, d, cut); k = .5 - .5 * np.cos(2 * np.pi * rate * t); return fade(np.tanh(1.6 * (a * (1 - k) + b * k) + .5 * np.sin(2 * np.pi * hz(n) * t)), .004, .03)

class Track:
    def __init__(s, bpm, beats): s.b = 60 / bpm; s.beats = beats; s.N = int(round(s.b * beats * SR)); s.dry = np.zeros((2, s.N)); s.duck = np.zeros((2, s.N)); s.send = np.zeros((2, s.N)); s.side = np.ones(s.N)
    def put(s, beat, x, g=1., pan=0., rev=0., duck=False):
        x = np.asarray(x); x = np.array([x * (1 - max(0, pan)), x * (1 + min(0, pan))]) if x.ndim == 1 else x
        i = (int(round(beat * s.b * SR)) + np.arange(x.shape[1])) % s.N; bus = s.duck if duck else s.dry
        for c in (0, 1): np.add.at(bus[c], i, x[c] * g); (np.add.at(s.send[c], i, x[c] * g * rev) if rev else None)
    def pump(s, beat, depth=.8, rel=.30):
        n = int(rel * SR); k = np.arange(n) / n; i = (int(round(beat * s.b * SR)) + np.arange(n)) % s.N; s.side[i] = np.minimum(s.side[i], 1 - depth * (1 - k) ** 1.6)
    def mute(s, a, b):                                                # hard silence just before the drop, tails included
        i, j = int(a * s.b * SR), int(b * s.b * SR); e = np.ones(s.N); r = int(.012 * SR); e[i:j] = 0; e[i - r:i] = np.linspace(1, 0, r); s.gate = e
    def finish(s, path, lufs=-13.2):
        n = int(1.5 * SR); t = np.arange(n) / SR; wet = np.zeros((2, s.N))
        for c in (0, 1): ir = lp(hp(rnd.normal(size=n), 260), 7200) * np.exp(-t * 4.2) * np.minimum(1, t / .012); ir /= np.sqrt((ir ** 2).sum()); p = np.zeros(s.N); p[:n] = ir; wet[c] = np.fft.irfft(np.fft.rfft(s.send[c]) * np.fft.rfft(p), s.N)
        x = s.dry + s.duck * s.side + wet * (.35 + .65 * s.side); x *= getattr(s, 'gate', 1)
        F = np.fft.rfft(x, axis=1); f = np.fft.rfftfreq(s.N, 1 / SR); F *= (f / 28) ** 4 / (1 + (f / 28) ** 4); x = np.fft.irfft(F, s.N, axis=1)      # circular low cut: no seam
        x /= np.percentile(np.abs(x), 99.7); x = np.tanh(1.05 * x)
        from scipy.io import wavfile
        def loud(y):
            wavfile.write(path, SR, (np.clip(y, -1, 1) * 32767).astype(np.int16).T); e = subprocess.run(['ffmpeg', '-hide_banner', '-i', path, '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True).stderr
            v = e[e.rfind('Summary'):]; g = lambda k: float(v.split(k)[1].split()[0]); return g('I:'), g('Peak:')
        g = .8
        for _ in range(5):
            y = np.tanh(x * g / .84) * .84; I, pk = loud(y)
            if abs(I - lufs) < .25: break
            g *= 10 ** ((lufs - I) / 20)
        return I, pk

LANES = {'t1': ['L', 'R'], 't2': ['L', 'R'], 't3': ['LF', 'LH', 'RH', 'RF']}
def parse(rows):
    """'beat:lanes' or 'beat:lanes>length' for a hold; lanes joined with +"""
    out = []
    for w in ' '.join(rows).split():
        b, l = w.split(':'); l, h = (l.split('>') + ['0'])[:2]
        for x in l.split('+'): out.append({'beat': float(b), 'lane': x, 'hold': float(h)})
    return sorted(out, key=lambda n: (n['beat'], n['lane']))

def t1():                                                             # night race, 120 BPM, A minor
    ch = parse(['2:L 3:R', '4:L 5:R 6:L 7:R', '8:L 9:R 10:L 10.5:L 11:R', '12:L>1.5 14:R>1.5', '16:L 17:R 18:L 18.5:R 19:L', '20:L+R>2.75',
                '24:L+R 25:R 26:L 26.5:L 27:R', '28:L 29:R 29.5:R 30:L 31:R 31.5:L', '32:L+R 33:R 33.5:L 34:R 35:L 35.5:R', '36:L>2.5 37:R 38:R 39:R 39.5:R',
                '40:L 40.5:R 41:L 41.5:R 42:L 42.5:R 43:L+R', '44:L+R 45:L+R>1.5']); s = Track(120, 48); prog = [(57, [57, 60, 64, 69]), (53, [57, 60, 65, 69]), (48, [55, 60, 64, 67]), (55, [55, 59, 62, 67])]
    mel = [76, None, 74, 76, None, 72, 74, 69, 77, None, 76, 77, None, 72, 76, 74, 79, None, 76, 79, None, 74, 76, 72, 74, None, 71, 74, None, 79, 76, 74]
    for bar in range(12):
        root, notes = prog[bar % 4]; b0 = bar * 4; drop = bar >= 6; build = bar in (4, 5)
        for q in range(4):
            if not build: s.put(b0 + q, kick(click=.35), .72 if drop else .5); s.pump(b0 + q, .82 if drop else .6)
            if not (bar == 5 and q == 3): s.put(b0 + q + .5, hat(.055), .22 if drop else .14, .2)
            for e in (.25, .75):
                if drop: s.put(b0 + q + e, hat(.02), .10, -.3)
        if drop:
            s.put(b0, chord(notes, 4 * s.b, 4200), .55, rev=.18, duck=True)
            for e in range(8): s.put(b0 + e * .5, bass(root - 24 + (12 if e % 2 else 0), .45 * s.b, 900), .5, duck=True)
        else: s.put(b0, chord(notes, 4 * s.b, 700 + (900 * (bar - 3) if build else 0)), .42, rev=.25, duck=True); s.put(b0, bass(root - 24, 3.8 * s.b, 240, 1.4), .34, duck=True)
        for e in range(8):
            m = mel[(bar % 4) * 8 + e]
            if m and (drop or bar in (2, 3)): x = pluck(m, .5, 5, 5); s.put(b0 + e * .5, x, .24 if drop else .15, .25 if e % 2 else -.25, .5, True); s.put(b0 + e * .5 + .75, x, .07, -.5 if e % 2 else .5, .4, True)
    for i in range(12): s.put(16 + i * .5, snare(), .10 + .018 * i, rev=.2)
    for i in range(4): s.put(22 + i * .25, snare(), .34 + .04 * i, rev=.2)
    s.put(16, riser(7 * s.b), .62, rev=.2); s.mute(23, 24)
    for b in (0, 24, 32, 40): s.put(b, crash(), .30 if b else .16, rev=.3)
    s.put(24, boom(), .8)
    def play(n):
        root = prog[int(n['beat'] // 4) % 4][0]
        if n['hold']: x = growl(root - 12 + (0 if n['lane'] == 'L' else 7), n['hold'] * s.b, 2 / s.b); s.put(n['beat'], x, .42, -.35 if n['lane'] == 'L' else .35, .12)
        elif n['lane'] == 'L': s.put(n['beat'], kick(54, .3, .9), .85); s.put(n['beat'], drum(92, .3, .5), .35, -.3, .1)
        else: s.put(n['beat'], clap(), .78, .25, .22); s.put(n['beat'], snare(), .30, .15, .1)
    return s, ch, play

def t2():                                                             # golden temple, 112.5 BPM, D harmonic minor, hand drums
    ch = parse(['2:L 3:R', '4:L 5:R 6:L 6.5:L 7:R', '8:L 8.5:R 9:L 10:L 10.5:R 11:L', '12:L+R 13:L+R 14:R>1.5', '16:L 16.5:L 17:R 18:L 18.5:L 19:R', '20:L 20.5:R 21:L 21.5:R 22:L+R>.9',
                '24:L+R 24.75:L 25.5:R 26:L 27:R', '28:L+R 28.75:L 29.5:R 30:L 30.5:R 31:L', '32:L+R 32.75:R 33.5:L 34:R 35:L 35.5:L', '36:R>2.5 37:L 38:L 39:L 39.5:R',
                '40:L 40.5:L 41:R 41.5:R 42:L 42.5:L 43:R 43.5:R', '44:L+R 44.5:L+R 45:L+R>1.5']); s = Track(112.5, 48); prog = [(50, [50, 57, 62, 65]), (46, [50, 58, 62, 65]), (43, [50, 55, 58, 62]), (45, [49, 52, 57, 61])]
    mel = [74, 77, None, 81, 79, None, 77, 74, 74, 77, None, 82, 81, None, 77, 74, 79, None, 77, 74, 82, 81, 79, None, 76, 73, None, 76, 79, 77, 76, 73]
    for bar in range(12):
        root, notes = prog[bar % 4]; b0 = bar * 4; drop = bar >= 6; build = bar == 5
        for q in range(4):
            if not build and (drop or q in (0, 2)): s.put(b0 + q, kick(46, .4, .2), .62 if drop else .46); s.pump(b0 + q, .7)
            for e in (0, .25, .5, .75): s.put(b0 + q + e, shaker(), (.20 if e == .5 else .10) * (1.3 if drop else .8), .35 if e in (.25, .75) else -.2)
        if drop:
            for e in (0, .75, 1.5, 2.5, 3.25): s.put(b0 + e, bass(root - 12, .55 * s.b, 520, 2.0), .52, duck=True)
        else: s.put(b0, bass(root - 12, 3.7 * s.b, 220, 1.3), .36, duck=True)
        s.put(b0, chord(notes, 4 * s.b, 1500 if drop else 620, .005), .34 if drop else .30, rev=.4, duck=True)
        for e in range(8):
            m = mel[(bar % 4) * 8 + e]
            if m and not build: x = mallet(m); s.put(b0 + e * .5, x, .34 if drop else .22, .3 if e % 2 else -.3, .55); s.put(b0 + e * .5 + .75, x, .09, -.5 if e % 2 else .5, .5)
            if m and drop and e % 2 == 0: s.put(b0 + e * .5, pluck(m - 12, .4, 7, 6), .13, 0, .3, True)
    for i in range(6): s.put(20 + i * .5, drum(120 + 14 * i, .3), .30 + .03 * i, rev=.3)
    s.put(18, riser(5 * s.b), .55, rev=.3); s.mute(23, 24)
    for b in (0, 24, 32, 40): s.put(b, crash(), .26 if b else .14, rev=.4)
    s.put(24, boom(), .85); s.put(24, bell(50, 2.2), .3, rev=.6)
    def play(n):
        root = prog[int(n['beat'] // 4) % 4][0]
        if n['hold']: d = n['hold'] * s.b; k = int(round(d / (s.b / 4))); [s.put(n['beat'] + i * .25, drum(150 if n['lane'] == 'L' else 215, .2, .5), .34 + .03 * i, -.3 if n['lane'] == 'L' else .3, .2) for i in range(k)]; s.put(n['beat'], chord([root + 12, root + 19], d, 2400), .4, rev=.3)
        elif n['lane'] == 'L': s.put(n['beat'], drum(98, .5, .55), .95, -.25, .2)
        else: s.put(n['beat'], drum(196, .36, .9), .80, .25, .25); s.put(n['beat'], clap(), .22, .2, .2)
    return s, ch, play

def t3():                                                             # ice cave, 128.57 BPM, E minor, four limbs
    ch = parse(['2:LF 3:RF', '4:LF 5:LH 6:RF 7:RH', '8:LF 9:LH 9.5:RH 10:RF 11:LH 11.5:RH', '12:LF>1.5 13:RH 14:RF>1.5 15:LH', '16:LF 17:LH+RH 18:RF 19:LH+RH', '20:LH+RH>2.75',
                '24:LF+RF 25:LH+RH 26:LF 26.5:RF 27:LH+RH', '28:LF 28.5:LH 29:RF 29.5:RH 30:LF 30.5:LH 31:RF 31.5:RH', '32:LF+RF 33:LH 33.5:RH 34:LF+RF 35:RH 35.5:LH', '36:LF>2.5 37:LH 37.5:RH 38:LH 39:RF 39.5:RH',
                '40:LF 40.5:LH 41:RH 41.5:RF 42:RF 42.5:RH 43:LH 43.5:LF', '44:LF+LH+RH+RF 45:LF+LH+RH+RF>1.5']); s = Track(60 * 60 / 28, 48); prog = [(52, [52, 59, 64, 67]), (48, [52, 55, 60, 67]), (55, [50, 55, 59, 67]), (50, [50, 57, 62, 66])]
    mel = [79, 76, 83, 79, 76, 83, 81, 78, 79, 76, 84, 79, 76, 84, 83, 79, 79, 74, 83, 79, 74, 83, 86, 83, 78, 74, 81, 78, 74, 81, 83, 81]
    for bar in range(12):
        root, notes = prog[bar % 4]; b0 = bar * 4; drop = bar >= 6; build = bar in (4, 5)
        for q in range(4):
            if not build: s.put(b0 + q, kick(47, .4, .3), .66 if drop else .42); s.pump(b0 + q, .82 if drop else .5)
            if drop: s.put(b0 + q + .5, hat(.07), .20, .15); s.put(b0 + q + .25, hat(.02), .09, -.35); s.put(b0 + q + .75, hat(.02), .09, .35)
        if drop:
            s.put(b0, chord(notes, 4 * s.b, 5200, .009), .55, rev=.25, duck=True)
            for e in range(8): s.put(b0 + e * .5, bass(root - 24 + (12 if e in (3, 6) else 0), .42 * s.b, 800), .5, duck=True)
        else: s.put(b0, chord(notes, 4 * s.b, 900 + (1200 * (bar - 3) if build else 0), .009), .40, rev=.5, duck=True); s.put(b0, bass(root - 24, 3.8 * s.b, 240, 1.3), .32, duck=True)
        for e in range(8):
            m = mel[(bar % 4) * 8 + e]; g = .20 if drop else .13
            if not (bar == 5 and e >= 6): s.put(b0 + e * .5, bell(m, .8), g, .4 if e % 2 else -.4, .6, drop); s.put(b0 + e * .5 + .75, bell(m, .5), g * .35, -.6 if e % 2 else .6, .5, drop)
    for i in range(12): s.put(16 + i * .5, snare(), .09 + .02 * i, rev=.3)
    for i in range(4): s.put(22 + i * .25, snare(), .32 + .05 * i, rev=.3)
    s.put(16, riser(7 * s.b), .6, rev=.3); s.mute(23, 24)
    for b in (0, 24, 32, 40): s.put(b, crash(), .30 if b else .15, rev=.4)
    s.put(24, boom(), .85)
    def play(n):
        b = n['beat']; root, notes = prog[int(b // 4) % 4]; l = n['lane']
        if n['hold']: s.put(b, chord([{'LF': root - 12, 'LH': root + 7, 'RH': root + 12, 'RF': root - 5}[l]], n['hold'] * s.b, 2600, .01), .42, 0, .25)
        elif l == 'LF': s.put(b, kick(52, .32, .9), .85)
        elif l == 'RF': s.put(b, drum(118, .32, .7), .72, .3, .15)
        elif l == 'LH': s.put(b, clap(), .60, -.35, .25)
        else: s.put(b, snare(), .55, .35, .25)
    return s, ch, play

if __name__ == '__main__':
    vid = sys.argv[1]; s, ch, play = {'t1': t1, 't2': t2, 't3': t3}[vid]()
    for n in ch: play(n)
    os.makedirs(os.path.join(ROOT, 'audio'), exist_ok=True); wav = os.path.join(ROOT, 'audio', vid + '.mix.wav'); I, pk = s.finish(wav); dur = s.N / SR
    json.dump({'duration': dur, 'words': []}, open(os.path.join(ROOT, 'audio', vid + '.words.json'), 'w'))
    json.dump({'bpm': 60 / s.b, 'beats': s.beats, 'duration': dur, 'drop': 24, 'lanes': LANES[vid], 'notes': ch}, open(os.path.join(ROOT, 'audio', vid + '.chart.json'), 'w'))
    last = {}
    for n in ch:                                                      # one limb can never be asked for two things at once
        if n['lane'] in last and n['beat'] < last[n['lane']] + .4: print('TOO TIGHT', n)
        last[n['lane']] = n['beat'] + n['hold']
    print(f'{vid}: {60 / s.b:.2f} BPM, {dur:.3f} s, {dur * 60:.2f} frames, {len(ch)} notes, {I} LUFS, true peak {pk} dBTP')
