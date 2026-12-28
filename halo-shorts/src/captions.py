"""Word-timed captions in the look of the channel.
    python3 src/captions.py v1        reads audio/v1.words.json, writes out/v1/captions.ass, captions.srt and captions.json
    python3 src/captions.py v1 --show also prints every caption with its times and width

One line, 2 to 4 words, white with a black outline, centred at y = 1478. The word being spoken is yellow.
Optional cues/<id>.captions.json, every key can be left out:
    { "replace": {"four hundred | kilos": "400 | kg"},      spoken -> written, tried before the common table below
      "lines":   ["Same driver.", "Three ways", ...],       your own line breaks (written form, every word, in order)
      "font": "Noodle Hand", "size": 74, "y": 1478, "highlight": "#ffd32a" }
"mode": "word" shows one big capital word at a time and bounces it in (squash, overshoot, settle). Extra keys for that mode:
    { "mode": "word", "colors": {"iron": "#ff5a4a"} }      colour of single words; numbers are always the highlight colour
A "|" splits a rule in parts, so each written part keeps the time of its own spoken words and lights up on its own.
"""
import json, os, re, sys
from functools import lru_cache
from PIL import ImageFont

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
FONTS = os.path.join(ROOT, 'assets', 'fonts')
FILES = {'Cap Sans': 'CapSans.ttf', 'Noodle Hand': 'NoodleHand.ttf', 'Archivo Black': 'ArchivoBlack.ttf'}
STYLE = {'font': 'Cap Sans', 'size': 66, 'y': 1478, 'highlight': '#ffd32a', 'outline': 5}      # size = em size in px, as in CSS
WORD = {'size': 128, 'outline': 11, 'mode': 'word'}         # one word at a time
SHORT = .13                                                # s: a word spoken faster than this shares its pop with the next one
PER_ID = {'v4': {'font': 'Noodle Hand', 'size': 74}}
MAX_W, NICE_W = 900, 720                                   # hard limit, and the width a line prefers to stay under
CLOSE, MIN_LEN, LEAD, HOLD, POP = .35, .35, .03, .18, 80   # s, s, s, s, ms

# spoken -> written. Common to every film; add film-specific ones in cues/<id>.captions.json
REPLACE = {
    'P.O.V.': 'POV:',
    'twenty seventeen': '2017', 'twenty eighteen': '2018', 'twenty nineteen': '2019', 'twenty twenty': '2020', 'twenty twenty-one': '2021',
    'twenty twenty-two': '2022', 'twenty twenty-three': '2023', 'twenty twenty-four': '2024', 'twenty twenty-five': '2025', 'twenty twenty-six': '2026',
    'a hundred and ninety-two | kilometres an hour': '192 | km/h',
    'seven | kilos': '7 | kilos', 'seven-kilo': '7-kilo', 'twelve | tonnes': '12 | tonnes',
    'twenty-seven | seconds': '27 | seconds', 'five | seconds': '5 | seconds', 'fifteen | of': '15 | of',
}
WEAK = set("a an the of to in on at by for from with and or but so as is are was were be it its it's his her he him she they you your i my we our that this these those there's than then has had have can will would could not no if when who while into over under about just even only one's f1's".split())
WEAK_END = set("a an the of to in on at by for from with and or but so as is are was his her he your my our its it's that this has had than very when who there's you don't isn't f1 fia's year's only just even about over past through into would could can will should not no we they she".split())


GLUE = set("steel titanium bowling tv left right same six seven kilo flip front rear carbon safety pole race lap pit grand".split())      # belongs to the next word


def norm(s): return re.sub(r"[^a-z0-9'’.-]", '', s.lower()).replace('’', "'").strip(".'-")


def load(vid):
    cfg = {}; p = os.path.join(ROOT, 'cues', vid + '.captions.json')
    if os.path.exists(p): cfg = json.load(open(p))
    d = json.load(open(os.path.join(ROOT, 'audio', vid + '.words.json')))
    return d, cfg, {**STYLE, **PER_ID.get(vid, {}), **(WORD if cfg.get('mode') == 'word' else {}), **{k: v for k, v in cfg.items() if k in STYLE}}


