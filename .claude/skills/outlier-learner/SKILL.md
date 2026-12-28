---
name: outlier-learner
description: Learn from the YouTube channel's own numbers and pick the next videos. Use when asked why a video did well or badly, to find outliers, to "auto-learn", to recreate a winner, or before making any new Short for this channel.
---

# Outlier learner

The loop: pull numbers, find the video that beats the others at the same age, find what only it has, make three videos that change one thing each, repeat. When a new video beats the template, it becomes the template.

Work in `halo-shorts/`.

1. **Pull the numbers.** With the Zernio tools: `get_post_metrics` for the YouTube account, `include=samples`, up to 10 video ids a call. Save each answer as a JSON file and run `python3 learn/learn.py add <file>`.
2. **Describe new videos.** `add` lists the ones it does not know. Fill in their line in `learn/videos.json` (length, topic, medium, format, options in frame one, loop, number contrast, hashtags, `built_from`). Watch the video or its frames first, never guess: leave `null` when unknown.
3. **Add watch data when it exists.** Zernio operation `getInsightsMetrics` gives average percentage watched, and with `groupBy=retention, metrics=audienceWatchRatio` the retention curve. YouTube is about 3 days late with both. Put the percentage under `watch`.
4. **Score.** `python3 learn/learn.py` writes `learn/REPORT.md` and changes the template by itself when a new best appears (`--dry` never changes it).
5. **Plan.** Take the three tests at the end of the report. One change per video, everything else copied from the template.
6. **Make them** with the versus kit (`src/films/_vs.js`), one-word captions (`"mode": "word"` in `cues/<id>.captions.json`) and `python3 src/build.py <id> --qa`. Set `built_from` to the template's id.
7. Posting needs the user's go-ahead.

## Reading it honestly
- Compare at equal age only. The script does; do the same when talking about it.
- Under 100 views after 3 hours means it was never shown. That says nothing about the video.
- Almost every video that gets shown reaches about 1,000 to 1,500 views. An outlier is one that keeps climbing after that.
- Like rate has not predicted views here: the best video has one of the lowest.
- One winner is luck until a copy wins too. Say so.

`learn/REFERENCE-REELS.md` has the pacing notes from reels the user likes. `learn/HASHTAGS.md` has the hashtag and description rules.
