# Ethan Z. Olson | Research portfolio

This is a static GitHub Pages site. From the repository root, run `python -m http.server 8000` and open `http://localhost:8000/`. The site uses native HTML, CSS, and JavaScript. There is no build step or package installation.

- `index.html` includes an interactive Hill–Clohessy–Wiltshire relative orbit. The chief is assumed to be in a circular 500 km Earth orbit. The simulation uses linearized, unforced two-body equations and is for illustration.
- `projects.html` contains the master’s thesis overview, original figures and captions, and the inspection mission video. The thesis PDF is intentionally not hosted here.
- `publications.html` lists papers and conference presentations. The IEEE Control Systems Letters paper links to its DOI. The AAS/thesis, IFAC, and MECC entries are listed by title and venue.
- `resume.html` covers research experience and education.
- `typewriter.html` turns typed characters into proportional color blocks. It uses a native textarea, a CSS text measurement layer, and Canvas. Compositions and settings stay in browser storage under `chromatic-typewriter-v1`. PNG export uses the active view, the current sheet’s wrapping, and the selected crop, background, and resolution. The starting specimen is editable and can be cleared and restored with the editor’s undo shortcut.