def written(words, extra):
    """Swap spoken phrases for their written form. Times stay those of the spoken words."""
    rules = []
    for table in (extra, REPLACE):
        for a, b in table.items():
            A = [[norm(w) for w in part.split()] for part in a.split('|')]; B = [x.strip() for x in b.split('|')]
            if len(A) != len(B): A, B = [sum(A, [])], [' '.join(B)]
            rules.append((sum(A, []), [len(x) for x in A], B))
    rules.sort(key=lambda r: -len(r[0]))                   # longest phrase first
    out, i = [], 0; keys = [norm(w[0]) for w in words]
    while i < len(words):
        for flat, sizes, B in rules:
            if keys[i:i + len(flat)] == flat:
                for n, text in zip(sizes, B):
                    last = words[i + n - 1][0]; tail = re.search(r'[.,!?;:]+$', last)
                    if tail and not re.search(r'[.,!?;:]$', text): text += tail.group(0)
                    out.append([text, words[i][1], words[i + n - 1][2]]); i += n
                break
        else: out.append(list(words[i])); i += 1
    return out


def lines(tok, width):
    """Best split of the words into lines (dynamic programming over a cost that says what a bad line is)."""
    n = len(tok)

    def cost(i, j):                                        # line = tok[i:j]
        k = j - i; text = ' '.join(t[0] for t in tok[i:j]); w = width(text); c = 0.
        if w > MAX_W and k > 1: return 1e9
        c += [0, 5, 0, 0, 1.2][k] + max(0, w - NICE_W) / 15
        for t in tok[i:j - 1]:                             # never run over the end of a sentence, hardly ever over a comma
            if re.search(r'[.!?]$', t[0]): c += 60
            elif re.search(r'[,;:]$', t[0]): c += 18
        ends = bool(re.search(r'[.,!?;:]$', tok[j - 1][0])); starts = i == 0 or bool(re.search(r'[.,!?;:]$', tok[i - 1][0]))
        if k == 1:
            if ends and starts: c -= 5                     # "One." or "Spa," stands alone on purpose
            elif norm(tok[i][0]) in WEAK: c += 40
            elif len(norm(tok[i][0])) > 6: c -= 1.5        # a long strong word ("struggled") can carry a line
        if not ends and norm(tok[j - 1][0]) in WEAK_END: c += 7
        if not ends and norm(tok[j - 1][0]) in GLUE: c += 3
        if j < n and tok[j][1] - tok[j - 1][2] > .11 and not ends: c -= .8       # the voice itself pauses here
        end = tok[j][1] if j < n else tok[j - 1][2] + .4
        if end - tok[i][1] < MIN_LEN: c += 25
        elif end - tok[i][1] < .5: c += 3
        if tok[j - 1][2] - tok[i][1] > 1.7 and k > 1: c += (tok[j - 1][2] - tok[i][1] - 1.7) * 4      # too long on screen without a change
        return c

    @lru_cache(None)
    def best(i):
        if i == n: return 0., ()
        return min(((cost(i, j) + best(j)[0], (j,) + best(j)[1]) for j in range(i + 1, min(n, i + 4) + 1)), key=lambda x: x[0])
    out, i = [], 0
    for j in best(0)[1]: out.append(tok[i:j]); i = j
    return out


def pops(tok):
    """One word per caption. A word gone in a blink rides along with the next one, unless a sentence ends between them."""
    out, held = [], []
    for i, t in enumerate(tok):
        held.append(t); nxt = tok[i + 1][1] if i + 1 < len(tok) else 1e9
        if nxt - held[0][1] < SHORT and not re.search(r'[.!?]$', t[0]): continue
        out.append(held); held = []
    return out


