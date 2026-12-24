# Adi's Games

A shelf of small browser games for Adi. Plain HTML, CSS and JavaScript, installable as an offline PWA.

| Game | What it does |
| --- | --- |
| [Farm Hop](farm-hop/) | Eight animals, six steps each: hop along five of them, find the animal, trace its outline, join its halves, say its name, place the sticker. Three.js. |

## Run it

Open `index.html`. To try the install, offline and update features, serve the folder over `http://localhost` or https.

Open one step directly with `farm-hop/index.html?animal=cow&step=3` (steps 0 to 5).

## Add a game

1. Create `<game>/index.html` and a 3:2 `<game>/cover.jpg`.
2. Add a line to `games.js`.

`shared/adi.js` provides Adi's face, sound effects and speech, and `shared/listen.js` listens for a word. `shared/three.min.js` is Three.js r188 as a classic script.

## Deploy

Vercel runs `scripts/build-sw.mjs` on each deploy. It lists the files to keep offline in `sw.js` and stamps a version hashed from their contents, which is what triggers the update icon in installed copies. On any other host, run `node scripts/build-sw.mjs` before uploading.

## Privacy

A photo chosen for Adi's face is stored only in that browser. Don't commit photos to this repo.

The "say its name" step uses the browser's speech recognition, which may send the audio to the browser's vendor (Google for Chrome, Apple for Safari). The app itself records and stores nothing.
