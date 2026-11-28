# Matteo404404.github.io

My portfolio: https://matteo404404.github.io

A static page with no build step. Each project is shown next to a figure made of 6,000 points, drawn from that project's own data (seats of the EU Parliament, a Reddit interaction network, an equalizer target curve and so on).

## How it is put together

- `projects.json` is the one source of facts: who I am, the projects, their results and the TU/e course projects (`coursework`, each with its own figure but no repository link, since those repositories are shared). The page reads it when it loads.
- `figures/` holds one small binary file per figure and `index.json` with their colours and legends. They are built by `tools/build_figures.py`.
- `main.js` renders the page and draws the points with WebGL. With a mouse, the points and the letters of the large titles react to the cursor. `style.css` has a light and a dark theme.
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

`build_figures.py` reads the data from the project repositories cloned next to this one (and the course projects from the `university` folder beside them, read only), and needs numpy, scipy, pandas and Pillow (plus stable-baselines3 for the heating figure). The built files are committed, so the site itself needs none of that.

A push to `main` publishes the site through GitHub Pages.

## Add a project

1. Add an entry to `projects` in `projects.json`. A tool has `title` and `summary`; a research project has `question` and `result`. Numbers come from the project's own README or results files.
2. Write a function for its figure in `tools/build_figures.py`, register it in `FIGURES`, run the script, and point the entry's `figure.id` at it.
3. Run `python3 tools/sync.py check`, look at the page locally, then commit and push.

## Licence

Code: MIT, see [LICENSE](LICENSE). The fonts are Bricolage Grotesque and Geist Mono, both under the SIL Open Font License (texts in `fonts/`).
