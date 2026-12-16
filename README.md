# Treasure Rush

An original HTML5 2.5D side-scrolling action platformer. You play a treasure hunter with a spark blaster. You fight through twenty levels across eight lands, hunt for hidden relics and secret areas, and claim each level's glowing treasure chest.

The game is built with plain HTML5, CSS3 and vanilla JavaScript (ES modules) on a Canvas 2D renderer. There is no framework, no backend and no build step.

## Play locally

Any static file server works:

```
python3 -m http.server 8080
```

Then open http://localhost:8080. The game must be served over http(s) because ES modules don't load from `file://`.

## Controls

| Action | PC | Mobile / tablet (landscape) |
| --- | --- | --- |
| Move | A / D or Left / Right arrows | Left and right buttons on the control bar |
| Jump | Space (also W or Up) | Jump button on the control bar |
| Aim | Mouse | Automatic (Fire aims at the nearest raider) |
| Shoot | Left click (also J, K, F or Enter) | Fire button |
| Pause | Esc (or P) | Pause button, top right |

- On phones and tablets the buttons sit on their own bar under the game, so they never cover the play area. Settings > Button size makes them bigger.
- Hold Jump to jump higher.
- When you aren't aiming with the mouse, the blaster gently aims at the nearest raider in view.
- The blaster runs on energy. If you fire nonstop it overheats for about a second.

## What's in the game

### Levels

There are 20 hand-built levels. Each has its own art, hazards, music, weather, a secret area, a hidden relic and a final treasure chest.

1. **Ancient Forest:** water pools, a tunnel hidden in the plateau.
2. **Desert Ruins:** quicksand, crumbling stones, a stepped pyramid.
3. **Frozen Mountains:** slippery ice, falling icicles, a tall climb.
4. **Abandoned Factory:** saw blades, flame jets, moving platforms, toxic sludge.
5. **Underground Caves:** darkness lit only by your blaster and torches, glowing water.
6. **Lost Temple:** lava, flame traps, moving saw blades.
7. **Military Outpost:** searchlights, mines, explosive barrels, two elite commanders.
8. **Forgotten Island:** cliffs, sea spray, the final gauntlet of elites.
9. **Twilight Jungle:** the forest at night, fireflies, a hollow root mound.
10. **Scorched Canyon:** lava below, crumbling stones, a red mesa tunnel.
11. **Glacier Pass:** ice, icicles, an ice cave right through a boulder.
12. **Steam Foundry:** lava vats, saws, flame jets, a loose floor panel.
13. **Crystal Caverns:** darkness, crystal light, a chamber under the tunnel floor.
14. **Sunken Temple:** flooded halls, flame jets, a drowned altar.
15. **Storm Fortress:** rain, mines, cover troopers, a gate tower stash.
16. **Coral Lagoon:** reef hopping over deep water, a grotto in the reef wall.
17. **Haunted Hollow:** a dark forest with toxic pools, a crypt in the mound.
18. **Volcano Forge:** lava, flame jets, saws, the great anvil.
19. **Blizzard Peak:** a snowstorm climb, icicle halls, a buried hut.
20. **Raider Stronghold:** the final fortress, with five elites.

Levels 9 to 20 reuse the eight lands' tiles with new colours, music and layouts. Raiders get tougher each level, more slowly after level 8 so the last levels stay fair.

### Enemies

There are five types. Their health, fire rate and bullet speed rise level by level.

- **Guards:** hold a spot and fire.
- **Patrollers:** walk a beat.
- **Rushers:** charge and leap at you.
- **Cover troopers:** duck behind their shield and block shots from the front.
- **Elites:** armored, and take less damage from the front. They fire in one straight line at a time, rotating three kinds of shot: one big slow orb, a quick burst of three needles, or two weaving waves.

Every enemy shows a health bar and flashes before firing, so you get a fair warning.

### Progression

