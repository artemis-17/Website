# Ethan Z. Olson | Personal research portfolio

Static GitHub Pages site. Serve the repository root with `python -m http.server 8000`, then open `http://localhost:8000/`. There is no package installation or project-specific build step.

- `index.html` brings together Ethan’s research, education, experience, and publications. `assets/ethan-olson-cv.pdf` is generated from the homepage using its print stylesheet. Previous Research, Publications, and About URLs forward to their corresponding sections.
- `side-projects.html` links to the Chromatic Typewriter and Relative Orbit Visualizer.
- `typewriter.html` uses native browser editing, Canvas, and local storage to turn characters into color and export PNG images. Its storage key is `chromatic-typewriter-v1`.
- `orbit.html` supports four deputies, chief-centered RTN camera views, playback, custom initial states, history, and PNG and CSV exports. The dynamics module provides the closed-form HCW state transition and exact elliptic two-body propagation with an RTN position and velocity transform. HCW and model comparison require a circular chief.

Run `node --test tests/orbit-physics.test.mjs` with Node 22 or newer. The tests exercise the HCW solution, compare both models with independently integrated equations, verify conservation laws and RTN velocities, and check invalid model configurations.
