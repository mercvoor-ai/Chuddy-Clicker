"""The outlier learner: which video is beating the others at the SAME age, what does only it have, what to test next.
    python3 learn/learn.py add stats.json      merge a saved get_post_metrics answer (with or without samples) into history.json
    python3 learn/learn.py                     score everything, write learn/REPORT.md, change the template when a new best appears
    python3 learn/learn.py --dry               same, but never changes the template
videos.json holds what each video IS (length, format, topic...). history.json holds [time, views, likes] readings.
Rules: views are only compared at equal age. A video below UNSEEN views was never tested, so it says nothing about its format.
"""
import json, os, statistics as st, sys
from datetime import datetime
D = os.path.dirname(os.path.abspath(__file__)); P = lambda f: os.path.join(D, f)
UNSEEN, SETTLE, PUSH, TAKEOVER_AGE, MATURE = 100, 3, 1.8, 24, 8      # views; hours; times the usual; hours before a video may become the template; hours before it counts as evidence (younger than that they all sit near 1,000)
FEATURES = ['medium', 'topic', 'format', 'options_in_frame_one', 'loops', 'number_contrast', 'length', 'hashtags']
ts = lambda s: datetime.fromisoformat(s.replace('Z', '+00:00')).timestamp()
load = lambda f: json.load(open(P(f)))


def add(path):
    raw = json.load(open(path)); H, meta = load('history.json'), load('videos.json'); rows = raw.get('data', raw); n = 0; new = []
    for r in rows:
        i = r['platformPostId']; seen = {x[0][:16] for x in H.setdefault(i, [])}
        now = raw.get('pulledAt') or datetime.utcnow().strftime('%Y-%m-%dT%H:%M:%SZ')
        for s in r.get('samples') or [{'syncedAt': r.get('syncedAt', now), **r['metrics']}]:
            if s['syncedAt'][:16] not in seen and s.get('views') is not None: H[i].append([s['syncedAt'][:19].rstrip('Z') + 'Z', s['views'], s.get('likes')]); n += 1
        H[i].sort()
        if i not in meta['videos']: meta['videos'][i] = {'title': r.get('title') or '?', 'published': r['publishedAt'], **{k: None for k in ('seconds', 'topic', 'medium', 'format', 'options_in_frame_one', 'loops', 'number_contrast', 'hashtags', 'built_from', 'watch')}}; new.append(i)
    json.dump(H, open(P('history.json'), 'w')); json.dump(meta, open(P('videos.json'), 'w'), indent=1); print(f'{n} new readings', f'| describe these in videos.json: {new}' if new else '')


def views_at(h, pub, age):
    """Views at an age in hours, on the straight line between two readings. None when we have no reading that old."""
    pts = [(0, 0)] + [((ts(a) - ts(pub)) / 3600, v) for a, v, _ in h]
    for (a, x), (b, y) in zip(pts, pts[1:]):
        if a <= age <= b: return None if a == 0 and b > 12 and age < b - .1 else x + (y - x) * (age - a) / ((b - a) or 1)      # a first reading days later says nothing about day one


def score(meta, H):
    out = {}
    for i, v in meta['videos'].items():
        h = H.get(i)
        if h: out[i] = {'id': i, 'v': v, 'views': h[-1][1], 'likes': h[-1][2] or 0, 'age': (ts(h[-1][0]) - ts(v['published'])) / 3600}
    for i, s in out.items():
        s['stage'] = 'too new' if s['age'] < SETTLE else 'never shown' if s['views'] < UNSEEN else 'tested'
        peers = [x for j, o in out.items() if j != i and o['views'] >= UNSEEN and (x := views_at(H[j], o['v']['published'], s['age']))]
        s['peers'] = len(peers); s['ratio'] = s['views'] / st.median(peers) if len(peers) >= 2 else None
        a, b = views_at(H[i], s['v']['published'], 4.2), views_at(H[i], s['v']['published'], 24)
        s['legs'] = b / a if a and b else None                                   # how much it grew after the first test
        if s['stage'] == 'tested' and s['ratio'] and s['ratio'] >= PUSH: s['stage'] = 'PUSHED AGAIN'
    return out


def feature(v, f):
    if f == 'length': return None if not v.get('seconds') else 'under 25 s' if v['seconds'] < 25 else '25 to 40 s' if v['seconds'] <= 40 else 'over 40 s'
    return v.get(f)


