# Endless levels past 111: what the generator can do, and what it would take

2026-12-15. An experiment on its own branch: src/endless.js writes recipes, tools/endless.mjs proves them. Nothing is on
the map and nothing ships.

## How generation works today

Two generators already live in the game, and both recombine parts the road has shown. Neither draws new rings.

- **The twist mixer** (src/data/twists.js, mixLevel / dealMix): takes a road level's rings, empties its villains, and
  deals a twist rule (Freeze Frame, Lights Out), a cast of villains (9 land villains, 4 cleared pairs) and one mod
  (linked gears, a portal, moon gravity, gusts, thunder, a beam). It feeds the Daily Twist and Lucky Run from a proven deck.
- **The forge** (src/forge.js + tools/forge.mjs): writes each world's four trail levels (ids 5 to 8 of a world). A recipe
  turns five dials from a seed: vault, look, hurdles (shape, moving thorn, rule, mod, beam), cast, guard chicks. Every part
  costs one menace point and stop k has a budget (3, 3, 4, 4). The prover plays every candidate with the planner on Easy,
  Medium and Hard and keeps only full wins, with the clock set to the planner's Medium time x 1.45.

Limits of both:

1. **No new ring layouts.** Every level stands on one of the 60 core vaults, and the forge accepts only 30 of them
   (four rings or more, no boss arena, no portal; another world's vault only if round and plain).
2. **Power-ups are not a dial.** A vault keeps the orbs it was built with. Hatch chicks (glow, dash, swoop, bulk, pick)
   come only with the vault, or the glow lantern in Lights Out.
3. **Small cast.** 9 of about 25 villains can be dealt (CASTS). The sea, bayou and lab villains appear only as their own
   vault's villains ("keep"). Only 4 pairs are cleared (frog+snake, monkey with raccoon, penguin or rats).
4. **Fixed length.** The forge writes four stops a world; the budget table stops at 4 points.
5. **Proof is slow.** One planner play takes 20 s to 10 min. A level needs a probe and three modes.

Boosters (stone, golden, time, rewind, sponge, nest, snips, scare, laser) are the player's own and are never part of a
level. Every proof is made without them, so a booster can only make a proven level easier.

## Is the space big enough for endless play?

Yes, on paper. Counting every recipe the forge's own fit rules allow on its 30 vaults: **661,392 recipes**, about
**11.9 million** with the road's 19 looks, before the new power-up and chick dials multiply it again. Within the 3 to 5
point band a hard level should sit in, about 280,000 recipes.

The real limit is the proof, not the count. In this run only about a quarter of rolled recipes survived (below).

## What src/endless.js adds

- Level 111 + n for any n, its own seed per level, from everything the road has shown by its end (all 9 villains, all
  looks, the beam's kind taken from the look).
- **Power-up loadout** (new): the vault's plain power-up orbs are swapped for others (rockskin, hourglass, stone, frost,
  magnet, feather, spin, iron, shrink; with villains also shock, frostnova, pepper, decoy, laser) at the same proven
  spots, plus one more orb in a free spot. Flames, hatch orbs, water, warp, bubble and thunder stay where the vault put them.
- **Power-up chick** (new): an egg hatched from the start into a glow, dash, swoop, bulk or pick chick.
- A gift pays for one more point of menace, so help comes with a harder level.
- A vault with six rings or from the road's last third costs a point of its own.
- Neighbour rule: level n shares no vault, villain, rule or shape with the level kept at n - 1.
- A cheap fair-start screen (6 s of sim in all three modes, nobody touching anything) runs before any proof.

## The batch: levels 112 to 141

Run 1 climbed to 7 points and stacked hurdles: 2 of 30 levels proven. Run 2 capped the climb at 5 (the forge's own top),
counted the vault's weight, halved the rule rate and refused a beam or a stopped clock with two guard chicks.

Run 2: 360 recipes rolled, 89 thrown out by the fair-start screen, 68 played, **18 proven** on Easy, Medium and Hard.
Of the 50 lost: 27 lost the Medium probe, 21 timed out (the planner's search ran past 300 s, which is not proof of an
unwinnable level), 2 lost a later mode. The chain took 17 of the 18 (one clashed with its neighbour), with 13 gaps
where no candidate was proven before the run was stopped.

| Level | Name | Vault and look | Parts | Clock | Proof (Easy, Medium, Hard saved) | Hardness |
|---|---|---|---|---|---|---|
tried 68 proven 18 screened 89
{"timeout":21,"probe lost":27,"lost a mode":2}
| 112 | Twin-Gear Boom | vault L18, windmill look | pairs; bomb+tornado guard chicks; glow power-up chick; 5 eggs, save 4 | 60 s | 4/5, 5/5, 4/5 | 27.9 |
| 114 | Beam Twister | vault L74, storm look | moving thorn; laser beam; tornado guard chick; glow power-up chick | 95 s | 2/3, 2/3, 3/3 | 60.9 |
| 115 | Stormy Boom | vault L100, farm look | thunder; bomb guard chick | 70 s | 3/3, 3/3, 3/3 | 18.1 |
| 117 | Wild Honeycomb | vault L100, crystal look | snake; hex rings | 95 s | 3/3, 3/3, 3/3 | 28.6 |
| 118 | Windy Chameleon | vault L55, blizzard look | chameleon; gusts | 50 s | 3/3, 3/3, 3/3 | 17.7 |
| 119 | Windy Vault | vault L65, coop look | vault's own villains; gusts | 60 s | 2/3, 2/3, 2/3 | 34.1 |
| 120 | Wild Twister | vault L32, redbarn look | moving thorn; tornado+freeze guard chicks; dash power-up chick; 5 eggs, save 4 | 70 s | 4/5, 4/5, 5/5 | 34.4 |
| 121 | Wild Frost | vault L92, hayfield look | freeze+tornado guard chicks; power-up swap: stone, fire_red, hourglass | 55 s | 3/3, 3/3, 3/3 | 18.1 |
| 126 | Wild Penguin | vault L70, coop look | penguin; bomb guard chick | 60 s | 3/3, 3/3, 2/3 | 22.1 |
| 127 | Clockwork Twister | vault L53, blizzard look | gears; moving thorn; tornado+bomb guard chicks | 45 s | 3/3, 2/3, 2/3 | 26.9 |
| 129 | Windy Rat | vault L94, blizzard look | rats; gusts; bomb guard chick | 50 s | 3/3, 3/3, 2/3 | 21.5 |
| 130 | Twin-Gear Vault | vault L62, mushroom look | vault's own villains; pairs; 5 eggs, save 4 | 95 s | 5/5, 5/5, 5/5 | 30.5 |
| 133 | Frozen Eagle | vault L19, redbarn look | eagle; Freeze Frame; moon; freeze guard chick; power-up swap: fire_red, iron, rockskin; 5 eggs, save 4 | 90 s | 5/5, 5/5, 5/5 | 40.7 |
| 135 | Wild Bandit | vault L53, coop look | Bandit raccoon + monkey; bomb guard chick; 5 eggs, save 4 | 60 s | 5/5, 5/5, 5/5 | 23.2 |
| 137 | Frozen Chameleon | vault L18, farm look | chameleon; Freeze Frame; thunder; bomb guard chick; glow power-up chick; 5 eggs, save 4 | 85 s | 4/5, 5/5, 5/5 | 38.7 |
| 139 | Wild Rat | vault L70, coop look | rats + monkey; tornado guard chick | 60 s | 3/3, 3/3, 2/3 | 22 |
| 141 | Wild Serpent | vault L53, jungle look | snake + frog; moving thorn; tornado guard chick; pick power-up chick | 55 s | 2/3, 2/3, 2/3 | 39.3 |

Hardness is the repo's own score (tools/planner-curve.mjs: moves x 1.5 + planner time / 8 + star and Hard terms).

## Are they as hard as the end of the road?

Measured the same way against the hand-built levels 100 to 111:

| | Levels | Median hardness | Range | Median moves | Time used of the clock |
|---|---|---|---|---|---|
| Hand-built 100 to 111 | 12 | 26.2 | 14.9 to 47.6 | 13 | 68% |
| Endless 112 to 141 | 17 | 27.9 | 17.7 to 60.9 | 13 | 69% |

On average they sit level with the end of the road, and 10 of 17 are at or above its median (114 Beam Twister is the
hardest of all at 60.9). Two honest gaps:

- **The easy third.** 115, 118, 121, 126, 129, 135 and 139 score 17.7 to 23.2, below most of 100 to 111. A player who has
  beaten 111 would find them a step back.
- **No spikes like the hand-built ones.** The plain planner fails 4 of the 12 hand-built levels on Medium (Decoy Delta,
  Twin-Gear Foundry, Midnight Gearworks, Honeycomb Test Bay) that people beat. Only 2 of 17 endless levels resist it.
  The prover keeps what the planner wins, so it leans toward levels a strong bot finds comfortable.

## Plan: endless and safe

1. **Bake offline, deal on the phone.** The planner is far too slow to run on a phone. Prove levels in batches on a
   machine and ship them as data (like src/data/forged.js), 50 or 100 at a time. At this run's rate (one proven level
   every 5 minutes on 4 cores) 100 levels is about 8 hours of machine time, a script with no supervision.
2. **A difficulty floor.** Refuse a proven level whose hardness is below the 25th percentile of 100 to 111 (about 23),
   and make every fifth level a peak: it must need the planner's deeper search to win Medium.
3. **Grow menace past 5 hurdles by tempo, not stacking.** Past the cap, tighten the clock (x 1.35 instead of x 1.45)
   and let the menace engine's budget keep climbing (src/sim/menace.js already raises it with the level's id).
4. **New ring layouts.** A layout generator (ring count 4 to 6, gaps, thorns, pads with the spacing rules the road
   uses) behind the same prover is what turns "new mix of known vaults" into levels nobody has seen.
5. **A bigger cast.** Give the sea, bayou and lab villains CASTS specs with what their vault needs (water, shape), and
   clear more pairs on clips as the twist mixer's rule asks.
6. **Fill the gaps.** Keep rolling candidates for a level until one is proven, and give the Hard search a longer cap
   or a faster planner, so timeouts stop counting as losses.
7. **Keep the rails.** Fair-start screen, villains and powers only once met, neighbour rule, no signature repeated
   across trails, the daily deck and earlier endless levels, boosters left out of every proof.

## Run it

    node tools/endless.mjs show 1                    # level 112's candidates, nothing played
    node tools/endless.mjs build 30 --alts=6 --out=proof.json
    node tools/endless.mjs lay 30 --alts=6 --out=proof.json   # lay the chain from a stopped run
