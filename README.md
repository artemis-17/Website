# Ethan Z. Olson | Personal research portfolio

Static GitHub Pages site. Serve the repository root with `python -m http.server 8000`, then open `http://localhost:8000/`. There is no package installation or project-specific build step.

- `index.html` is the landing index. Its Side Projects tree links to the Chromatic Typewriter and Relative Orbit Visualizer. `about.html` covers research, education, experience, and publications. `work.html` is an empty Work page. Previous Research, Publications, About, and Side Projects URLs forward to the corresponding places.
- `typewriter.html` uses native browser editing, Canvas, and local storage to turn characters into color and export PNG images. Its storage key is `chromatic-typewriter-v1`.
- `orbit.html` supports four deputies, chief-centered RTN camera views, playback, custom initial states, history, and PNG and CSV exports. The dynamics module provides the closed-form HCW state transition and exact elliptic two-body propagation with an RTN position and velocity transform. HCW and model comparison require a circular chief.

Run `node --test tests/orbit-physics.test.mjs` with Node 22 or newer. The tests exercise the HCW solution, compare both models with independently integrated equations, verify conservation laws and RTN velocities, and check invalid model configurations.

The personal pages use Magic Pixel by The Halal Design Studio for Ethan’s name and [Sergamon](https://sgmonda.com/sergamon/) for the rest of the text. [Basteleur](https://gitlab.com/velvetyne/basteleur) and [IBM Plex Mono](https://github.com/IBM/plex) are fallbacks. Font files and open-font licenses are in `assets/fonts/`.
