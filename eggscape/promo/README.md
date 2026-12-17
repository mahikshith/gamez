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
- **Voice:** an AI voice (Kokoro, an even mix of the voices `af_heart` and `af_sarah`) made on the machine by `voice.py`. It is not a human recording.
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

## Filming only the parts you need

A full take films the whole run at full size, which is slow. The faster way is a scan and a replay:

```sh
FAST=1 node rec.mjs 12 M12 medium - 110         # the bot plays level 12 once, small and quick: work/scan/M12.json and .mp4
node replay.mjs M12 m12 6.1-17.6,48.5-58.5      # the same touches again, filming only those seconds at 1080 by 1920
```

The scan keeps every touch the bot made. The replay sends the same touches at the same moments, so the run comes out the same,
and it prints MATCH when the result equals the scan's. The takes land in `work/takes/` as `m12-1`, `m12-2` and so on.

To play with a hen outfit or an egg look worn, give the scan a save to start from. The replay uses the same save:

```sh
SAVE_EXTRA='{"henSkin":"firefighter","henSkins":["classic","firefighter"],"skin":"galaxy","skins":["classic","galaxy"]}' FAST=1 node rec.mjs 12 M12 medium - 110
```

`shoprec.mjs` films the game's own shop with real touches on a save that was given in-game coins. No real-money button is pressed.

## The look of the videos

`kit.mjs` and `comp.mjs` hold the shared look: the opening text, captions, stamps, comic pop-ups on saves and breaks
(taken from the take's own event list), confetti and the closing card. The closing card reads "More levels. More villains."
with a "Download it on Play Store" button. `DUMP_VO=1 node specs/v1.mjs` lists a video's spoken lines with their times.

## The twenty videos

| Spec | Level(s) | What it is |
| --- | --- | --- |
| v1 zero cracks | 12 | Perfect run with two snakes, cut tight |
| v2 looks easy | 2 | A lost run on the normal setting, then a won run on the easy setting |
| v3 how it plays | 3 | One level almost uncut, with the rules spoken |
| v4 sound on | 4 | No voice, the game's own sound up front |
| v5 one rule | 3, 32, 19, 4, 12 | Quick tour of ice, snakes, a monkey and portals |
| v6 five for five | 12 | Six second loop of five eggs landing |
| v7 not just circles | 5, 9 | Hexagon and square rings |
| v8 boom guard | 8 | A guard that throws bombs, perfect run |
| v9 power-ups | 3, 12, 32, 4 | Twin orb, freeze, red flame, stone shell, glow chick |
| v10 meet the villains | 18, 35, 34, 52, 63 | Frog, penguin, octopus, salamander, eagle |
| v11 octopus | 34 | The octopus that carries eggs off |
| v12 boss king crab | 91 | A boss fight |
| v13 worlds | nine levels | A few seconds from each of nine worlds |
| v14 chicks | 4, 40, 63, 82, 52 | Chicks that hatch from orbs |
| v15 under the sea | 82 | The underwater world, where eggs float up |
| v16 the shop | shop, 8 | The shop, then level 8 with the bought outfit and egg look worn |
| v17 dress your hen | shop, 8 | Hen outfits, shown worn in level 8 |
| v18 egg looks | 8, shop | Four egg looks in the same level |
| v19 villain brawl | 12 | A full run with two snakes and a bomb guard, galaxy eggs, firefighter outfit |
| v20 the last boss | 111 | A full run of the last boss, robot eggs, royal outfit |
