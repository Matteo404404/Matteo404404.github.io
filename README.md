# Matteo404404.github.io

My portfolio: https://matteo404404.github.io

A static page with no build step. Each project is shown next to a figure made of 6,000 points, drawn from that project's own data (a Reddit interaction network, an equalizer target curve, the muscles of a 3D body and so on).

## How it is put together

- `projects.json` is the one source of facts: who I am, the projects, their results and the TU/e course projects (`coursework`, each with its own figure and a link to the group's public repository). The page reads it when it loads.
- `figures/` holds one small binary file per figure and `index.json` with their colours and legends. They are built by `tools/build_figures.py`. A figure can be 3D: its file carries a depth value per point, and the page turns it slowly around the vertical axis (not with reduced motion) and a little further with the pointer. Flat and 3D figures morph into each other.
- `main.js` renders the page and draws the points with WebGL. With a mouse, the points and the letters of the large titles react to the cursor. `style.css` has a light and a dark theme.
- Motion follows the scroll, with no library: the page is a list of stops (hero, each project, each course card, about, contact) and the scroll position between two stops moves the one figure along a path. It rolls across to the other side, or rolls off the screen while the next one rolls in, and the points scatter and regroup on the way. Each project has a composition (`left`, `right` or `full`, from `CYCLE` in `main.js`; a `full` figure is large and the text sits on a plate of background colour). The course projects are a strip that moves sideways while it is pinned. The marquee runs both ways and follows the scroll speed, and the large titles move apart or close in. With reduced motion there is no travel, rotation or pinning, only fades; on phones the figure stays above the text and rolls out and in sideways.
- `tools/sync.py` builds my GitHub profile README from the same `projects.json` and prints the text for the LinkedIn project entries, so the three places say the same thing.

## Change something

```bash
# look at it locally
python3 -m http.server 8000

# after editing projects.json
python3 tools/sync.py check          # data, figures, public repositories, pins, profile README
python3 tools/sync.py readme --push  # update the GitHub profile README
python3 tools/sync.py linkedin       # text for the LinkedIn entries

# rebuild figures (all, or the named ones)
python3 tools/build_figures.py
python3 tools/build_figures.py reddit eu
```

`build_figures.py` reads the data from the project repositories cloned next to this one (and the course projects from the `university` folder beside them, read only; the scraper figure counts the raw and parsed files in the observatory's local `data/` folder, which is not in git), and needs numpy, scipy, pandas and Pillow (plus stable-baselines3 for the heating figure). The built files are committed, so the site itself needs none of that.

A push to `main` publishes the site through GitHub Pages.

## Add a project

1. Add an entry to `projects` in `projects.json`. A tool has `title` and `summary`; a research project has `question` and `result`. Numbers come from the project's own README or results files.
2. Write a function for its figure in `tools/build_figures.py`, register it in `FIGURES`, run the script, and point the entry's `figure.id` at it.
3. Run `python3 tools/sync.py check`, look at the page locally, then commit and push.

## Licence

Code: MIT, see [LICENSE](LICENSE). The fonts are Bricolage Grotesque and Geist Mono, both under the SIL Open Font License (texts in `fonts/`).

`figures/body.bin`, the AI-pertrophy figure, is points sampled on a 3D muscle model derived from Z-Anatomy (https://github.com/LluisV/Z-Anatomy, CC BY-SA 4.0, read 2026-11-28), which is based on BodyParts3D ("BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International", https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html, read 2026-11-28). That one file is shared under CC BY-SA 4.0; attribution and changes are in [figures/body.bin.license](figures/body.bin.license). The figure caption credits the model.