def captions(vid):
    """-> (list of {text, start, end, words: [[text, start]], w}, style, duration)"""
    d, cfg, st = load(vid); font = ImageFont.truetype(os.path.join(FONTS, FILES[st['font']]), 200)
    width = lambda s, z=None: font.getlength(s) * (z or st['size']) / 200 + 2 * st['outline']
    tok = written(d['words'], cfg.get('replace', {}))
    word = st.get('mode') == 'word'
    if word: tok = [[re.sub(r'[.,;:]+$', '', a).upper(), b, c] for a, b, c in tok]; groups = pops(tok)
    elif cfg.get('lines'):
        groups, i = [], 0
        for ln in cfg['lines']:
            k = i; got = ''
            while k < len(tok) and len(got) < len(ln): got = (got + ' ' + tok[k][0]).strip(); k += 1
            if got != ln: raise SystemExit(f'cues/{vid}.captions.json: line "{ln}" does not match the words "{got}"')
            groups.append(tok[i:k]); i = k
        if i < len(tok): raise SystemExit(f'cues/{vid}.captions.json: words after "{cfg["lines"][-1]}" are missing')
    else: groups = lines(tok, width)
    caps = []
    for g in groups:
        text = ' '.join(t[0] for t in g); w = width(text); room = 800 if word else MAX_W; size = st['size'] * min(1, room / w)      # one-word pops need air for the overshoot
        caps.append({'text': text, 'start': max(0, g[0][1] - LEAD), 'end': g[-1][2], 'words': [[t[0], max(0, t[1] - LEAD)] for t in g], 'w': round(min(w, room)), 'size': round(size, 1)})
        if word: key = [norm(t[0]) for t in g]; caps[-1]['color'] = next((cfg['colors'][k] for k in key if k in cfg.get('colors', {})), st['highlight'] if any(re.search(r'\d', k) and k != 'f1' for k in key) else '#ffffff')
    if caps and caps[0]['start'] < .25: caps[0]['start'] = 0                  # the first frame already has its caption
    for c, nx in zip(caps, caps[1:]):
        c['end'] = nx['start'] if nx['start'] - c['end'] < CLOSE else min(nx['start'], max(c['end'] + HOLD, c['start'] + MIN_LEN))
    if caps: c = caps[-1]; c['end'] = d['duration'] if d['duration'] - c['end'] < .8 else c['end'] + .4
    return caps, st, d['duration']


def ass_time(t): cs = int(round(max(0, t) * 100)); return f'{cs // 360000}:{cs // 6000 % 60:02d}:{cs // 100 % 60:02d}.{cs % 100:02d}'
def srt_time(t): ms = int(round(max(0, t) * 1000)); return f'{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}'
def bgr(h): h = h.lstrip('#'); return f'&H{h[4:6]}{h[2:4]}{h[0:2]}&'.upper()


