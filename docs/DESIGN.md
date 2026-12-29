# Look and motion

The menus look like the banner of the game: a sticker comic at night. Colours, fonts and shared parts are in `src/app/globals.css`, the hub in `src/app/(hub)/hub.css`, the battle menus in `src/components/modes/modes.module.css`.

## Rules
- **Ink rim:** cards, buttons and fields have a border in `--ink` (3–4 px) and a darker lower edge. No thin grey lines, no glass.
- **Lettering:** titles use `--font-display` (Lilita One) with an ink rim: `-webkit-text-stroke` plus `paint-order: stroke fill`. Text to read uses `--font-body` (Nunito). Both are bundled under the Open Font License (`src/app/fonts`).
- **Colours by meaning:** red `--attacker`, blue `--defender`, yellow `--accent` for the main button and points. A screen has one yellow button.
- **Icons:** `GameIcon`, never emojis in navigation.
- **City map:** `src/meta/cityMap.ts` makes streets, river, parks and roads from the name of the city; `src/components/hub/CityMap.tsx` draws them.
- **Menu:** the columns are `MENU` in `src/components/shell/Nav.tsx`; keep them about the same length.
- **Pictures:** fighters are always drawn by the game itself (`menuFigure.ts`), so cosmetics and new characters show up everywhere: `LobbyStage`, `ModeArt`, `FighterFigure`.
- **Battle display:** plates and bars come from `src/game/render/hudArt.ts`, fonts from `fonts.ts`.

## Motion
Movement has a reason: it shows what changed, or it answers the player.

| Where | What |
|---|---|
| Lobby | Rivals run in and are knocked away; a tap makes the boss strike |
| New page | Ink strokes cross the screen |
| Mode cards | The fighters start moving on hover or focus |
| Rewards, purchases, wins | Points fly to the counter, confetti, an item is unveiled |
| Battle | A hit leaves a white trail in the health bar; announcements slam in |

- Every animation stops with **Settings → Accessibility → Menu animations** or the system setting for reduced motion. CSS follows `html[data-motion='off']`; canvas code asks `useMotion()` or `motionNow()`.
- Use `backwards` as fill mode for entrances. A transform that stays behind would trap the full-screen battle of `/online` inside the page.
- Buttons must not move while they wait for a click: let their glow pulse, not their size.

## Loading screen and film

Opening `/` or `/play` shows a painted loading screen, then a ten second film, then the lobby. Once per visit (browser tab); direct links to other pages open at once.

- **Decision:** `INTRO_SCRIPT` in `components/fx/introStore.ts` runs before the first paint and sets `<html data-intro>`. Without the script or without storage nothing shows, and if the page never starts it gives way after 15 seconds.
- **Bar:** real progress of fonts, pictures, account and film. At least 1.6 seconds, at most 9; if the film is not there by then, the lobby opens without it.
- **Sound:** the film uses the volume of the settings. Most browsers allow sound only after a click, so it then plays silently with a "Turn on sound" button.
- **Ways out:** Skip, Escape, or the end of the film. **Settings → Game → Intro video** switches the film off. Reduced motion, "Menu animations" off and data saver show the picture only.
- **Dialogs** that open by themselves must wait for `useIntro()` to be false; they would lie over the film.

The pictures and the film are drawn by the game's own code: `tools/intro` films real battles between computer players through the renderer and writes `public/intro`. After changing fighters or rooms, make them again:

```
npm i --prefix some/folder playwright-core mp4-muxer
INTRO_MODULES=some/folder/node_modules node tools/intro/make.mjs art film
```
