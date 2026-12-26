"""Speed up and tighten each voice take, and write the word timings every shot, caption and sound is cued from.
Usage: python3 voice.py [id ...]   (reads ../audio/raw/<id>.mp3 + words_raw.json, writes ../audio/<id>.wav + <id>.words.json)"""
import json, subprocess, os, sys
import numpy as np
from scipy.io import wavfile
HERE = os.path.dirname(os.path.abspath(__file__)); A = os.path.join(HERE, '..', 'audio'); SR = 44100
# pauses: extra silence (s) after word index i, on top of the normal gap
CFG = {
 'v1': dict(tempo=1.13, end=.24, comma=.13, pauses={7: .05}, lead=.05, tail=.45),
 'v2': dict(tempo=1.13, end=.24, comma=.13, pauses={}, lead=.05, tail=.55),
 'v3': dict(tempo=1.12, end=.24, comma=.13, pauses={21: 1.75, 22: .22, 23: .16, 24: .16, 25: .2, 26: .55}, lead=.05, tail=.6),
 'v4': dict(tempo=1.12, end=.24, comma=.13, pauses={7: .15, 17: .55, 18: .85, 39: .45, 51: .35}, lead=.05, tail=.6),
 'v5': dict(tempo=1.15, end=.24, comma=.12, pauses={5: .3, 19: .3, 20: .3, 42: .1, 43: .3, 57: .15}, lead=.05, tail=.6,
            drop=[6, 7, 21, 22, 44, 45])   # the year is on the case card, so it isn't spoken,
}
# the extra videos (x1, x2, ...) share one setting; add an entry above to tune one
DEFAULT = dict(tempo=1.13, end=.24, comma=.13, pauses={}, lead=.05, tail=.5)
raw = json.load(open(os.path.join(A, 'raw', 'words_raw.json')))
for k in sys.argv[1:] or raw:
    c = CFG.get(k, DEFAULT)
    pcm = subprocess.run(['ffmpeg', '-v', 'error', '-i', f'{A}/raw/{k}.mp3', '-af', f"rubberband=tempo={c['tempo']}:pitchq=quality,highpass=f=70", '-f', 's16le', '-ar', str(SR), '-ac', '1', '-'], capture_output=True, check=True).stdout
    x = np.frombuffer(pcm, np.int16).astype(np.float32) / 32768
    w = [[t, s / c['tempo'], e / c['tempo']] for t, s, e in raw[k]]
    drop = set(c.get('drop', []))
    out = [np.zeros(int(c['lead'] * SR), np.float32)]; pos = c['lead']; words = []; i = 0
    while i < len(w):                                   # a phrase = words with no long gap between them
        if i in drop: i += 1; continue
        j = i
        while j + 1 < len(w) and w[j + 1][1] - w[j][2] < .15 and j not in c['pauses'] and j + 1 not in drop: j += 1
        a = max(0, w[i][1] - .035); b = w[j][2] + .07
        if j + 1 < len(w): b = min(b, w[j + 1][1] - .02)
        seg = x[int(a * SR):int(b * SR)].copy(); f = int(.012 * SR)
        seg[:f] *= np.linspace(0, 1, f); seg[-f:] *= np.linspace(1, 0, f)
        for q in range(i, j + 1): words.append([w[q][0], round(pos + w[q][1] - a, 3), round(pos + w[q][2] - a, 3)])
        out.append(seg); pos += len(seg) / SR
        gap = c['end'] if w[j][0][-1] in '.!?' else c['comma']
        gap = max(.02, gap - .105) + c['pauses'].get(j, 0)
        if j + 1 >= len(w): gap = c['tail']
        out.append(np.zeros(int(gap * SR), np.float32)); pos += int(gap * SR) / SR; i = j + 1
    y = np.concatenate(out); y = y / np.abs(y).max() * .9
    wavfile.write(f'{A}/{k}.wav', SR, (y * 32767).astype(np.int16))
    dur = round(np.ceil(len(y) / SR * 30) / 30, 4)
    json.dump({'duration': dur, 'words': words}, open(f'{A}/{k}.words.json', 'w'))
    print(k, 'dur', dur); print('  ', ' '.join(f'{n}:{t}@{s:.2f}' for n, (t, s, e) in enumerate(words)))