def causes(S, star, H):
    """For each thing the best video has: do other tested videos have it too, and how did they do against the winner AT THEIR AGE?"""
    pub = star['v']['published']; share = lambda s: 100 * s['views'] / (views_at(H[star['id']], pub, s['age']) or star['views'])
    rest = [s for s in S.values() if s is not star and s['views'] >= UNSEEN and s['age'] >= MATURE]; rows = []
    for f in FEATURES:
        val = feature(star['v'], f)
        if val is None: continue
        same = [share(s) for s in rest if feature(s['v'], f) == val]; other = [share(s) for s in rest if feature(s['v'], f) not in (val, None)]
        top = max(same, default=0)
        verdict = 'only the winner has it: could be the cause, test it' if not same else f'not enough alone: {len(same)} other(s) had it, best reached {top:.0f}% of the winner' if top < 100 / PUSH else f'could matter: another one with it reached {top:.0f}%'
        rows.append((f, val, len(same), f'{st.median(same):.0f}%' if same else None, f'{st.median(other):.0f}%' if other else None, verdict))
    has = [(f, feature(star['v'], f)) for f in FEATURES if feature(star['v'], f) is not None]
    combos = [(f, x, g, y) for k, (f, x) in enumerate(has) for g, y in has[k + 1:] if not any(feature(s['v'], f) == x and feature(s['v'], g) == y for s in rest)]
    return rows, combos


def plan(meta, star):
    v = star['v']; base = f'{v["format"]}, about {v["seconds"]} s, {v["options_in_frame_one"]} labelled options in frame one, one number each, a flip, a loop'
    return base, [('Same topic, same format', f'another {v["topic"]} {v["format"]}. If this wins and the next one does not, the TOPIC is the engine'),
                  ('New topic, same format', f'everything else copied. If this wins too, the FORMAT is the engine'),
                  ('Same topic, new format', f'a {v["topic"]} video that is not a {v["format"]}, same length. Separates topic from format')]


def main(dry):
    meta, H = load('videos.json'), load('history.json'); S = score(meta, H); T = meta['template']
    ok = [s for s in S.values() if s['age'] >= TAKEOVER_AGE and s['views'] >= UNSEEN]; msg = 'unchanged'
    for s in sorted(ok, key=lambda s: -s['views']):                              # new best: more views than the template had at the same age
        was = views_at(H[T], S[T]['v']['published'], s['age']) if s['id'] != T else None
        if s['id'] != T and (s['views'] > S[T]['views'] or (was and s['views'] > was * 1.15)):
            msg = f'NEW TEMPLATE: "{s["v"]["title"]}" beat "{S[T]["v"]["title"]}" ({s["views"]:,} views at {s["age"]:.0f} h' + (f', the old one had {was:,.0f})' if was else ')')
            T = s['id']
            if not dry: meta['template'] = T; meta.setdefault('past_templates', []).append([datetime.utcnow().strftime('%Y-%m-%d'), msg]); json.dump(meta, open(P('videos.json'), 'w'), indent=1)
            break
    star = S[T]; L = ['# Outlier report', '', f'Template: **{star["v"]["title"]}**, {star["views"]:,} views. {msg}.', '', '| Video | Views | Age | vs others at the same age | Growth, hour 4 to 24 | Like rate | Stage |', '|---|---|---|---|---|---|---|']
    for s in sorted(S.values(), key=lambda s: -s['views']): L.append(f'| {s["v"]["title"]} | {s["views"]:,} | {s["age"]:.0f} h | ' + (f'{s["ratio"]:.1f}x of {s["peers"]}' if s['ratio'] and s['views'] >= UNSEEN else '-') + ' | ' + (f'{s["legs"]:.1f}x' if s['legs'] and s['views'] >= UNSEEN else '-') + f' | {100 * s["likes"] / max(1, s["views"]):.2f}% | {s["stage"]} |')
    dead = [s for s in S.values() if s['stage'] == 'never shown']
    rows, combos = causes(S, star, H)
    L += ['', f'{len(dead)} of {len(S)} videos are over {SETTLE} hours old with under {UNSEEN} views, so they never got a real test audience. They are left out of everything below: they say nothing about their format.', '', '## What the winner has', '', f'Percentages are views against the winner when it was the same age. Videos younger than {MATURE} hours are left out.', '', '| Thing | Value | Others with it | How they did | How the rest did | Verdict |', '|---|---|---|---|---|---|']
    L += [f'| {f.replace("_", " ")} | {v} | {n} | {a or "-"} | {b or "-"} | {w} |' for f, v, n, a, b, w in rows]
    if combos: L += ['', 'Pairs that only the winner has: ' + '; '.join(f'{f} {x} + {g.replace("_", " ")} {y}' for f, x, g, y in combos) + '.']
    base, tests = plan(meta, star); L += ['', '## Next batch: change one thing at a time', '', f'Skeleton: {base}.', ''] + [f'{k}. **{a}:** {b}.' for k, (a, b) in enumerate(tests, 1)]
    kids = [s for s in S.values() if s['v'].get('built_from') == T and s['views'] >= UNSEEN]
    if kids: L += ['', '## Copies of the template so far', ''] + [f'- {s["v"]["title"]}: {s["views"]:,} views at {s["age"]:.0f} h (the template had {views_at(H[T], star["v"]["published"], s["age"]) or 0:,.0f} at that age)' for s in kids]
    open(P('REPORT.md'), 'w').write('\n'.join(L) + '\n'); print('\n'.join(L))


if __name__ == '__main__':
    if len(sys.argv) > 2 and sys.argv[1] == 'add': add(sys.argv[2])
    else: main('--dry' in sys.argv)