def ass(caps, st):
    from fontTools.ttLib import TTFont
    f = TTFont(os.path.join(FONTS, FILES[st['font']])); o = f['OS/2']; k = (o.usWinAscent + o.usWinDescent) / f['head'].unitsPerEm    # libass sizes by line height, not by em
    # \an5 centres the line box; shift it so that the middle of the lower-case and capital letters sits on y
    cap = (getattr(o, 'sCapHeight', 0) or 700) / f['head'].unitsPerEm; mid = lambda em: em * ((o.usWinAscent - o.usWinDescent) / f['head'].unitsPerEm / 2 - cap / 2)
    head = f"""[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 2
ScaledBorderAndShadow: yes
Kerning: yes
YCbCr Matrix: TV.709

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Cap,{st['font']},{st['size'] * k:.2f},&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,{st['outline']},0,5,20,20,20,1
Style: Shade,{st['font']},{st['size'] * k:.2f},&H50000000,&H50000000,&H50000000,&H50000000,0,0,0,0,100,100,0,0,1,{st['outline'] + 3},0,5,20,20,20,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    ev = []; hi = bgr(st['highlight'])
    for n, c in enumerate(caps):
        a, b = ass_time(c['start']), ass_time(c['end']); em = c['size']; y = st['y'] - mid(em)
        fs = '' if em == st['size'] else f'\\fs{em * k:.2f}'
        pop = '' if c['start'] == 0 else f'\\fscx92\\fscy92\\t(0,{POP},\\fscx100\\fscy100)'          # frame 0 is never mid-move
        ev.append(f'Dialogue: 0,{a},{b},Shade,,0,0,0,,{{\\an5\\pos(540,{y + 5:.1f})\\blur7{fs}{pop}}}{c["text"]}')
        out = []
        for i, (word, s) in enumerate(c['words']):
            on = int(round((s - c['start']) * 1000)); off = int(round((c['words'][i + 1][1] - c['start']) * 1000)) if i + 1 < len(c['words']) else None
            tag = f'\\1c{hi}' if i == 0 else f'\\1c&HFFFFFF&\\t({on},{on + 1},\\1c{hi})'
            if off is not None: tag += f'\\t({off},{off + 1},\\1c&HFFFFFF&)'
            out.append(f'{{{tag}}}{word}')
        ev.append(f'Dialogue: 1,{a},{b},Cap,,0,0,0,,{{\\an5\\pos(540,{y:.1f}){fs}{pop}}}{" ".join(out)}')
    return head + '\n'.join(ev) + '\n'


BOUNCE = [(0, 58, 74), (65, 112, 128), (130, 109, 90), (195, 95, 106), (265, 102, 98), (330, 100, 100)]      # ms, width %, height %


def ass_words(caps, st):
    """Same file as ass(), but each word squashes, overshoots, tips to one side and settles, like a rubber stamp."""
    from fontTools.ttLib import TTFont
    f = TTFont(os.path.join(FONTS, FILES[st['font']])); o = f['OS/2']; u = f['head'].unitsPerEm; k = (o.usWinAscent + o.usWinDescent) / u
    cap = (getattr(o, 'sCapHeight', 0) or 700) / u; mid = lambda em: em * ((o.usWinAscent - o.usWinDescent) / u / 2 - cap / 2)
    head = ass([], st); ev = []
    for n, c in enumerate(caps):
        a, b, em = ass_time(c['start']), ass_time(c['end']), c['size']; y = st['y'] - mid(em); tip = (4 if n % 2 else -4) if len(c['text']) < 9 else (2 if n % 2 else -2)
        if c['start'] == 0: move = ''                                                                   # frame 0 is never mid-move
        else:
            t, w, h = BOUNCE[0]; move = f'\\fscx{w}\\fscy{h}\\frz{tip * 2}'
            for (t0, _, _), (t1, w, h), z in zip(BOUNCE, BOUNCE[1:], (-tip, tip * .6, -tip * .3, tip * .1, 0)): move += f'\\t({t0},{t1},\\fscx{w}\\fscy{h}\\frz{z:g})'
        fs = f'\\fs{em * k:.2f}'
        ev.append(f'Dialogue: 0,{a},{b},Shade,,0,0,0,,{{\\an5\\pos(540,{y + 9:.1f})\\blur9{fs}{move}}}{c["text"]}')
        ev.append(f'Dialogue: 1,{a},{b},Cap,,0,0,0,,{{\\an5\\pos(540,{y:.1f}){fs}\\1c{bgr(c["color"])}{move}}}{c["text"]}')
    return head + '\n'.join(ev) + '\n'


def write(vid, out=None):
    caps, st, dur = captions(vid); out = out or os.path.join(ROOT, 'out', vid); os.makedirs(out, exist_ok=True)
    open(os.path.join(out, 'captions.ass'), 'w').write((ass_words if st.get('mode') == 'word' else ass)(caps, st))
    open(os.path.join(out, 'captions.srt'), 'w').write('\n'.join(f'{i + 1}\n{srt_time(c["start"])} --> {srt_time(c["end"])}\n{c["text"]}\n' for i, c in enumerate(caps)))
    json.dump({'style': st, 'duration': dur, 'captions': caps}, open(os.path.join(out, 'captions.json'), 'w'), indent=1)
    return caps, st, dur


if __name__ == '__main__':
    if len(sys.argv) < 2: raise SystemExit(__doc__)
    caps, st, dur = write(sys.argv[1])
    if '--show' in sys.argv:
        for c in caps: print(f'{c["start"]:6.2f} {c["end"]:6.2f} {c["end"] - c["start"]:5.2f}s {c["w"]:4d}px  {c["text"]}')
    print(f'{sys.argv[1]}: {len(caps)} captions, {st["font"]} {st["size"]} px, widest {max(c["w"] for c in caps)} px, shortest {min(c["end"] - c["start"] for c in caps):.2f} s')
