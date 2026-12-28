# SingCoach — Interactieve Karaoke- & Zangtrainer

SingCoach is een responsive, privacy-vriendelijke SingStar-achtige zangtrainer gebouwd met **React + Vite + TypeScript + Tailwind CSS**. Alle microfoonverwerking, YIN pitch-detectie en opgeslagen audiobestanden draaien **100% lokaal in je browser** (geen backend-server nodig).

## Belangrijkste functies

- **Low-latency YIN Pitch Detection** via Web Audio API (`AudioWorklet` met automatische `AnalyserNode`-fallback) waarbij browser-spraakfilters expliciet zijn uitgeschakeld (`echoCancellation: false`, `noiseSuppression: false`, `autoGainControl: false`).
- **60fps HTML5 Canvas Pitch Lane**: scrollende doelnoten, vaste "nu"-lijn op 25%, automatische verticale schaling op het stembereik van het nummer, kleurfeedback (**Groen** / **Oranje** met `↑`/`↓` / **Rood**) en instelbare tolerantie (*Beginner ±55c*, *Normaal ±35c*, *Strak ±20c*) + **Octaaftolerantie**.
- **Kalibratie**: instelbare RMS volume-gate met live niveaumeter, 3–5 frame mediaanfilter, en latency-kalibratie (-300 ms tot +300 ms) inclusief korte **klik-test**.
- **Direct bruikbare Demo-modus**: ingebouwde rechtenvrije ballad (*Avondlicht*) met synth-piano gidsmelodie, zachte akkoorden en gesynchroniseerde tekst.
- **Eigen nummerpakket (IndexedDB)**: laad je eigen instrumentale track, optionele originele track (met directe *Origineel ↔ Instrumentaal*-schakelaar), optioneel los zangspoor, MIDI-melodie (`.mid` via `@tonejs/midi` met track-selector), JSON-melodie (import & export) en `.lrc`-songtekst — elk met eigen sync-offset (-5000 ms tot +5000 ms).
- **Oefenhulpmiddelen**: sectie-loops, toonhoogtebehoudende afspeelsnelheid (`0.75×`, `0.85×`, `1.0×`), gidspiano aan/uit + volume, kliktrack en zang-overzicht per sectie.

## Lokaal ontwikkelen

```bash
npm install
npm run dev
```

## Deployen op Render (Static Site Blueprint)

Dit project bevat een kant-en-klare [`render.yaml`](./render.yaml) Blueprint voor een **Render Static Site**:

- **Build Command**: `npm install && npm run build`
- **Publish Directory**: `dist`
- **SPA Rewrite**: `/*` -> `/index.html`

Push de repository naar GitHub en kies in Render voor **New → Blueprint** en selecteer je repository.

## Repository-hygiëne & Auteursrecht

Commit nooit auteursrechtelijk beschermde MP3's, WAV's, MIDI-bestanden of songteksten naar Git. De map `local-media/` en extensies `*.mp3`, `*.wav`, `*.m4a`, `*.mid`, `*.midi`, `*.lrc` staan standaard in `.gitignore`. Laad je eigen oefenbestanden in via **Bestanden** in de app; ze worden veilig en lokaal opgeslagen in je browsers IndexedDB.
