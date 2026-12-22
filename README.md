# CASEFILE: The Unreliable Witness

*Truth is hidden between the lies.*

CASEFILE is a browser-based noir detective game. You examine evidence, question five people, expose contradictions on a corkboard and a timeline, and file a report that proves who lied, who was wrong, and why.

Not all evidence is true, and not all witnesses are lying about the same thing. Every item and statement is secretly **factual**, **mistaken**, **deceptive**, **fabricated** or **misread**. You tag each one Trusted, Doubtful or False as you reason, and the debrief reveals the true classes once the case is solved.

It is plain HTML, CSS and JavaScript modules with no build step, no backend, no dependencies and no external requests. The whole game is about 1.5 MB.

![Main menu](docs/screenshots/menu.jpg)

## Screenshots

| Case overview | Evidence laboratory |
|---|---|
| ![Overview](docs/screenshots/overview.jpg) | ![Evidence](docs/screenshots/evidence.jpg) |
| **Interrogation room** | **Investigation board** |
| ![Interrogation](docs/screenshots/interrogation.jpg) | ![Board](docs/screenshots/board.jpg) |
| **Timeline analysis** | **Case closed** |
| ![Timeline](docs/screenshots/timeline.jpg) | ![Results](docs/screenshots/results.jpg) |

On a phone the rail becomes a bottom bar and the timeline turns vertical:

![Mobile overview](docs/screenshots/mobile-overview.jpg) ![Mobile interrogation](docs/screenshots/mobile-interrogation.jpg) ![Mobile timeline](docs/screenshots/mobile-timeline.jpg)

## Features

