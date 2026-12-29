# The free practice copy for Fortnite: what is there, how fast, a first short training

Game: "Oneshot Royale", `https://github.com/EricSpencer00/fortnite-oneshot`, MIT licence, 9 MB, plain JavaScript. It opens in the browser without a window that is already on this Mac, from a folder, with nothing from the network. Code: `tools/oneshot/`. Python with Gymnasium and Stable-Baselines3 is not on this Mac, and nothing was installed; so the first training uses a simpler method in JavaScript (evolution strategy, 226 numbers). It is not the PPO training of point 10.3.

**Speed without a picture** (30 December 2026, M3, game steps of 1/30 s, the policy included): one page 9,194 steps a second = 306 s of game in one second; three pages 16,499 steps = 550 s of game. These were short matches (18 to 26 s of game, because the player dies early); long matches may be slower. Taking the drawing parts out for Node is not needed.

**What the player sees:** himself, the storm, chests and loot that he hears close by or sees, opponents in front of him that nothing hides. **What he does:** turn, look, walk, jump, aim, shoot, heal, pick up, through the same keys and mouse as a person. Building is not in yet.

**First training:** 1,200 matches in about 50 rounds. It then stopped by itself, because the Mac's load was no longer "OK". 60 matches it had not seen, against the game's own computer players at the level the page starts with:

| Player | Average place of 30 | Alive | Eliminations | Damage |
|---|---|---|---|---|
| stands still | 12.6 | 114 s | 0 | 0 |
| acts at random | 26.7 | 35 s | 0 | 0 |
| rules set by hand (the beginning) | 29.7 | 18 s | 0 | 12 |
| after the training | 11.8 | 117 s | 0 | 0 |

**What that means:** it learned to stay out of fights, no more. It is far better than its beginning and no better than standing still, with no elimination. This is the trick the plan warns about: points for a long life are easy to get without playing. The next training should go in steps, as the plan says: first loot (points only for things picked up), then shooting at one opponent close by, only then full matches, and staying alive should count little.

```
git clone --depth 1 https://github.com/EricSpencer00/fortnite-oneshot <folder>
node tools/oneshot/train.mjs speed <folder>
node tools/oneshot/train.mjs train <folder> --minutes 15 --out weights.json     ends by itself when ~/.claude/chat-priority/LOAD is not OK
node tools/oneshot/train.mjs test <folder> --weights weights.json --matches 50
```
