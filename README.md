# VeryDice

Ein Solo-Roguelike für das Handy: Du würfelst Kombinationen wie bei einem Pokerblatt, baust über einen Run deinen Würfelbeutel aus und legst Felder auf den Filz, auf die du zielst. Strategie entscheidet am meisten, Glück und Wurfgeschick würzen.

Grundlage ist die Würfel-Engine [DiceWork](https://github.com/krix/DiceWork) (echte 3D-Physik mit Rapier, three.js). Ihre Beschreibung steht weiter unten.

## Spielen

```bash
npm install
npm run dev        # Entwicklungsserver, auch vom Handy im selben WLAN erreichbar
npm run build      # dist/index.html – eine einzige Datei, offline spielbar
npm run test:game  # Tests der Spiellogik + Bot, der 2.000 Runs spielt
```

## Als App installieren (PWA)

VeryDice ist eine Progressive Web App: Manifest, Icons und ein Service Worker liegen in `public/`. Der Workflow `.github/workflows/pages.yml` baut das Spiel bei jedem Push auf `main` und veröffentlicht es auf GitHub Pages: **https://krix.github.io/VeryDice/**. Über diese Adresse lässt sich das Spiel am Handy über „Zum Startbildschirm hinzufügen“ installieren und läuft danach auch offline, im Hochformat und ohne Browserleiste. Als einzelne Datei (`dist/index.html` direkt geöffnet) funktioniert es weiterhin, dann aber ohne Installation.

Die Icons erzeugt `python3 scripts/make-icons.py`.

## Regeln in Kürze

- **Runde:** 4 Würfe und 3 Nachwürfe für die ganze Runde. Erreiche die Punkteschwelle.
- **Werfen:** Wischen (Richtung und Tempo zählen) oder „Werfen“ tippen.
- **Nachwerfen:** Würfel antippen (auf dem Tisch oder unten in der Leiste) = behalten. Die anderen werden neu geworfen, behaltene bleiben fest liegen.
- **Punkte:** (Grundwert + Augensumme + Boni) × (Multiplikator + Boni). Schiefe Würfel (★) sind Joker.
- **Würfel-Mods:** Im Laden lassen sich D6 verändern: Seiten überkleben (andere Zahl, ×2, Gold, Stern), zinken (echtes Zusatzgewicht in der Physik), Material (Blei, Gummi, Glas) und Gravur.
- **Run:** 8 Tische mit je kleiner Runde, großer Runde und Boss-Runde. Zwischen den Runden: Laden mit Glücksbringern, Würfeln, Runen und Feldern.
- **Endlosmodus:** Nach dem Sieg an Tisch 8 geht es auf Wunsch weiter, die Ziele wachsen dann immer schneller.
- **Schwierigkeit:** Leicht, Normal, Schwer (nach einem Sieg auf Normal) und Meister (nach einem Sieg auf Schwer, Boss auch in jeder großen Runde).
- **Tages-Run:** Jeden Tag ein fester Stil, ein geschenkter Glücksbringer, dieselben Bosse und dasselbe Ladenangebot. Die Würfel selbst bleiben Zufall und Geschick.
- **Speichern:** Der Run wird nach jeder Entscheidung im Browser gespeichert, auch die liegenden Würfel. Bestenliste und Fortschritt liegen ebenfalls nur auf dem Gerät.

Das vollständige Regelwerk liegt als Dokument im Projekt.

## Aufbau des Spiels

```
src/verydice/
  combos.js     Kombinationen erkennen, Joker auflösen
  scoring.js    Wertung mit Feldern, Runen und Glücksbringern (Schritt-für-Schritt-Liste)
  content.js    Glücksbringer, Felder, Bosse, Preise, Punkteschwellen – hier wird balanciert
  run.js        Ablauf eines Runs: Runden, Münzen, Laden
  storage.js    Spielstand, Fortschritt und Bestenliste (localStorage)
  menu.js       Startbildschirm, neuer Run, Bestenliste
  coach.js      geführte erste Runde
  scoreShow.js  Inszenierung der Wertung (Tempo, Zahlen, Ablauf)
  effects.js    Leuchten, Funken und Lichtblitz auf dem Tisch (three.js)
  sounds.js     Klänge der Wertung und Oberfläche
  art.js        Illustrationen als SVG: Glücksbringer, Bosse, Laden-Symbole
  clover.js     Kleeblatt-Form für Aufkleber, Laden und Würfelleiste
  tableView.js  Felder und Behalten-Ringe auf dem Filz (three.js)
  dieLook.js    Mods → Aussehen und Physik (Material, Zinken, Aufkleber-Decals)
  main.js       Spielsteuerung und Oberfläche
  ui/game.css
tests/verydice.mjs
```

Änderungen an der Engine gegenüber DiceWork: `DiceRoller.throwList()`, `DiceRoller.rethrow()` (behaltene Würfel bleiben eingefroren liegen) und `DiceRoller.restore()` (Würfel aus einem Spielstand), `Stage.setMood()` (Filzfarbe und Licht), `PhysicsWorld.setFrozen()`, `PhysicsWorld.setTilt()` sowie Material und Zusatzgewicht pro Würfel in `PhysicsWorld.addDie()`. Die alte Demo-Oberfläche (`src/main.js`) ist noch enthalten, wird aber nicht mehr geladen.

---

# Engine: DiceWork

A 3D simulation of real tabletop dice (D4, D6, D8, D10, D%, D12, D20) with physically accurate rolling. Runs in the browser on phones and desktops and is meant as the foundation for your own game.

- **Graphics:** [three.js](https://threejs.org) with PBR materials, crystal with refraction, dispersion and visible back facets, environment reflections, soft shadows and engraved numbers. The numbers are stored as a distance field and stay sharp at every zoom level. When nothing moves, the scene is rendered at full pixel density (up to 3×).
- **Physics:** [Rapier](https://rapier.rs) (Rust → WebAssembly), fixed time step at 960 Hz – verified to conserve energy
- **Sound:** synthesized impact sounds (Web Audio), depending on material and impact strength
- **No asset files:** textures, numbers and sounds are generated at runtime

## Quick start

```bash
npm install
npm run dev            # development server (also reachable from your phone on the same Wi-Fi)
npm run build          # dist/index.html – one self-contained file, playable offline
npm run test:fairness  # fairness test: thousands of throws without graphics + chi² test
                       # (gem cut: npm run test:fairness -- --cut gem)
npm run test:energy    # energy audit: finds unphysical "jumps"
npm test               # both
```

## Controls

| Action | Effect |
|---|---|
| Tap a die button | Add a die – it drops straight into the tray (max. 14) |
| "−" on a button (or long-press the button) | Remove a die of that kind |
| Tap a die on the table | Remove exactly that die, with "Undo" |
| "Roll" or tap a free spot | Default throw |
| Swipe across the table | Throw in the swipe direction, speed = swipe speed |
| Magnifier, top right | Auto zoom on/off: after a throw the camera moves in on the dice |
| Palette, top right | Dice design (Ivory, Obsidian, Ruby Crystal, Sapphire Glass, Jade, Brass, Mixed Colors) |

## What "physically accurate" means here

- **Real dimensions:** all units are cm, g and s. A D6 has 16 mm edges and is made of resin (1.2 g/cm³). Gravity is 981 cm/s².
- **Real shape:** the collision shape is the exact Minkowski sum of a polyhedron and a sphere (`roundConvexHull`), so the edges really are rounded. The visible geometry is built from the same formula (`render/dieGeometry.js`): what you see is exactly what collides.
- **Real materials:** friction and restitution differ between die and die, die and felt, and die and the wooden wall (`physics/PhysicsWorld.js → MATERIALS`).
- **Energy conservation verified:** a passive system must never gain energy. `tests/energy-audit.mjs` measures the total mechanical energy (potential, kinetic and rotational) after every physics step. At 240 Hz this showed "jumps" of up to 3.4 cm in 34 of 40 throws: a fast die sank too deep into the floor or a neighbour within one step and was then catapulted out. At 960 Hz this no longer happens (max. 0.4 mm). The bounce height matches theory (e²·h) well. Cost: less than 1 ms of computing time per frame with 6 dice.
- **Overlap-free release:** start positions are spaced according to the largest die, so dice never start inside each other.
- **No faked results:** the result comes from the simulation only. The top face is read only once a die has come to rest.
- **Cocked dice:** if a die leans against the wall or another die, it stays the way the physics left it. The top face counts and the result is marked as `cocked` (shown in the UI with a dashed border and "∠"). A game could e.g. have such dice re-rolled. Optionally, `new DiceRoller({ …, cocked: 'nudge' })` taps them gently. This is deliberately not the default, because in dense piles it can trigger chain reactions.
- **Fairness proven:** `npm run test:fairness` rolls each type about 1200 times and checks the uniform distribution with a chi² test (p = 0.01). All dice pass.
- **Gem cut:** the "Ruby Crystal" design has a gem cut with heavily ground edges and corners made of flat facets. The physics uses the same, rounder shape – so these dice roll a little longer, just like real crystal dice. This cut passes the fairness test too.
- **Numbering as on commercial dice:** opposite faces always add up to the same sum (D6: 7, D8: 9, D10: 9, D12: 13, D20: 21). On the D10, the even numbers sit around one pole and the odd ones around the other.

## Project structure

```
src/
  core/            pure logic, no graphics – also runs in Node / on a server
    vec.js           vector/quaternion helpers
    polyhedra.js     vertices + automatic face finder for convex bodies
    dice-types.js    dice definitions, numbering, cuts, reading the result (readTop)
    notation.js      "2d6+3", "d%", "3D8-1" → dice selection
    rng.js           seedable randomness (replays, networking)
  physics/
    PhysicsWorld.js  Rapier world, dice tray, dice bodies, impact events
  game/
    DiceRoller.js    main API: roll() → Promise with the result, place/remove, events
    SettleTracker.js rest detection + handling of cocked dice
    throws.js        throw parameters (default throw, swipe gesture)
  render/
    Stage.js         renderer, camera (overview + close-up with smooth moves), lighting, tray
    dieGeometry.js   rounded or faceted die geometry with UV atlas
    faceAtlas.js     numbers/pips as a mask per die type
    sdf.js           mask → distance field (sharp edges at any magnification)
    themes.js        material themes + shaders for color, engraving, glass, crystal sparkle – add your own themes here
    fonts.js         embedded serif font (EB Garamond, SIL Open Font License)
    textures.js      procedural felt and wood
  audio/DiceAudio.js impact sounds
  ui/hud.css         user interface
  main.js            wiring of UI, input and main loop
tests/fairness.mjs      statistical test
tests/energy-audit.mjs  energy conservation / jump detection
```

## Using it as a game foundation

```js
// in the browser console or in your own code
const { roller, roll } = dicework;
const res = await roll('2d6 + d20 + 3');
res.total;   // total including the modifier
res.groups;  // [{ label: 'D6', value: 4 }, …] – D% + D10 are combined into a percentile roll
res.cocked;  // number of cocked dice
res.dice;    // raw data per die (face, reading quality `flatness`, `cocked` …)

roller.place('d20');            // add a die (drops onto the table, counts once at rest)
roller.remove(roller.dice[0]);  // remove a die – the result always reflects what is on the table

roller.addEventListener('diesettled', (e) => console.log(e.detail)); // a single die came to rest
roller.addEventListener('result', (e) => console.log(e.detail));     // all dice at rest
```

Ideas for extending it:

- **Custom dice:** add the vertices of a convex body in `core/polyhedra.js` and register it in `dice-types.js`. Faces, normals, UVs and the collision shape are generated automatically.
- **Loaded dice:** `body.setAdditionalMassProperties` in `PhysicsWorld.addDie` shifts the center of mass.
- **Multiplayer/replays:** the seed (`?seed=42` in the URL) fixes the throw parameters. For bit-exact repeatability across devices, use the `@dimforge/rapier3d-deterministic-compat` package.
- **Server-side rolls against cheating:** `core/` and `physics/` run without a browser. The server simulates and only sends the start parameters to the clients.
- **Picking up and throwing dice:** select a die via a raycast on the meshes and attach it to the finger with a kinematic spring.

## License

MIT. three.js (MIT), Rapier (Apache-2.0) and EB Garamond (SIL Open Font License) are subject to their own licenses.
