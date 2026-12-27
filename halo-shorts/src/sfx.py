"""Every sound of the shorts, made in code (numpy + scipy). The one real recording is audio/raw/crash.mp3, used for `crash`.

python3 sfx.py            write every one-shot, loop and a preview of every music bed to ../audio/sfx/
python3 sfx.py clang pop  only these

One-shots and loops are 44.1 kHz mono, peak -3 dBFS. A cue's `t` is the first sample of the file, so a hit lands on its frame.
make_bed(name, seconds) returns a stereo music loop that is exactly `seconds` long: the tempo moves a few per cent so that
whole bars fit, and every tail wraps round, so the last bar runs into the first one."""
import os, subprocess, sys, zlib
from functools import lru_cache
import numpy as np
from scipy import signal
from scipy.io import wavfile

SR = 44100
TAU = 2 * np.pi
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'audio', 'sfx')
RAW = os.path.join(HERE, '..', 'audio', 'raw')


# ------------------------------------------------------------------ tools
def T(d): return np.arange(int(round(d * SR))) / SR
def seed(name): return np.random.default_rng(zlib.crc32(name.encode()))
def _sos(kind, f, o): return signal.butter(o, f, kind, fs=SR, output='sos')
def lp(x, f, o=2): return signal.sosfilt(_sos('lowpass', f, o), x, axis=0)
def hp(x, f, o=2): return signal.sosfilt(_sos('highpass', f, o), x, axis=0)
def bp(x, a, b, o=2): return signal.sosfilt(_sos('bandpass', [a, b], o), x, axis=0)
def dec(t, tau): return np.exp(-np.maximum(t, 0) / tau) * (t >= 0)
def lin(t, *p): return np.interp(t, [a for a, _ in p], [b for _, b in p])
def geo(t, *p): return np.exp(np.interp(t, [a for a, _ in p], np.log([b for _, b in p])))
def osc(f): return TAU * np.cumsum(f) / SR
def hz(m): return 440 * 2 ** ((m - 69) / 12)
def db(g): return 10 ** (g / 20)


def modes(t, f, a, tau, r, det=0.0):
    """A struck object: damped partials. det > 0 doubles each partial slightly off pitch, which gives the beating of real metal."""
    y = np.zeros(len(t))
    for fi, ai, ti in zip(f, a, np.broadcast_to(tau, len(f))):
        for s in ((-1, 1) if det else (0,)):
            y += ai * dec(t, ti) * np.sin(TAU * fi * (1 + s * det * r.uniform(.5, 1)) * t + r.uniform(0, .6)) * (.6 if det else 1)
    return y


def put(buf, x, at, g=1.0):
    i = int(round(at * SR)); n = min(len(x), len(buf) - i)
    if n > 0: buf[i:i + n] += x[:n] * g


def shape(x, gain, n=1024, hop=128):
    """Time-varying filter: gain(freq, time) painted on the short-time spectrum."""
    f, tt, Z = signal.stft(x, SR, nperseg=n, noverlap=n - hop)
    _, y = signal.istft(Z * gain(np.maximum(f, 10)[:, None], tt[None, :]), SR, nperseg=n, noverlap=n - hop)
    return np.pad(y, (0, max(0, len(x) - len(y))))[:len(x)]


def air(t, fc, w, r):
    """Noise in a band w octaves wide that follows the pitch curve fc(t)."""
    def g(f, tt):
        c = np.interp(tt, t, fc); return np.exp(-.5 * (np.log2(f / c) / w) ** 2) / np.sqrt(c / 1000)
    return shape(r.standard_normal(len(t)), g)


def room(x, r, d=.3, wet=.2, lo=250, hi=6500, pre=.004):
    t = T(d * 1.6); ir = bp(r.standard_normal(len(t)), lo, hi) * dec(t, d / 3); ir[:int(pre * SR)] = 0
    y = signal.fftconvolve(x, ir / np.sqrt((ir ** 2).sum()))[:len(x)]
    return x + wet * y


def finish(x, peak=-3.0, fin=.0006, fout=.02, floor=28):
    x = hp(np.asarray(x, float), floor)
    a, b = max(2, int(fin * SR)), int(fout * SR)
    x[:a] *= np.linspace(0, 1, a); x[-b:] *= np.cos(np.linspace(0, np.pi / 2, b)) ** 2; x[-1] = 0
    return x / np.abs(x).max() * db(peak)


def cnoise(n, gain, r):
    """Noise that is perfectly periodic over n samples, coloured by gain(freq)."""
    y = np.fft.irfft(np.fft.rfft(r.standard_normal(n)) * gain(np.maximum(np.fft.rfftfreq(n, 1 / SR), 1)), n)
    return y / y.std()


def band(lo, hi, o=4): return lambda f: 1 / np.sqrt((1 + (lo / f) ** o) * (1 + (f / hi) ** o))


def cadd(buf, x, at, g=1.0):
    """Add x to a loop, wrapping round the end."""
    n = len(buf); i = int(round(at * SR)) % n; x = x * g
    while len(x):
        k = min(len(x), n - i); buf[i:i + k] += x[:k]; x = x[k:]; i = 0


# ------------------------------------------------------------------ one-shots
def whoosh(r):
    t = T(.6); fc = geo(t, (0, 350), (.2, 2300), (.32, 1900), (.6, 420))
    e = lin(t, (0, 0), (.05, .28), (.2, 1), (.3, .72), (.6, 0)) ** 1.3
    y = air(t, fc, .55, r) + .55 * air(t, fc * .38, .5, r) + .22 * air(t, fc * 2.4, .5, r)
    return finish(np.tanh(1.1 * y * e), fin=.004, fout=.06)


def whoosh_long(r):
    t = T(1.3); fc = geo(t, (0, 220), (.5, 1500), (.7, 1250), (1.3, 260))
    e = lin(t, (0, 0), (.15, .22), (.5, 1), (.72, .7), (1.3, 0)) ** 1.4
    y = air(t, fc, .5, r) + .8 * air(t, fc * .4, .5, r) + .2 * air(t, fc * 2.8, .5, r)
    y *= 1 + .18 * np.sin(TAU * 9 * t)
    return finish(np.tanh(1.1 * y * e), fin=.006, fout=.1)


def swish(r):
    t = T(.3); fc = geo(t, (0, 1300), (.1, 4600), (.3, 1900))
    e = lin(t, (0, 0), (.09, 1), (.15, .6), (.3, 0)) ** 1.5
    return finish((air(t, fc, .42, r) + .3 * air(t, fc * .45, .5, r)) * e, fin=.004, fout=.04)


def clang(r):
    t = T(1.15); n = r.standard_normal(len(t))
    thump = np.tanh(2.6 * np.sin(osc(74 + 150 * dec(t, .016))) * dec(t, .075))
    rubber = bp(n, 170, 850) * dec(t, .032) * 1.3
    f = np.array([411, 663, 1133, 1377, 1871, 2221, 2766, 3671, 4397, 5469, 6890])
    a = np.array([.75, .5, 1.0, .5, .55, .8, .45, .55, .3, .3, .16])
    ring = modes(t, f, a, .30 / (1 + f / 2300), r, det=.0045)
    click = hp(n, 2600) * dec(t, .0022) * 1.1
    return finish(np.tanh(1.05 * room(.95 * thump + rubber + .52 * ring + click, r, .5, .3)), fout=.15)