- **Case 001: The Last Call.** Adrian Cole is found dead in his 38th-floor office. He phoned his assistant at 22:14 and his housekeeper heard him speak. Prove whether he was alive. 22 pieces of evidence, 35 statements, 55 questions and 9 contradictions, about 30 minutes on Normal.
- **Case 000: The Broken Window.** A two-minute interactive tutorial that teaches examining, tagging, challenging, connecting and reporting. It runs on your first new investigation, can be skipped at any time, and can be replayed from Settings.
- **Seven-section workstation:** case overview with a searchable crime scene, evidence laboratory (filters, search, sorting, zoomable visuals, transcripts, notes, side-by-side Compare), suspect profiles that fill in as you learn, interrogation room, investigation board, timeline analysis and final report.
- **Interrogation:** Ask, Press, Challenge (a statement plus the evidence that disproves it) and Compare (a statement against another person's testimony). Each person responds best to one approach, which reveals an extra personal detail. Wrong challenges get an in-character rebuttal and cost composure.
- **Investigation board:** drag cards, draw labelled red threads (supports, contradicts, knows, was at, or your own label), notes, undo and redo, zoom from 40% to 200%, pan, auto-arrange and fit-to-screen. A "contradicts" thread between two items that really contradict logs the contradiction.
- **Timeline:** 18:00 to 23:30 with a lane per person plus records, Claimed, Recorded or both, visible travel times so impossible journeys can be proven, and a pair test that turns proven conflicts red.
- **Final report:** culprit, motive, five-event sequence, five pieces of evidence, two misleading statements classified, and five contradictions. The draft saves itself and a confirmation screen summarises it before you submit.
- **Scoring and endings:** a full breakdown with the reason for every point. *Case Closed* (90 to 100), *Conviction Secured* (solved, below 90) and *The Wrong Name* (incorrect accusation, which shows the evidence that clears the accused and reopens the case). Solving unlocks the reconstruction, the true class of every item and a newspaper front page.
- **Difficulty:** Easy, Normal and Hard change hints, how evidence is presented (highlighted, plain, or raw records with codes to decode), the noise in the access log, how testimony states times, timeline conflict confirmation and challenge feedback. The facts and the solution never change.
- **Hints** that address your next missing step, in three levels costing 2, 4 and 7 points (halved on Easy), confirmed before use and kept in the notebook.
- **Progression:** investigator profile, rank points, six ranks from Trainee to Master Investigator, and five achievements.
- **Case archive** with Review and Replay for completed cases, and two locked cases announcing the series.
- **Atmosphere:** original layered SVG artwork, canvas rain and fog, typewriter dialogue, a contradiction "red thread" effect, a stamped folder and a printing newspaper, all honouring reduced motion. Rain, score, room tone and effects are synthesised live with the Web Audio API.
- **Settings:** music and effects volume, mute, animation intensity, reduced motion, brightness, film grain, high contrast, fullscreen, text size, dialogue speed, default difficulty, tutorial replay, save export and import, delete the current case, and reset with typed confirmation.
- **Saving:** autosave after every meaningful action and when the tab is hidden. A refresh restores the same section, conversation, board and report draft. Saves are versioned, validated and backed up; a damaged save opens a recovery screen.
- **Accessibility:** full keyboard play, visible focus, screen-reader labels and announcements, colour always paired with an icon and a label, and large touch targets. Works from 360 px to 2560 px.

## Controls

| Action | Mouse or touch | Keyboard |
|---|---|---|
| Move between sections | Rail (desktop) or bottom bar (mobile) | Tab to the rail, or Alt+1 to Alt+7 |
| Activate anything | Click or tap | Enter or Space |
| Close a dialog | Click outside or Close | Escape |
| Skip the opening transition or a dialogue line | Click or tap | Any key |
| Move a board card | Drag the card | Tab to the card, then the arrow keys (Shift for bigger steps) |
| Draw a thread | Drag from a card's red pin to another card | Focus a card and press C, or use "Connect to…" |
| Delete a board card or thread | Delete button | Delete or Backspace |
| Zoom the board | Wheel, pinch or the zoom buttons | + and − buttons |
| Pan the board | Drag the background | Scroll |
| Zoom an evidence visual | Wheel, pinch or drag | + , − and the arrow keys |

## Run it locally

Any static web server works. From the project folder:

```
python -m http.server 8000
```

Then open http://localhost:8000. Opening `index.html` straight from the file system will not work, because browsers block `fetch` for local files.

## Publish on GitHub Pages

1. Create a GitHub repository and push this folder to its `main` branch.
2. In the repository, open **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, pick `main` and `/ (root)`, and save.
4. After a minute the game is live at `https://<username>.github.io/<repository>/`.

Every path is relative, so the game works from a repository subpath with no changes.

## Tests

The tests need Node.js 18 or later.

```
node tests/validate-cases.mjs   # every ID resolves, every item is obtainable, every contradiction is provable
node tests/playthrough.mjs      # plays Cases 000 and 001 on every difficulty through the game engine
```

`tests/browser-suite.mjs` drives the real interface in headless Chromium with Playwright (`npm install playwright`, then `npx playwright install chromium`). It covers the tutorial, refresh restoration in every section, the board with mouse, touch and keyboard, full playthroughs on Normal and on Hard with the keyboard alone, every incorrect accusation, export, reset and import, settings, damaged-save recovery, the archive, layouts at 360, 768, 1280 and 1920 px, and zero console errors from a repository subpath. Set `SHOTS=docs/screenshots` to refresh the screenshots.

## Project structure

```
index.html            App shell
assets/fonts/         Self-hosted WOFF2 fonts and their licences
assets/icons/         Logo, favicons and the icon sprite
assets/images/        Scenes, portraits, evidence visuals, thumbnails
css/                  One stylesheet per area, plus animations
js/                   Engine and interface modules (no case-specific code)
data/cases.json       The case index
data/case-000/        Tutorial case pack
data/case-001/        The Last Call case pack
tests/                Data validator, engine playthrough, browser suite
docs/screenshots/     README images
```

## Case-pack format

The engine contains no case-specific code. A new case is one folder in `data/` plus one entry in `data/cases.json`:

```json
{ "id": "case-002", "folder": "case-002", "number": "002", "title": "The Glass Alibi",
  "status": "available", "thumbnail": "assets/images/thumb-case-002.svg",
  "playtime": "30 min", "difficulty": "All levels", "blurb": "One line for the archive." }
```

Use `"status": "locked"`, `"folder": null` and `"note": "In development"` for an announced case. `"tutorial": true` marks the tutorial.

A case folder holds seven files. Everything except `solution.json` loads when the case opens; `solution.json` loads only when a report is submitted.

### Text by difficulty and highlights

Any player-facing text may be a plain string or an object `{ "easy": "…", "normal": "…", "hard": "…" }`. Wrap key details in `{{double braces}}`: they are highlighted on Easy and shown as plain text on Normal and Hard.

### Conditions

Unlocks and requirements use one small condition language: `{ "evidence": "E05" }`, `{ "statement": "S_SO_NEVER" }`, `{ "contradiction": "C1" }`, `{ "asked": "q_ro_words" }`, `{ "hotspot": "phone" }`, `{ "examined": "x_sender" }`, `{ "challenged": "…" }`, `{ "difficulty": "hard" }`, combined with `{ "all": [ … ] }`, `{ "any": [ … ] }` and `{ "not": … }`.

### case.json

- `id`, `number`, `title`, `category`, `location`, `date`, `status`, `playtime`, `description`
- `victim`: `name`, `age`, `role`, `portrait`, `profile`, time of death (`tod`), `found` and `cause`
- `scene`: `image`, `alt` text and `hotspots`, each with `id`, `label`, percentage `x`, `y`, `w`, `h`, the `text` shown when searched and the evidence it `reveals`
- `startEvidence` and `startStatements`: what is known at the start
- `locations` (`id`, `name`) and `travel` (`a`, `b`, `minutes`, `mode`) for journey checks on the timeline
- `motives` (`id`, `text`) and `reportEvents` (`id`, `text`): the pools the report draws from
- `report`: the six `sections` and the counts for sequence, evidence, testimony and contradictions
- `contradictions`: each with `id`, `title`, `claim`, `conclusion`, a conflict `type` (`place`, `time`, `act` or `record`, which Hard asks the player to name) and `pairs`, the unordered pairs of statement or evidence IDs that prove it. A contradiction is logged when the player connects any listed pair by challenge, Compare, a "contradicts" board thread or the timeline pair test.
- `tutorial`: optional coach steps for a tutorial case

### suspects.json

`people`: one entry per person with `id`, `name`, `short`, `age`, `occupation`, `role` (`suspect` or `witness`), `portraits` (`neutral`, `guarded`, `shaken`), `approach` (`direct`, `documents`, `patient`, `candid` or `gentle`), `approachNote`, `background`, `relationship`, and `fields` (claimed whereabouts, motive, alibi and so on), each a list of `stages` whose text appears when its `when` condition is met.

### evidence.json

`items`: each with `id`, `title`, `category` (`physical`, `digital`, `financial`, `testimonial`, `forensic`, `environmental`), `people`, `related`, `visual`, `location`, `foundAt`, `summary` and `transcript` (text by difficulty). Optional:

- `examine`: actions in the detail view, each with `id`, `label`, `text` and the evidence it `reveals`
- `columns`, `rows` and `codes` for record tables. Each row may carry a `level` (`key`, `normal` or `hard`) so Easy shows only the key rows, Normal adds routine rows and Hard adds more; `codes` maps readable values to the raw codes shown on Hard.

### dialogue.json

`subjects`: one entry per person with

- `intro`, `unmoved`, `rebuttal` and `compareDefault` lines
- `statements`: keyed by ID, each with `text` (by difficulty), `summary`, a `press` follow-up (`lines`, optional `unlocks`), `gap` feedback for wrong challenges (`explain` on Easy, `nudge` on Normal; Hard gives only the in-character reply) and optional `revised` and `requires`
- `questions`: each with `id`, `topic`, `label`, `ask`, `response` lines, optional `bonus` (said when the player uses the person's preferred approach), `unlocks`, `statements` learned and `requires`
- `challenges`: each with the `statement`, the `evidence` that disproves it, the `contradiction` it logs, the `revised` statement, the new `expression` and the `response`
- `reactions`: a line for each evidence item shown to the person
- `compare`: a line for each other person's testimony set beside theirs

### timeline.json

`start`, `end`, `lanes` (`id`, `label`) and `entries`, each with `id`, `lane`, `kind` (`claimed` or `recorded`), `type` (event, sighting, message, call, transaction or movement), `start`, optional `end`, `label`, the `ref` it links to, the `loc` for travel checks and a `requires` condition.

### hints.json

`steps`: in order, each with an `id`, a `done` condition and three `levels` of text (direction, evidence, contradiction). The first step whose `done` condition is not yet met is the one a hint addresses. `fallback` is shown when every step is done.

### solution.json

`culprit`, `motive`, `sequence` (the ordered report events), `evidenceKey`, `contradictionKey`, `testimonyKey` (the misleading statements, each with its accepted statement IDs, `class` and `points`), `points` (`culprit`, `motive`, `sequencePer`, `evidencePer`, `evidenceMax`, `contradictionPer`, `contradictionMax`), `truth` (the one-line revelation), `exonerations` (per innocent person: the `text` explaining why they are clear and the `evidence` that proves it), `reconstruction`, `classes` and `classNotes` (the true class of every item and statement), and `newspaper` (the paper's `name` and a front page for each ending, `closed`, `secured` and `wrong`, with `headline`, `deck` and `body`).

Run `node tests/validate-cases.mjs` after editing a case: it checks that every ID resolves, every item can be obtained and every contradiction can be proven.

## Credits

- Design, story, writing, code and artwork: Sarder Junaid Ahmed.
- Fonts, all under the SIL Open Font License 1.1 and self-hosted from the Fontsource packages: [Inter](https://rsms.me/inter/) by Rasmus Andersson, [Cormorant Garamond](https://github.com/CatharsisFonts/Cormorant) by Christian Thalmann, and [IBM Plex Mono](https://github.com/IBM/plex) by IBM. Their licences are in `assets/fonts/`.
- All sound is synthesised in the browser; there are no audio files.

## Licence

The code is released under the MIT License. The story, characters, dialogue, case data and artwork are © 2026 Sarder Junaid Ahmed, all rights reserved. See [LICENSE](LICENSE).
