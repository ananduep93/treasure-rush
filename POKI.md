# Publishing Treasure Rush on Poki

Checked against Poki's developer docs at developers.poki.com on 13 Dec 2026. Poki can change its rules, so re-read their pages before you submit.

## 1. Make the upload file

```
npm test
npm run build:poki
```

This creates `dist/treasure-rush-poki.zip` (about 72 KB) with `index.html` at the top of the zip. The build removes the local test switches (`?devads=1`, `?pokiDebug=1`, `?touch=1`) and stops with an error if the game would load anything from outside except the Poki SDK.

## 2. What the game already does for Poki's rules

| Poki rule | Status |
|---|---|
| Works on desktop, phones and tablets; touch controls on touch screens, keyboard hints on desktop | Done |
| Fills the screen on mobile (landscape); scales to any 16:9 size such as 640x360, 836x470, 1031x580 | Done. Width adapts from 4:3 to about 20:9, notch-safe. Phones held upright see a "turn your device" prompt and the game pauses |
| Poki SDK: `init`, `gameLoadingFinished`, `gameplayStart` on the first input, `gameplayStop` on pause, menus, level end and death | Done |
| `commercialBreak` before every return to gameplay (next level, restart, resume from pause) | Done. Poki decides how often an ad really shows |
| `rewardedBreak` only when the player chooses it; no reward if no ad played; no "ad blocked" message | Done |
| Reward buttons not green, with a 🎬 icon, continue button same size or bigger and above or beside them | Done (blue buttons, below the continue button) |
| Sound muted and controls frozen during ads | Done |
| Arrow keys, Space and mouse wheel don't scroll the page | Done |
| Playable with an ad blocker or without the SDK | Done |
| Progress saved (localStorage in try/catch) | Done |
| Esc or P pauses | Done |
| No outside links, no splash screens, no other ads | Done |
| Everything bundled, no outside requests | Done (checked by the build script) |
| Fast loading | Done: 72 KB zip, no images or sound files to download |
| Content fine for all ages, no blood | Done: cartoon blaster; defeated raiders get knocked back and disappear, with no blood |

## 3. What you still need to make

- **Thumbnail**: square, at least 628 x 628 px, full-bleed, no text, no frame, avoid the colour #83FFE7. Needed before the player fit test.
- **Animated thumbnail**: Poki asks for one from soft release; their page doesn't give the format.

## 4. Submitting (your steps)

1. Go to app.poki.dev/signin and sign in or create a Poki for Developers account. Read and accept their terms yourself.
2. Fill in Team settings (general info, contact, country).
3. Optional but useful: open inspector.poki.dev and drop in the `dist/poki` folder. Check the event log, load time, scaling tests and the mobile QR test on your phone.
4. In "Your games", add Treasure Rush, open Versions and choose "Upload New Version". Upload `dist/treasure-rush-poki.zip`.
5. Every version goes through content moderation.

## 5. What happens after

1. **Playtesting**: about 10 recorded sessions of real players, back within hours.
2. **Player fit test**: around 500 players over about 5 hours. Needs the thumbnail. A healthy result is 3+ minutes average play and 25%+ of plays over 3 minutes.
3. **Web fit test**: about 7 days on real Poki category pages.
4. **Final review**: a decision within 1 to 2 weeks. Poki's targets are 65%+ of visitors starting to play and 5+ minutes average playtime.
5. If green-lit, a global release follows over roughly 2 to 3 months. Poki asks for exclusivity on the open web (Steam, app stores and consoles are not affected).

## Not confirmed on Poki's pages

- Whether anyone can sign up or an invite is needed.
- Whether the upload must be a zip or a folder, and any size limit.
- Age or country rules for developer accounts and payouts.
- The animated thumbnail format.

Ask Poki on their Discord or at developersupport@poki.com if any of these block you.