- Coins, gems, hearts and one relic per level.
- 1 to 3 stars per level: one for finishing, one for collecting 70% of the coins, and one for finding the relic.
- Score adds a time bonus and a no-damage bonus.
- Finishing a level unlocks the next one. Saves from the 8-level version open level 9 if level 8 was finished.
- Game over: **Continue from checkpoint** puts you back at the last checkpoint you touched with full hearts, keeping the coins, gems, relic and secrets you already collected. **Restart level** starts the level over.
- The **Armory** spends coins on more hearts, more blaster damage and faster fire.
- Progress (unlocked levels, stars, relics, best scores, coins, upgrades and settings) is saved in `localStorage` under `treasure-rush-save-v1`.

### Menus

- Main menu, level select, Armory and Settings.
- Settings covers music and sound volume, graphics (Auto/High/Low), screen shake, auto-fire, and resetting progress.
- Pause, level complete (the reward screen), game over and a final "all treasures claimed" screen.
- The game pauses automatically when the tab is hidden or the window loses focus.
- On phones in portrait it asks you to rotate the device.

## Poki SDK integration

The official SDK is loaded from Poki's CDN in `index.html` (`https://game-cdn.poki.com/scripts/v2/poki-sdk.js`). All calls go through `js/core/poki.js`, which keeps the game fully playable when the SDK is missing, blocked by an ad blocker, or slow.

- `PokiSDK.init()` runs at boot, with a 5 second timeout. The game continues on success or failure.
- `gameLoadingFinished()` is called once the main menu is ready.
- `gameplayStart()` is called when a level begins or play resumes after pause or revive.
- `gameplayStop()` is called on pause, level complete, game over, and when returning to menus.
- `commercialBreak()` runs only between levels, or when you continue from a checkpoint after a game over, when you start a level from the map or press Next or Retry. It is never shown during play. Restarting from the pause menu skips it.
- `rewardedBreak()` is always optional and only for bonus rewards:
  - Double the coins on the level-complete screen.
  - Revive right where you fell on the game-over screen (once per attempt).
  - +100 coins in the Armory.

  The reward is given only when the SDK reports success. Declining or failing an ad never blocks progress.
- During any ad, sound is muted, the game is frozen and input is disabled. Everything is restored when the ad ends.
- No other ad network is used.

### Testing flags

- `?devads=1` simulates ads with a short black overlay so the ad flow can be tested without the SDK.
- `?pokiDebug=1` turns on the Poki SDK's debug mode.

Before submitting to Poki, check the flow with the Poki Inspector (https://inspector.poki.dev).

## Tests

```
npm test
```

This runs two Node scripts. They need no dependencies, only Node 18+.

- `tools/smoke.mjs` builds and plays every level headlessly with a simple bot, drawing frames into a fake canvas. It fails on any exception or invalid drawing call (NaN positions, bad colors).
- `tools/reach.mjs` uses the real player physics to explore every spot the hero can stand on. It checks that every level's chest, relic, checkpoints and secret area can be reached without taking damage, and that there are no spots that trap the player away from the chest.

## Project layout

```
index.html          page, Poki SDK tag, HUD / touch / menu containers
css/style.css       layout, HUD, menus, touch controls (scales with the 16:9 stage)
js/main.js          entry point
js/game.js          loop, canvas sizing, game states, Poki flow, saving
js/config.js        tuning constants, upgrades, scoring
js/core/            math, canvas helpers, input, audio (WebAudio synth), Poki wrapper, save
js/art/             procedural backgrounds, tiles and characters (all drawn in code)
js/entities/        player, enemies, projectiles, pickups, hazards, particles, physics
js/world/           themes, level builder, the 8 level maps, tile map and collision, Level runtime
js/ui/ui.js         HUD and all menus
tools/              headless tests
```

## Assets and licenses

Treasure Rush uses **no third-party assets**:

- All graphics (characters, enemies, tiles, parallax backgrounds, effects, icons) are drawn in code with Canvas 2D, CSS and inline SVG.
- All sound effects and music are synthesized at runtime with the Web Audio API.
- No external fonts are loaded; the game uses the device's system fonts.

The only external script is the official Poki SDK.

## Publishing on Poki

Run `npm run build:poki` to make `dist/treasure-rush-poki.zip`. See [POKI.md](POKI.md) for the checklist and submission steps.