def thud(r):
    t = T(1.0); n = r.standard_normal(len(t))
    body = np.tanh(2.4 * np.sin(osc(52 + 120 * dec(t, .03))) * dec(t, .15))
    f = np.array([121, 168, 229, 296, 371, 468, 590, 761, 1010, 1330])
    plate = modes(t, f, [.7, .8, 1, .9, .8, .7, .55, .45, .3, .22], .17 / (1 + f / 500), r, det=.006)
    slap = bp(n, 260, 2100) * dec(t, .02) * 1.5
    y = body + .5 * plate + slap
    for i in range(11):                                        # loose parts and suspension settle after the drop
        q = T(.09); at = .05 + .34 * r.random() ** 1.3; fk = r.uniform(700, 3300)
        put(y, modes(q, [fk, fk * 1.62, fk * 2.41], [1, .6, .35], r.uniform(.007, .02), r), at, .26 * np.exp(-at / .16))
    return finish(np.tanh(room(y, r, .4, .22)), fout=.12)


def crash(r):
    p = subprocess.run(['ffmpeg', '-v', 'error', '-i', f'{RAW}/crash.mp3', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-'], capture_output=True, check=True).stdout
    x = np.frombuffer(p, np.float32).astype(float); e = np.sqrt(np.convolve(x ** 2, np.ones(441) / 441, 'same'))
    a = max(0, int(np.argmax(e > .3 * e.max()) - .004 * SR)); y = x[a:a + int(2.6 * SR)].copy(); t = np.arange(len(y)) / SR
    return finish(np.tanh(1.3 * y / np.abs(y).max()) * lin(t, (0, 1), (1.3, .9), (2.6, 0)), fin=.002, fout=.3)


def spark(r):
    t = T(.75); y = np.zeros(len(t))
    for i in range(150):
        at = .6 * r.random() ** 1.9; q = T(.03); f = r.uniform(2300, 7600)
        put(y, np.sin(TAU * f * q * (1 - 2.2 * q)) * dec(q, r.uniform(.0015, .007)), at, r.uniform(.2, 1) * np.exp(-at / .28))
    zap = bp(r.standard_normal(len(t)), 1500, 6500) * dec(t, .012) * 1.2
    fizz = bp(r.standard_normal(len(t)), 3200, 9000) * dec(t, .16) * .3
    return finish(np.tanh(1.2 * (y + zap + fizz)), fout=.08)


def tick(r):
    t = T(.09)
    return finish(modes(t, [1180, 2050, 3340, 4900], [.8, 1, .6, .3], [.013, .009, .006, .004], r) + hp(r.standard_normal(len(t)), 3000) * dec(t, .0012) * .5, fin=.0002)


def pop(r):
    t = T(.13); f = 330 + 720 * (1 - np.exp(-t / .022))
    return finish((np.sin(osc(f)) + .25 * np.sin(2 * osc(f))) * np.minimum(1, t / .002) * dec(t, .026) + bp(r.standard_normal(len(t)), 900, 4000) * dec(t, .002) * .35)


def ding(r):
    t = T(1.3); f = 1318.5 * np.array([.5, 1, 2.0, 2.76, 4.07, 5.43])
    y = modes(t, f, [.22, 1, .45, .3, .2, .1], [.4, .36, .24, .16, .09, .05], r, det=.0012)
    return finish(room(y + hp(r.standard_normal(len(t)), 4000) * dec(t, .0015) * .4, r, .6, .15), fout=.25)


def riser(r):
    t = T(1.5); u = t / 1.5; f = geo(t, (0, 170), (1.5, 700)); y = np.zeros(len(t))
    for k, c in ((1, 1), (1.006, 1), (.994, 1), (1.5, .6), (2.004, .5)):
        ph = osc(f * k); y += c * sum(np.sin(h * ph + h) / h * (1 / np.sqrt(1 + (h * f * k / (500 + 5200 * u ** 1.6)) ** 6)) for h in range(1, 13))
    n = air(t, geo(t, (0, 500), (1.5, 6200)), .55, r) * 1.5
    pulse = .55 + .45 * np.sin(osc(geo(t, (0, 6), (1.5, 26)))) ** 2
    return finish(np.tanh(.8 * (y * .5 * pulse + n) * (.05 + u ** 2.1)), fin=.02, fout=.018)


def sub(r):
    t = T(1.2); ph = osc(40 + 75 * dec(t, .09)); s = np.sin(ph) * dec(t, .34)
    y = np.tanh(3.2 * s) + .35 * np.sin(2 * ph) * dec(t, .22) + .3 * np.sin(3 * ph + .4) * dec(t, .17) + .22 * np.sin(5 * ph) * dec(t, .11)
    return finish(y + bp(r.standard_normal(len(t)), 300, 2500) * dec(t, .006) * .7, fout=.25)


def v6(ph, r, top=66):
    """Engine note from its crank-cycle phase: a V6 fires 6 times a cycle, so orders 6, 12, 18 lead, 3 and 9 growl underneath."""
    y = 0
    for k in range(1, top):
        a = (1.0 if k % 6 == 0 else .5 if k % 3 == 0 else .13) * (k / 6) ** -.85 if k >= 6 else (.55 if k == 3 else .16)
        y = y + a * np.sin(k * ph + r.uniform(0, TAU))
    return y


def flyby(r):
    t = T(1.75); t0 = .6; v, c, d = 84, 343, 8.0; x = v * (t - t0); R = np.hypot(x, d)
    dop = 1 / (1 + v * x / (R * c)); near = d / R
    e = v6(osc(97 * dop), r); e = shape(np.tanh(.9 * e), lambda f, tt: 1 / np.sqrt(1 + (f / (1300 + 8500 * np.interp(tt, t, near ** .7))) ** 4))
    turbo = np.sin(osc(3300 * dop)) * .12 * near
    wind = air(t, 1500 * dop ** 2.4, .9, r) * near ** 1.25 * 1.1
    y = (e * near ** .62 + turbo + wind) * lin(t, (0, 0), (.09, 1), (1.3, 1), (1.75, 0))
    return finish(np.tanh(1.4 * y / np.abs(y).max()), fin=.02, fout=.2)


def rewind(r):
    d = 1.15; t = T(d); sp = lin(t, (0, .25), (.16, 1), (.9, 1.12), (1.03, .8), (d, .12))
    y = np.zeros(len(t)); at = 0.0
    while at < d - .03:                                        # sped-up reversed chatter: every syllable swells, then stops dead
        s = np.interp(at, t, sp); L = r.uniform(.028, .062) / max(s, .3); q = T(L); u = q / L
        f0 = r.uniform(520, 980) * s; ph = osc(f0 * (1 + r.uniform(-.25, .25) * u)); f1, f2 = r.uniform(1300, 2600) * s, r.uniform(2900, 5200) * s
        g = sum(np.sin(h * ph) * (np.exp(-((h * f0 - f1) / 520) ** 2) + .7 * np.exp(-((h * f0 - f2) / 800) ** 2) + .08) for h in range(1, 11))
        put(y, g * u ** 1.4 * np.minimum(1, (1 - u) / .06), at, r.uniform(.55, 1)); at += L * r.uniform(.8, 1.15)
    ph = osc(2350 * sp * (1 + .05 * np.sin(TAU * 13 * t) + .02 * np.sin(TAU * 37 * t)))
    squeal = (np.sin(ph) + .3 * np.sin(2 * ph)) * .42
    hiss = air(t, 4200 * sp + 300, .6, r) * .4 * (1 + .5 * np.sin(TAU * 27 * t))
    y = (y + squeal + hiss) * lin(t, (0, 0), (.03, .8), (.12, 1), (1.04, 1), (1.12, 0), (d, 0)); q = T(.12)
    clunk = modes(q, [240, 520, 1350, 2600], [1, .8, .5, .3], [.02, .015, .008, .005], r)
    put(y, clunk, 0, .8); put(y, clunk, 1.03, 1.3)
    return finish(np.tanh(y))


def drill(r):
    y = np.zeros(int(1.02 * SR))
    for s, L in ((0, .34), (.44, .42)):                        # two bursts of an air wrench
        t = T(L + .08); on = lin(t, (0, 0), (.012, 1), (L - .02, 1), (L + .03, 0)); k = lin(t, (0, .45), (.07, 1), (L, 1.04), (L + .08, .5))
        ph = osc(415 * k); whine = sum(np.sin(h * ph + h) / h ** .8 for h in range(1, 13)) * .42
        b = np.zeros(len(t)); p = .012
        while p < L:
            q = T(.03); fk = 1.0 + .05 * r.uniform(-1, 1)
            put(b, modes(q, np.array([640, 1510, 2480, 3900, 5600]) * fk, [.7, 1, .9, .6, .4], [.009, .007, .005, .004, .003], r), p, r.uniform(.75, 1)); p += 1 / 47 * r.uniform(.93, 1.07)
        hiss = bp(r.standard_normal(len(t)), 2500, 9000) * .3
        put(y, (whine + 1.25 * b + hiss) * on, s)
    return finish(np.tanh(.95 * room(y, r, .25, .15)), fout=.05)


def slurp(r):
    d = .95; t = T(d); e = lin(t, (0, 0), (.05, .8), (.55, 1), (.82, .8), (d, 0)); am = np.zeros(len(t)); at = 0.0; y = np.zeros(len(t))
    while at < d - .02:                                        # air pulling liquid up a straw: ragged gulps with little bubbles
        L = r.uniform(.022, .06); q = T(L); put(am, np.sin(np.pi * q / L) ** .7, at, r.uniform(.45, 1))
        u = at / d; f = r.uniform(420, 900) * (1 + .9 * u); w = T(.045)
        put(y, np.sin(osc(f * (1 + 9 * w))) * dec(w, .012) * np.minimum(1, w / .002), at + r.uniform(0, .015), r.uniform(.3, .9)); at += L * r.uniform(.62, 1)
    n = air(t, geo(t, (0, 750), (.6, 1500), (d, 2500)), .38, r) + .5 * air(t, geo(t, (0, 2300), (d, 4600)), .3, r)
    return finish(np.tanh((1.3 * n * am + .8 * y) * e), fin=.004, fout=.05)


def glass_hit(r):
    t = T(.55); n = r.standard_normal(len(t)); wob = 1 + .035 * np.sin(TAU * 21 * t) * dec(t, .12)
    f = [172, 268, 397, 566, 803, 1190, 1720]; y = np.zeros(len(t))
    for fi, ai, ti in zip(f, [1, .95, .85, .6, .45, .3, .16], [.085, .075, .06, .045, .03, .018, .01]): y += ai * np.sin(osc(fi * wob) + .3) * dec(t, ti)
    y = np.tanh(1.3 * (y + np.sin(osc(80 + 90 * dec(t, .02))) * dec(t, .06))) + bp(n, 500, 3200) * dec(t, .0045) * .9
    return finish(room(y, r, .2, .14), fout=.08)


def hydraulic(r):
    d = 2.1; t = T(d); u = t / d; e = lin(t, (0, 0), (.05, 1), (1.85, 1), (d, 0))
    pump = osc(geo(t, (0, 88), (d, 128))); p = sum(np.sin(h * pump + h * h) * (1 if h in (2, 4, 7) else .45) / h ** .5 for h in range(1, 15)) * .22
    p *= 1 + .35 * np.sin(osc(geo(t, (0, 11), (d, 17))))
    hiss = bp(r.standard_normal(len(t)), 2300, 7500) * (.75 * dec(t, .13) + .24 + .12 * u)
    g = geo(t, (0, 190), (.8, 235), (1.5, 330), (d, 405)) * (1 + .018 * np.interp(t, np.linspace(0, d, 40), r.uniform(-1, 1, 40)))
    ph = osc(g); rough = .72 + .28 * np.sin(osc(g / 5.02))
    groan = sum(np.sin(h * ph + 1.3 * h) * c for h, c in ((1, 1), (2, .8), (3, .55), (4.02, .4), (5.1, .3), (7.03, .2))) * rough * (.15 + .85 * u ** 1.3)
    return finish(np.tanh(.95 * room((p + hiss + .62 * groan) * e, r, .3, .15)), fin=.004, fout=.12)


def creak(r):
    d = .95; t = T(d); y = np.zeros(len(t)); at = .01; q = T(.05); k = np.linspace(0, d, 9); w = r.uniform(.7, 1.35, 9)
    while at < d - .06:                                        # stick-slip: a run of tiny releases, each ringing the metal
        m = np.interp(at, k, w); put(y, modes(q, np.array([370, 640, 1090, 1720, 2650, 3700]) * (.92 + .16 * m), [.7, 1, .9, .7, .4, .25], [.014, .012, .009, .007, .005, .003], r), at, r.uniform(.6, 1))
        at += .0125 / m * r.uniform(.86, 1.14)
    return finish(np.tanh(room(y * lin(t, (0, 0), (.12, .7), (.5, 1), (.75, .65), (d, 0)), r, .35, .25)), fout=.08)


def shimmer(r):
    d = 1.9; t = T(d); y = np.zeros(len(t)); e = lin(t, (0, 0), (.35, 1), (.7, .8), (d, 0)) ** 1.5
    for i, m in enumerate([76, 80, 83, 87, 90, 92, 95, 99, 102]):
        for s in (-1, 1):
            f = hz(m) * (1 + s * .0035) * (1 - .02 * t / d); a = .55 + .45 * np.sin(TAU * r.uniform(2.2, 6.5) * t + r.uniform(0, TAU))
            y += np.sin(osc(f) + r.uniform(0, TAU)) * a / (1 + i * .22)
    b = air(t, geo(t, (0, 1700), (.6, 4300), (d, 2300)), .5, r)
    return finish(room((y * .3 + b * .8) * e, r, 1.1, .8, 500, 9000), fin=.01, fout=.3)


def stamp(r):
    t = T(.34); n = r.standard_normal(len(t))
    y = np.tanh(2 * np.sin(osc(95 + 130 * dec(t, .012))) * dec(t, .04)) + bp(n, 350, 3200) * dec(t, .011) * 1.9
    y += modes(t, [187, 312, 455, 690, 1040], [.9, .9, .7, .5, .3], [.045, .035, .028, .018, .01], r) * .7
    q = T(.05); put(y, modes(q, [1450, 2300, 3300], [1, .6, .4], [.006, .004, .003], r), .085, .22)      # the handle springs back up
    return finish(np.tanh(room(y, r, .2, .16)), fout=.06)


def buzz(r):
    t = T(.55); y = 0
    for f, c in ((146.8, 1), (155.6, .9), (293, .35)): y = y + c * signal.square(TAU * f * t, .42)
    y = lp(y, 3600, 4) * (1 + .15 * np.sin(TAU * 60 * t))
    return finish(np.tanh(1.2 * y * lin(t, (0, 0), (.004, 1), (.5, .92), (.55, 0))), fout=.02)


def heartbeat(r):
    y = np.zeros(int(.95 * SR))
    for at, f, g in ((0, 58, 1), (.27, 70, .8)):
        t = T(.3); s = np.sin(osc(f + 62 * dec(t, .02))) * dec(t, .07)
        put(y, np.tanh(3 * s) + .55 * np.sin(osc(3 * (f + 30 * dec(t, .03)))) * dec(t, .045) + bp(r.standard_normal(len(t)), 180, 900) * dec(t, .014) * .7, at, g)
    return finish(y, fout=.1)


def camera(r):
    y = np.zeros(int(.3 * SR)); q = T(.07)
    for at, g, k in ((0, .8, 1), (.012, .5, 1.3), (.078, 1, .86), (.09, .55, 1.15), (.108, .3, 1.5)):
        put(y, modes(q, np.array([780, 1650, 2900, 4300, 6100]) * k, [.6, 1, .8, .5, .3], [.008, .006, .004, .003, .002], r) + bp(r.standard_normal(len(q)), 1500, 8000) * dec(q, .003) * 1.2, at, g)
    t = T(.1); put(y, bp(r.standard_normal(len(t)), 1800, 5000) * np.sin(np.pi * t / .1) ** 2 * .22, .1)
    return finish(np.tanh(room(y, r, .12, .12)), fout=.04)


def boing(r):
    d = .95; t = T(d); w = osc(geo(t, (0, 9.5), (d, 15))); a = dec(t, .33)
    f = (165 + 75 * dec(t, .08)) * (1 + .3 * np.sin(w) * dec(t, .28)); ph = osc(f); fm = 900 + 650 * np.sin(w + .7) * dec(t, .5) + 500 * dec(t, .1); y = 0
    for h in range(1, 22): y = y + np.sin(h * ph) / h ** .55 * (np.exp(-((h * f - fm) / 420) ** 2) + .3 * np.exp(-((h * f - 2.6 * fm) / 700) ** 2) + (.5 if h == 1 else .1))
    return finish(np.tanh(1.2 * y * a) * np.minimum(1, t / .003), fout=.12)


def splash_down(r):
    t = T(1.35); n = r.standard_normal(len(t)); y = np.tanh(2 * np.sin(osc(60 + 110 * dec(t, .035))) * dec(t, .1)) * .9 + bp(n, 250, 2600) * dec(t, .025) * 1.3
    y += air(t, geo(t, (0, 2600), (.25, 1700), (1.35, 800)), .75, r) * lin(t, (0, 0), (.02, 1), (.14, .8), (.5, .3), (1.35, 0)) * 1.2
    for i in range(46):
        at = .1 + 1.0 * r.random() ** 1.5; q = T(.06); f = r.uniform(500, 2300)
        put(y, np.sin(osc(f * (1 + 7 * q))) * dec(q, r.uniform(.006, .016)) * np.minimum(1, q / .001), at, r.uniform(.1, .42) * np.exp(-at / .5))
    return finish(np.tanh(y), fout=.25)


def chain(r):
    y = np.zeros(int(1.0 * SR)); at = 0.0; i = 0
    while at < .82:
        q = T(.14); f = r.uniform(1500, 2500); g = (1 if i % 3 == 0 else .55) * r.uniform(.6, 1) * (1 - .55 * at)
        put(y, modes(q, f * np.array([1, 1.51, 2.32, 2.93]), [1, .8, .5, .3], [.03, .024, .014, .009], r) + modes(q, [330, 510], [.35, .3], .012, r) + hp(r.standard_normal(len(q)), 3000) * dec(q, .0015) * .6, at, g)
        at += r.uniform(.035, .085); i += 1
    return finish(np.tanh(room(y, r, .35, .22)), fout=.1)


def page(r):
    t = T(.42); fc = geo(t, (0, 1100), (.16, 3300), (.42, 2100)); e = lin(t, (0, 0), (.04, .5), (.15, 1), (.22, .45), (.28, .6), (.42, 0)); k = np.zeros(len(t))
    for i in range(60): put(k, r.standard_normal(80) * dec(np.arange(80) / SR, .0005), .36 * r.random(), r.uniform(.2, 1))
    y = air(t, fc, .6, r) * (.65 + .35 * np.abs(np.interp(t, np.linspace(0, .42, 60), r.standard_normal(60)))) * e + bp(k, 1200, 7000) * e * .9
    q = T(.05); put(y, bp(r.standard_normal(len(q)), 300, 2200) * dec(q, .008), .27, .7)
    return finish(y, fin=.003, fout=.05)


# ------------------------------------------------------------------ loops (periodic by construction, so there is no seam)
def loopnorm(y): y = y - y.mean(); return y / np.abs(y).max() * db(-3)


def engine(r):
    d = 2.0; t = T(d); n = len(t)                              # 98 crank cycles a second is about 11,800 rpm; whole cycles fit in 2 s
    ph = TAU * 98 * t - 98 * .006 / 1.5 * (np.cos(TAU * 1.5 * t) - 1) - 98 * .003 / 4 * (np.cos(TAU * 4 * t + 1) - np.cos(1))
    y = np.tanh(.8 * v6(ph, r)) + cnoise(n, band(500, 5000), r) * (.6 + .4 * np.sin(6 * ph)) * .16
    return loopnorm(np.fft.irfft(np.fft.rfft(y) * band(130, 6500)(np.maximum(np.fft.rfftfreq(n, 1 / SR), 1)), n))


def wind(r):
    d = 4.0; t = T(d); n = len(t); g = lambda k, p: .5 + .5 * np.sin(TAU * k * t / d + p)
    y = cnoise(n, band(180, 700), r) * (.55 + .6 * g(1, 0)) + cnoise(n, band(600, 1500), r) * (.2 + .75 * g(2, 1.4) * g(1, 0)) + .3 * cnoise(n, band(1800, 5000), r) * (.25 + .6 * g(3, 3))
    return loopnorm(np.tanh(.5 * y))


def crowd(r):
    d = 4.0; n = int(d * SR); y = np.zeros(n)
    for i in range(330):                                       # a few hundred open-vowel shouts
        L = r.uniform(.35, 1.1); t = T(L); u = t / L; f0 = r.choice([r.uniform(120, 220), r.uniform(220, 400)]); f = f0 * (1 + .1 * np.sin(np.pi * u) + .015 * np.sin(TAU * 5.5 * t))
        ph = osc(f); f1, f2 = r.uniform(550, 900), r.uniform(1100, 1900); g = 0
        for h in range(1, int(min(24, 4200 / f0))): fh = h * f0; g = g + np.sin(h * ph + r.uniform(0, 6)) * (np.exp(-((fh - f1) / 170) ** 2) + .7 * np.exp(-((fh - f2) / 230) ** 2) + .25 * np.exp(-((fh - 2800) / 420) ** 2) + .03)
        cadd(y, g * np.sin(np.pi * u) ** .8, r.uniform(0, d), r.uniform(.3, 1))
    y = y / y.std() + .55 * cnoise(n, band(500, 2600), r) + .18 * cnoise(n, band(2500, 7000), r)
    return loopnorm(np.tanh(.42 * y))


def fire(r):
    d = 4.0; t = T(d); n = len(t); y = cnoise(n, band(90, 420), r) * .5 * (1 + .3 * np.sin(TAU * 3 * t / d)) + .16 * cnoise(n, band(900, 3500), r) * (1 + .4 * np.sin(TAU * 5 * t / d + 1))
    for i in range(170):
        q = T(.03); f = r.uniform(900, 5200); cadd(y, (np.sin(TAU * f * q) * .6 + r.standard_normal(len(q)) * .7) * dec(q, r.uniform(.0008, .005)), r.uniform(0, d), r.random() ** 3 * 3.4 + .25)
    return loopnorm(np.tanh(.55 * y))


def hum(r):
    d = 2.0; t = T(d); y = sum(a * np.sin(TAU * 60 * h * t + h) for h, a in ((1, .5), (2, 1), (3, .35), (4, .7), (5, .2), (6, .5), (8, .3), (10, .22), (14, .14), (20, .09), (30, .05)))
    return loopnorm(y * (1 + .06 * np.sin(TAU * t)) + .08 * cnoise(len(t), band(800, 3000), r))


def warble(r):
    d = 2.4; t = T(d); y = 0
    for m, p in ((57, 0), (63, .8), (69, 1.7), (75, 2.4)):      # stacked tritones that sway: the room is spinning
        f = round(hz(m) * d) / d; k = 2 / d; b = .055
        ph = TAU * f * t - f * b / k * (np.cos(TAU * k * t + p) - np.cos(p)) - f * .012 / (12 / d) * np.cos(TAU * 12 / d * t + p)
        y = y + (np.sin(ph) + .4 * np.sin(2 * ph) + .22 * np.sin(3 * ph) + .1 * np.sin(5 * ph)) * (.62 + .38 * np.sin(TAU * 5 / d * t + p))
    return loopnorm(np.tanh(.5 * y))


ONE = [whoosh, whoosh_long, swish, clang, thud, crash, spark, tick, pop, ding, riser, sub, flyby, rewind, drill, slurp, glass_hit, hydraulic,
       creak, shimmer, stamp, buzz, heartbeat, camera, boing, splash_down, chain, page]
LOOP = [engine, wind, crowd, fire, hum, warble]
SFX = {f.__name__: f for f in ONE + LOOP}
LOOPS = {f.__name__ for f in LOOP}


def make(name): return SFX[name](seed(name))


def save(path, x):
    os.makedirs(os.path.dirname(path), exist_ok=True); tmp = f'{path}.{os.getpid()}.tmp'
    wavfile.write(tmp, SR, np.round(np.clip(x, -1, 1) * 32767).astype(np.int16)); os.replace(tmp, path)


# ------------------------------------------------------------------ music: the band
def tail(y, d=.012): n = int(d * SR); y[-n:] *= np.linspace(1, 0, n); return y


@lru_cache(None)
def kick(p=50, q=130, tau=.1, click=.3):
    t = T(.36); f = p + q * dec(t, .02) + 170 * dec(t, .0035)
    return tail(np.tanh(2.2 * np.sin(osc(f)) * dec(t, tau)) + .3 * np.sin(osc(3 * f)) * dec(t, .04) + click * bp(seed('kick').standard_normal(len(t)), 1200, 5200) * dec(t, .0035))


@lru_cache(None)
def snare(v=0, tau=.075, body=1.0):
    t = T(.36); r = seed(f'snare{v}'); n = r.standard_normal(len(t))
    return tail(body * (np.sin(osc(182 + 60 * dec(t, .01))) * dec(t, .05) + .6 * np.sin(TAU * 331 * t) * dec(t, .032)) + .75 * bp(n, 1300, 8500) * dec(t, tau) + .5 * bp(n, 2500, 7000) * dec(t, .008))


@lru_cache(None)
def clap(v=0):
    t = T(.3); r = seed(f'clap{v}'); e = sum(dec(t - k, .0045) for k in (0, .0105, .0205)) + dec(t - .031, .06)
    return tail(bp(r.standard_normal(len(t)), 850, 4600) * e)


@lru_cache(None)
def hat(o=0, v=0):
    t = T(.3 if o else .09); r = seed(f'hat{v}'); m = sum(signal.square(TAU * f * t + r.uniform(0, 6)) for f in (2050, 3070, 3650, 4110, 5420, 6170))
    return tail(hp(m * .12 + r.standard_normal(len(t)) * .8, 6800, 4) * dec(t, .085 if o else .019))


@lru_cache(None)
def shake(v=0):
    t = T(.1); return tail(bp(seed(f'shake{v}').standard_normal(len(t)), 3600, 9500) * lin(t, (0, 0), (.014, 1), (.05, .25), (.1, 0)))


@lru_cache(None)
def cymbal(d=1.5):
    t = T(d); r = seed('cymbal'); m = sum(np.sin(TAU * f * t + r.uniform(0, 6)) for f in r.uniform(2600, 9000, 26)) * .09
    return tail(hp(r.standard_normal(len(t)) * .8 + m, 2800) * (dec(t, .28) + .5 * dec(t, .012)), .1)


@lru_cache(None)
def tom(f=120):
    t = T(.3); return tail(np.tanh(1.7 * np.sin(osc(f + f * .7 * dec(t, .025))) * dec(t, .1)) + .35 * bp(seed('tom').standard_normal(len(t)), 300, 2500) * dec(t, .012))


@lru_cache(None)
def block(f=900): t = T(.09); return tail(np.sin(TAU * f * t) * dec(t, .017) + .5 * np.sin(TAU * f * 1.53 * t) * dec(t, .011) + .25 * bp(seed('blk').standard_normal(len(t)), 1500, 6000) * dec(t, .002))


@lru_cache(None)
def brush(v=0): t = T(.26); return tail(bp(seed(f'brush{v}').standard_normal(len(t)), 1100, 6800) * lin(t, (0, 0), (.006, 1), (.26, .0)) * dec(t, .07) + .5 * np.sin(TAU * 196 * t) * dec(t, .045))


@lru_cache(None)
def swirl(L, v=0): t = T(L); return bp(seed(f'swirl{v}').standard_normal(len(t)), 1500, 5600) * np.sin(np.pi * t / L) ** 2


@lru_cache(None)
def note(m, d, cut=1500, env=2500, tau=.12, a=.003, rel=.04, kind='saw', det=0.0, dk=0.0):
    t = T(d + rel); f = hz(m + det / 100); fc = cut + env * np.exp(-t / tau); y = np.zeros(len(t))
    for h in range(1, int(min(44, 13000 / f, 5 * (cut + env) / f + 1)) + 1):
        if kind == 'sq' and h % 2 == 0: continue
        y += np.sin(TAU * h * f * t + .3 * h) / h / np.sqrt(1 + (h * f / fc) ** 6)
    return y * np.minimum(1, t / a) * (np.exp(-t / dk) if dk else 1) * np.clip((d + rel - t) / rel, 0, 1)


@lru_cache(None)
def wide(m, d, cut, env=0, tau=.2, a=.01, rel=.1, spread=9, kind='saw', dk=0.0):
    """Two detuned voices, left and right."""
    c = note(m, d, cut, env, tau, a, rel, kind, 0, dk)
    return np.stack([note(m, d, cut, env, tau, a, rel, kind, -spread, dk) + .7 * c, note(m, d, cut, env, tau, a, rel, kind, spread, dk) + .7 * c], 1) * .55


@lru_cache(None)
def string(m, d, bright=.5, damp=.996, rel=.03):
    """Plucked string: a delay line that loses its top end each time round."""
    f = hz(m); n = int((d + rel) * SR); P = int(SR / f - .8); fr = SR / f - P - .5; c = (1 - fr) / (1 + fr); r = seed(f'str{m}')
    x = np.zeros(n); k = min(P, n); b = r.uniform(-1, 1, k); b = signal.lfilter([bright], [1, bright - 1], b); x[:k] = b - np.roll(b, k // 5)
    A = np.zeros(P + 3); A[0] = 1; A[1] += c; A[P] -= damp * .5 * c; A[P + 1] -= damp * .5 * (1 + c); A[P + 2] -= damp * .5
    y = signal.lfilter([1, c], A, x); t = np.arange(n) / SR
    return y / (np.abs(y).max() + 1e-9) * np.clip((d + rel - t) / rel, 0, 1)


@lru_cache(None)
def mallet(m, d=.6, tone=3.93, hard=.35, tau=.16):
    t = T(d); f = hz(m); return tail(np.sin(TAU * f * t) * dec(t, tau) + hard * np.sin(TAU * f * tone * t) * dec(t, tau * .3) + hard * .45 * np.sin(TAU * f * 9.2 * t) * dec(t, .012) * (f * 9.2 < 15000)) * np.minimum(1, t / .0015)


@lru_cache(None)
def keys(m, d, bite=1.1):
    t = T(d + .08); f = hz(m); y = np.sin(TAU * f * t + bite * dec(t, .16) * np.sin(TAU * f * t)) + .16 * np.sin(TAU * f * 14 * t) * dec(t, .018) * (f * 14 < 15000) + .12 * np.sin(TAU * 2 * f * t) * dec(t, .3)
    return y * np.minimum(1, t / .002) * dec(t, .5) * np.clip((d + .08 - t) / .08, 0, 1)


class Song:
    """A loop of whole bars. Every note wraps round the end, reverb and pumping are circular, so bar 1 follows the last bar."""
    def __init__(s, seconds, bpm, name):
        s.N = int(round(seconds * SR)); s.bars = max(1, int(round(seconds * bpm / 240))); s.beat = seconds / (4 * s.bars); s.r = seed(name); s.tr = {}; s.k = []

    def play(s, stem, x, bar, beat, g=1.0, pan=0.0):
        b = s.tr.setdefault(stem, np.zeros((s.N, 2))); i = int(round((4 * bar + beat) * s.beat * SR)) % s.N
        if x.ndim == 1: x = np.stack([x * np.cos((pan + 1) * np.pi / 4), x * np.sin((pan + 1) * np.pi / 4)], 1) * 1.414
        if stem == 'kick': s.k.append(i)
        while len(x): k = min(len(x), s.N - i); b[i:i + k] += x[:k] * g; x = x[k:]; i = 0

    def verb(s, stem, wet, d, lo=300, hi=6000):
        n = min(s.N, int(d * 1.4 * SR)); t = np.arange(n) / SR; ir = bp(s.r.standard_normal((n, 2)), lo, hi) * dec(t, d / 4)[:, None]; ir[:int(.012 * SR)] = 0
        ir /= np.sqrt((ir ** 2).sum(0)); b = s.tr[stem]; s.tr[stem] = b + wet * np.fft.irfft(np.fft.rfft(b, axis=0) * np.fft.rfft(ir, s.N, axis=0), s.N, axis=0)

    def pump(s, stems, depth=.6, d=.24):
        g = np.ones(s.N); n = int(d * SR); c = 1 - depth * np.cos(np.linspace(0, np.pi / 2, n)) ** 2; c[:40] = np.linspace(1, c[40], 40)
        for i in s.k: ix = (i + np.arange(n)) % s.N; g[ix] = np.minimum(g[ix], c)
        for q in stems:
            if q in s.tr: s.tr[q] *= g[:, None]

    def out(s, gains, drive=1.0):
        y = sum(s.tr[k] * g for k, g in gains.items() if k in s.tr); F = np.fft.rfft(y, axis=0); f = np.maximum(np.fft.rfftfreq(s.N, 1 / SR), 1)
        y = np.fft.irfft(F * (1 / np.sqrt(1 + (38 / f) ** 6))[:, None], s.N, axis=0); y = np.tanh(drive * y / np.abs(y).max() * 1.5)
        return y / np.abs(y).max() * db(-3)


def prog(n, cycle, turn):
    """n bars of chords: the cycle repeats, and a part cycle at the end becomes a turnaround that leads back to bar 1."""
    k = n % len(cycle); p = [cycle[i % len(cycle)] for i in range(n - k)]
    return p + ([cycle[0]] * max(0, k - len(turn)) + turn[-min(k, len(turn)):] if k else [])


def sunny_drive(s):
    C = {'D': (38, (57, 62, 66, 69)), 'A': (33, (57, 61, 64, 69)), 'Bm': (35, (59, 62, 66, 71)), 'G': (31, (55, 59, 62, 67))}
    P = prog(s.bars, ['D', 'A', 'Bm', 'G'], ['G', 'A']); hook = [(0, 81), (.75, 78), (1.5, 74), (2, 76), (2.5, 78), (3.25, 74)], [(0, 73), (.75, 76), (1.5, 81), (2.5, 76), (3, 73)]
    s.play('fx', cymbal(1.8), 0, 0, 1)
    for b, c in enumerate(P):
        root, ch = C[c]; last = b == s.bars - 1
        for q in range(4):
            if not (last and q == 3): s.play('kick', kick(), b, q)
            s.play('hat', hat(1, q), b, q + .5, .55, .25)
        for q in (1, 3): s.play('clap', clap(b % 3), b, q); s.play('snare', snare(b % 3), b, q, .55)
        for i in range(16): s.play('hat', hat(0, i % 5), b, i / 4, (.5, .22, .34, .26)[i % 4], .25)
        for i, o in enumerate((0, 0, 12, 0, 0, 0, 12, 7)): s.play('bass', note(root + o, s.beat * .42, 420, 1500, .07, kind='saw'), b, i / 2, 1 if i % 2 == 0 else .82)
        for i, (q, d) in enumerate(((0, .6), (.75, .5), (1.5, .85), (2.5, .5), (3.25, .6))):
            for j, m in enumerate(ch): s.play('gtr', string(m + 12, d * s.beat * 1.25, .75), b, q + j * .012, .8 if i else 1, -.45 + .3 * (j % 2) * (1 if i % 2 else -1)); s.play('gtr', string(m, d * s.beat * 1.25, .6), b, q + j * .012, .5, .4)
        for m in ch[1:]: s.play('pad', wide(m + 12, s.beat * 3.7, 2300, 0, a=.05, rel=.2), b, 0, .5)
        for q, m in hook[b % 2]: s.play('bell', mallet(m + (0 if c in 'DA' else (-3 if c == 'Bm' else -2) if m not in (74, 78, 81) else 0), .5), b, q, .8, .3)
        if last:
            for i in range(6): s.play('snare', snare(i % 3), b, 2.5 + i / 4, .4 + .1 * i)
            s.play('fx', tom(150), b, 3, .7, -.4); s.play('fx', tom(105), b, 3.5, .8, .4)
    if s.bars > 6: s.play('fx', cymbal(1.4), s.bars // 2, 0, .6)
    s.verb('bell', .5, 1.2); s.verb('clap', .3, .8); s.verb('gtr', .16, .9); s.pump(['pad', 'bass', 'gtr'], .55)
    return s.out(dict(kick=1.0, snare=.5, clap=.62, hat=.3, bass=.62, gtr=.6, pad=.16, bell=.34, fx=.42), 1.1)


def curious(s):
    C = {'F': (41, (57, 60, 64, 67, 72)), 'G': (43, (59, 62, 64, 67, 74)), 'Em': (40, (59, 62, 64, 67, 71)), 'Am': (45, (57, 60, 64, 67, 72)), 'Dm': (38, (57, 60, 62, 65, 69))}
    P = prog(s.bars, ['F', 'G', 'Em', 'Am'], ['Dm', 'G']); pat = (0, 2, 4, 1, 3, 2, 4, 3), (4, 2, 1, 3, 0, 2, 3, 4)
    s.play('pluck', mallet(84, 1.2, tau=.4), 0, 0, 1.2); s.play('fx', cymbal(1.6), 0, 0, .5)
    for b, c in enumerate(P):
        root, ch = C[c]; last = b == s.bars - 1
        for q in (0, 2.5) if b % 2 else (0, 1.75, 2.5): s.play('kick', kick(56, 90, .085, .16), b, q, 1 if q in (0, 2.5) else .6)
        for q in (1, 3): s.play('rim', block(1650), b, q, .9, -.15); s.play('rim', clap(q % 3), b, q, .3)
        for i in range(8): s.play('shk', shake(i % 4), b, i / 2 + (.04 if i % 2 else 0), .8 if i % 2 else .45, .35)
        for q, d, o in ((0, 1.3, 0), (1.5, .7, 7), (2.5, 1.2, 0)): s.play('bass', note(root + o, s.beat * d, 330, 500, .1, .008, .06, 'saw'), b, q)
        for i, k in enumerate(pat[b % 2]):
            s.play('pluck', mallet(ch[k] + 12, .7, tau=.17), b, i / 2, .95 if i % 3 == 0 else .7, (-.5, .5)[i % 2]); s.play('pluck', string(ch[k], .35, .5, .992), b, i / 2, .5, (-.3, .3)[i % 2])
        if b % 2: s.play('pluck', mallet(ch[4] + 12, .6), b, 3.75, .5, .5)
        for m in ch[:4]: s.play('pad', wide(m, s.beat * 3.8, 950, 0, a=.22, rel=.45, spread=7), b, 0, .6)
        if last: [s.play('rim', block(f), b, 3 + i / 4, .6 + .1 * i, .2) for i, f in enumerate((1100, 1300, 1500, 1800))]
    s.verb('pluck', .5, 1.6); s.verb('rim', .3, .9); s.pump(['pad'], .3)
    return s.out(dict(kick=.85, rim=.5, shk=.24, bass=.62, pluck=.62, pad=.3, fx=.3))


def game_show(s):
    C = {'Bb': (34, (58, 62, 65, 67)), 'Gm': (31, (58, 62, 65, 67)), 'Eb': (39, (58, 63, 67, 70)), 'F': (41, (57, 63, 65, 69)), 'Cm': (36, (58, 60, 63, 67))}
    P = prog(s.bars, ['Bb', 'Gm', 'Eb', 'F'], ['Cm', 'F']); sw = .085                       # swung off-beats give the bounce
    riff = ((0, 82), (.5, 79), (1, 82), (1.5, 77), (2.5, 74), (3, 77)), ((.5, 79), (1, 82), (1.5, 84), (2.5, 82), (3.5, 79))
    s.play('fx', cymbal(1.6), 0, 0, 1)
    for m in (58, 62, 65, 70, 74): s.play('brass', wide(m, .32, 1500, 4200, .1, .006, .09), 0, 0, 1.1)
    for b, c in enumerate(P):
        root, ch = C[c]; last = b == s.bars - 1
        for q in (0, 1.5 + sw, 2): s.play('kick', kick(52, 120, .09, .35), b, q, 1 if q != 1.5 + sw else .7)
        for q in (1, 3): s.play('clap', clap(0), b, q); s.play('clap', clap(1), b, q + .012, .6, .5); s.play('clap', clap(2), b, q + .007, .6, -.5)
        for i in range(8): s.play('hat', hat(1 if i == 7 else 0, i % 5), b, i / 2 + (sw if i % 2 else 0), .4 if i % 2 == 0 else .6, .3)
        for i, o in enumerate((0, 12, 7, 12, 0, 12, 9 if c != 'Gm' else 10, 11 if c == 'F' else 12)): s.play('bass', note(root + o, s.beat * (.34 if i % 2 else .42), 520, 1900, .06, kind='sq'), b, i / 2 + (sw if i % 2 else 0), 1 if i % 2 == 0 else .8)
        for q in (.5, 1.5, 2.5, 3.5):
            for m in ch: s.play('keys', keys(m + 12, s.beat * .26, 1.5), b, q + sw, .7, -.35)
        if b % 2 == 1:
            for q in (2.5 + sw, 3): [s.play('brass', wide(m, .13 if q < 3 else .24, 1300, 4200, .07, .006, .06), b, q, .75) for m in ch]
        for q, m in riff[b % 2]: s.play('mal', mallet(m + {'Eb': 1 if m == 74 else 0, 'F': -1 if m in (74, 82) else 0}.get(c, 0), .4, hard=.5, tau=.1), b, q + (sw if q % 1 else 0), .8, .4)
        s.play('fx', block(820), b, 3.5 + sw, .5, .5); s.play('fx', block(1100), b, 1.5 + sw, .4, .5)
        if last: [s.play('fx', tom(f), b, 2 + i / 2 + (sw if i % 2 else 0), .8, p) for i, (f, p) in enumerate(((190, -.5), (160, -.2), (130, .2), (100, .5)))]
    s.verb('clap', .28, .7); s.verb('brass', .25, .9); s.verb('mal', .3, .9)
    return s.out(dict(kick=.95, clap=.66, hat=.28, bass=.55, keys=.26, brass=.36, mal=.36, fx=.45), 1.15)


def night_synth(s):
    C = {'Am': (33, (57, 60, 64, 69)), 'F': (29, (57, 60, 65, 69)), 'Dm': (38, (57, 62, 65, 69)), 'E': (28, (56, 59, 64, 68)), 'G': (31, (55, 59, 62, 67))}
    P = prog(s.bars, ['Am', 'F', 'Dm', 'E'], ['F', 'E']); s.play('fx', cymbal(1.7), 0, 0, 1); s.play('fx', kick(38, 90, .3, .2), 0, 0, .9)
    arp = (0, 1, 2, 3, 2, 1, 3, 2, 0, 2, 3, 1, 2, 3, 1, 2)
    for b, c in enumerate(P):
        root, ch = C[c]; last = b == s.bars - 1; up = (b % 4) / 3
        for q in (0, .75, 2, 2.5) if b % 2 else (0, 2, 2.75): s.play('kick', kick(47, 130, .11, .35), b, q, 1 if q in (0, 2) else .75)
        for q in (1, 3): s.play('snr', snare(b % 3, .11, 1.1), b, q); s.play('snr', clap(b % 3), b, q, .5)
        for i in range(8): s.play('hat', hat(0, i % 5), b, i / 2, .6 if i % 2 else .35, -.3)
        s.play('hat', hat(1, 1), b, 3.5, .5, .3)
        for i in range(8): s.play('bass', note(root + (12 if i in (3, 6) else 0), s.beat * .4, 330, 1300, .09, kind='saw'), b, i / 2, 1 if i % 2 == 0 else .85)
        for i, k in enumerate(arp):
            m = ch[k] + 12 * (1 + (i % 8 == 6)); x = note(m, s.beat * .2, 900 + 900 * up, 2600 + 1600 * up, .07, kind='saw', dk=.16)
            s.play('arp', x, b, i / 4, 1 if i % 4 == 0 else .72, -.45 if i % 2 else .45); s.play('arp', x, b, i / 4 + .75, .26, .7 if i % 2 else -.7)
        for m in ch[:3]: s.play('pad', wide(m, s.beat * 3.85, 1100, 500, .8, .06, .25, 12), b, 0, .6)
        if b % 2 == 0: s.play('lead', wide(ch[2] + 12, s.beat * 1.4, 1700, 900, .4, .03, .3, 8, 'sq', .9), b, 2, .5); s.play('lead', wide(ch[1] + 12, s.beat * .9, 1700, 900, .4, .03, .3, 8, 'sq', .9), b, 3.25, .45)
        if last: [s.play('snr', tom(f), b, 3 + i / 4, .9, p) for i, (f, p) in enumerate(((180, -.5), (150, -.2), (125, .2), (95, .5)))]
    s.verb('snr', .55, .8); s.verb('arp', .22, 1.3); s.verb('lead', .6, 1.8); s.pump(['bass', 'pad', 'arp'], .5)
    return s.out(dict(kick=1.0, snr=.55, hat=.28, bass=.6, arp=.5, pad=.24, lead=.22, fx=.4), 1.15)


def case_file(s):
    C = {'Dm': (38, (57, 62, 65), 69), 'Dm/C': (36, (57, 62, 65), 67), 'Bb': (34, (58, 62, 65), 69), 'A': (33, (58, 61, 64), 67), 'Gm': (31, (58, 62, 67), 69)}
    P = prog(s.bars, ['Dm', 'Dm/C', 'Bb', 'A'], ['Gm', 'A']); s.play('fx', cymbal(1.6), 0, 0, .7); s.play('fx', kick(40, 110, .32, .3), 0, 0, 1.2)
    for m in (50, 57, 62, 65): s.play('piano', string(m, 1.6, .5, .998), 0, 0, 1.1, .1)
    for b, c in enumerate(P):
        root, ch, top = C[c]; last = b == s.bars - 1
        for q in (0, 2.5) if b % 2 == 0 else (0, 1.75, 2.5): s.play('kick', kick(50, 80, .1, .14), b, q, 1 if q == 0 else .7)
        for q in range(4): s.play('brush', swirl(round(s.beat * 1.05, 3), (b * 4 + q) % 5), b, q - .1, .42, .3 if q % 2 else -.3)
        for q in (1, 3): s.play('brush', brush((b + int(q)) % 4), b, q, 1.05); s.play('brush', snare(b % 3, .05, .7), b, q, .22)
        for q in (1.67, 2.75, 3.67): s.play('brush', brush((b + int(q)) % 4), b, q, .3, .2)
        for i in range(8): s.play('pulse', note(root + (1 if (i == 7 and b % 2) else 0), s.beat * .33, 260, 900, .06, kind='saw'), b, i / 2, 1 if i % 4 == 0 else .72)
        for i in range(4): s.play('tick', block(2300 if i % 2 else 1900), b, i + .5, .5, .5)
        for m in (*ch, root + 24): s.play('pad', wide(m, s.beat * 3.8, 750, 500, 1.2, .3, .5, 6), b, 0, .55)
        for q, m in ((.5, top + 12), (1.5, ch[2] + 12), (2.25, ch[1] + 12)) if b % 2 == 0 else ((.5, top + 12), (2, top + 13 if c != 'A' else top + 12), (3, ch[2] + 12)):
            s.play('piano', string(m, .55, .45, .994), b, q, .75, -.3); s.play('piano', mallet(m, .7, 2, .25, .22), b, q, .55, -.3)
        if last: [s.play('brush', brush(i % 4), b, 3 + i / 4, .5 + .15 * i) for i in range(4)]
    s.verb('piano', .7, 2.0); s.verb('tick', .4, 1.2); s.verb('brush', .15, .8); s.pump(['pad'], .3)
    return s.out(dict(kick=1.0, brush=.5, pulse=.6, tick=.3, pad=.32, piano=.5, fx=.45), 1.05)


BEDS = {f.__name__: (bpm, f) for bpm, f in ((128, sunny_drive), (96, curious), (118, game_show), (110, night_synth), (84, case_file))}


def make_bed(name, seconds):
    bpm, f = BEDS[name]; return f(Song(seconds, bpm, name))


if __name__ == '__main__':
    want = sys.argv[1:]
    for k in SFX:
        if want and k not in want: continue
        y = make(k); save(f'{OUT}/{k}.wav', y); print(f'{k:12s} {len(y) / SR:5.2f}s')
    for k, (bpm, _) in BEDS.items():
        if want and k not in want: continue
        y = make_bed(k, 8 * 240 / bpm); save(f'{OUT}/bed_{k}.wav', y); print(f'bed {k:12s} {len(y) / SR:5.2f}s')
