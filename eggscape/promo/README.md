# Promo shorts toolkit

Records the real game while the test bot plays it, then cuts the recordings into vertical shorts
(1080x1920, 60 fps) for Instagram Reels and YouTube Shorts. Nothing in the game is changed by this folder.

## What is real and what is added

- **Real:** every gameplay picture and every game sound. The recorder runs the game's own dev build and its own
  code, with real touch events on the rings. The hand that follows the touch, the "Eggcellent!" style pop-ups and
  the result screens are drawn by the game itself.
- **Not a phone capture:** the game is drawn off-screen in Node (no browser, no device), one frame every 1/60 s.
- **Added by the editor:** the hook text, captions, stamps, badges, confetti, zooms, shakes, the closing card,
  a few extra sound effects (made with maths in `audio.mjs`) and the spoken lines.
- **Voice:** an AI voice (Kokoro, voice `af_heart`) made on the machine by `voice.py`. It is not a human recording.
- **Music:** the game's own music, rendered from `src/audio.js` by `music.mjs`.

## Set up

```sh
cd eggscape && npm ci && node tools/build.mjs --target web --dev   # the dev build the recorder loads
cd promo && npm install                                            # jsdom, @napi-rs/canvas, node-web-audio-api
```

ffmpeg must be on the path. Large files (takes, music, voice, finished cuts) go to `promo/work/`, which is not in git.

## Record a level

```sh
node rec.mjs <level> <name> [easy|medium|hard] [bad moves or -] [seconds cap]
MUSIC=0 node rec.mjs 12 w12 medium                # full take with the game's sound effects, no music
FAST=1 node rec.mjs 12 scan12 medium              # quick try with no video, to see if the bot wins
DEPTH2=1 MUSIC=0 node rec.mjs 2 w2win easy        # the bot looks two moves ahead (slower, wins more)
node info.mjs w12                                 # the take's timeline: saves, cracks, win, finger strokes
```

A take is `work/takes/<name>.mp4`, `.full.wav` and `.json` (events with times).

## Music and voice

```sh
node music.mjs '{"tune":"strut"}' 75 work/music/strut.wav
python3 voice.py            # every line in voice-lines.json to work/vo/<key>.wav
python3 voice.py e6 e7      # only some lines
```

## Cut a video

Each file in `specs/` is one video: which parts of which takes, the text, the sounds.

```sh
node specs/v1.mjs preview   # still pictures at the listed times, to check the layout
node specs/v1.mjs           # the finished MP4 in work/cuts/
```

The sound is mixed to about -14 LUFS. Text stays inside the area that the two apps do not cover with buttons.

## The game's name

The closing card and the voice leave the name off for now. To put a name on the card:

```sh
NAME="New Name" node specs/v1.mjs
```

A spoken name needs a new line in `voice-lines.json` and one `say(...)` change in the spec.

## The six videos

| Spec | Level(s) | What it is |
| --- | --- | --- |
| v1 zero cracks | 12 | Perfect run with two snakes, cut tight |
| v2 looks easy | 2 | A lost run on the normal setting, then a won run on the easy setting |
| v3 how it plays | 3 | One level almost uncut, with the rules spoken |
| v4 sound on | 4 | No voice, the game's own sound up front |
| v5 one rule | 3, 32, 19, 4, 12 | Quick tour of ice, snakes, a monkey and portals |
| v6 five for five | 12 | Six second loop of five eggs landing |
