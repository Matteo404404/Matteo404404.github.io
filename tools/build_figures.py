#!/usr/bin/env python3
"""Turn each project's real data into a particle figure for the portfolio.

    python3 tools/build_figures.py            # rebuild every figure
    python3 tools/build_figures.py reddit eu  # rebuild some

Each figure is N points. Output per figure: figures/<id>.bin, laid out as
N*2 int16 (x, y in [-1, 1] scaled by 32767, y up), then N uint8 colour index,
then N uint8 size (tenths of a unit). figures/index.json maps id -> palette and legend.
Colour indices 0, 1, 2 are the page's ink, muted and accent colours; the
figure's own palette starts at index 3.

To add a figure: write a function that returns ((x, y, colour, size), palette,
legend) with arrays of any length, register it in FIGURES, run this script,
then point a project in projects.json at it with "figure": {"id": ...,
"caption": ...}. A legend entry is [colour, label]; the colour is a hex value
or one of "ink", "muted", "accent".
"""
import json
import sys
from pathlib import Path

import numpy as np

N = 6000
ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT.parent  # the folder that holds the project repositories
UNI = SRC.parent / "university"  # course projects; read only, their repositories are shared
OUT = ROOT / "figures"
INK, MUTED, ACCENT = 0, 1, 2
rng = np.random.default_rng(404)

# categorical colours that hold on both the light and the dark ground
BLUE, ORANGE, GREEN, RED, PURPLE, BROWN, PINK = (
    "#3d7fe6", "#f0892a", "#2fa866", "#e5484d", "#8f6fd8", "#a9745c", "#e06bb0")


def disc(n, cx, cy, r):
    """n points packed evenly in a disc (sunflower pattern)."""
    k = np.arange(n) + 0.5
    rad = r * np.sqrt(k / n)
    th = k * 2.399963229728653
    return cx + rad * np.cos(th), cy + rad * np.sin(th)


def one_dot(n, r):
    """Sizes for a cluster drawn as one round dot of radius r: the first point shows, the rest hide."""
    s = np.zeros(n)
    s[0] = 4000 * r  # a size of 4000 * r spans 2r on the page
    return s


def along(xs, ys, n, jitter=0.0):
    """n points spread evenly along the polyline (xs, ys)."""
    d = np.concatenate([[0], np.cumsum(np.hypot(np.diff(xs), np.diff(ys)))])
    t = np.linspace(0, d[-1], n)
    x, y = np.interp(t, d, xs), np.interp(t, d, ys)
    if jitter:
        x, y = x + rng.normal(0, jitter, n), y + rng.normal(0, jitter, n)
    return x, y


def fit(x, y, pad=0.94):
    """Centre and scale into [-pad, pad], keeping the aspect ratio."""
    x, y = np.asarray(x, float), np.asarray(y, float)
    cx, cy = (x.min() + x.max()) / 2, (y.min() + y.max()) / 2
    s = max(x.max() - x.min(), y.max() - y.min()) / 2 or 1
    return (x - cx) / s * pad, (y - cy) / s * pad


def cat(parts):
    return tuple(np.concatenate([np.broadcast_to(np.asarray(p[i]), np.shape(p[0])) for p in parts])
                 for i in range(4))


# ---------------------------------------------------------------- figures

def reddit():
    """Stipple of the published network figure: 800 best-connected accounts by community."""
    from PIL import Image
    im = np.asarray(Image.open(SRC / "reddit-polarization-lab/results/figures/louvain_network.png")
                    .convert("RGB"), float)[90:1180]
    tab = {"#1f77b4": BLUE, "#ff7f0e": ORANGE, "#2ca02c": GREEN, "#d62728": RED,
           "#9467bd": PURPLE, "#8c564b": BROWN, "#e377c2": PINK}
    ref = np.array([[int(h[i:i + 2], 16) for i in (1, 3, 5)] for h in tab])
    dist = np.linalg.norm(im[:, :, None, :] - ref[None, None], axis=3)
    idx, near = dist.argmin(2), dist.min(2) < 40
    from scipy import ndimage
    grey = (np.ptp(im, axis=2) < 8) & (im[:, :, 0] > 185) & (im[:, :, 0] < 215)
    grey = ndimage.binary_opening(grey, iterations=3)  # drops the thin edge lines
    ys, xs = np.nonzero(near)[:2]
    gy, gx = np.nonzero(grey)[:2]
    n_grey = min(len(gy), N // 6)
    pick = rng.choice(len(ys), N - n_grey, replace=False)
    pg = rng.choice(len(gy), n_grey, replace=False)
    x = np.concatenate([xs[pick], gx[pg]])
    y = -np.concatenate([ys[pick], gy[pg]])
    c = np.concatenate([idx[ys[pick], xs[pick]] + 3, np.full(n_grey, MUTED)])
    keep = (x > 500) & (x < 1420)  # the few far-out singletons would shrink everything
    x, y, c = x[keep], y[keep], c[keep]
    x, y = fit(x, y)
    return (x, y, c, rng.uniform(18, 38, len(x))), list(tab.values()), []


def eu():
    """One dot per MEP, seated by political group, left to right."""
    meps = json.loads((SRC / "eu-parl-observatory/site/data/meps.json").read_text())
    meps = next(iter(meps.values())) if isinstance(meps, dict) else meps
    stats = json.loads((SRC / "eu-parl-observatory/site/data/stats.json").read_text())
    order = ["The Left", "S&D", "Greens/EFA", "Renew", "PPE", "ECR", "PfE", "ESN", "NI"]
    alias = {"Verts/ALE": "Greens/EFA", "EPP": "PPE"}
    groups = [alias.get(m.get("political_group"), m.get("political_group")) for m in meps]
    groups = sorted((g if g in order else "NI" for g in groups), key=order.index)
    rows = 13
    radii = np.linspace(0.42, 1.0, rows)
    per = np.floor(radii / radii.sum() * len(groups)).astype(int)
    per[-1] += len(groups) - per.sum()
    seats = [(np.pi - np.pi * (k + 0.5) / n, r) for r, n in zip(radii, per) for k in range(n)]
    seats.sort(key=lambda s: -s[0])
    pal = [stats["group_colors"].get(g, "#94a3b8") for g in order]
    each = N // len(seats)
    parts = []
    for (ang, r), g in zip(seats, groups):
        px, py = disc(each, r * np.cos(ang), r * np.sin(ang) - 0.5, 0.0155)
        parts.append((px, py, order.index(g) + 3, one_dot(each, 0.0155 * 0.95)))
    x, y, c, s = cat(parts)
    names = ["EPP" if g == "PPE" else g for g in order]
    return (x * 0.95, y * 0.95, c, s), pal, [[p, g] for p, g in zip(pal, names)]


def diamond():
    """The Diamond target curve from 20 Hz to 20 kHz, drawn as equalizer columns."""
    rows = [l.split(",") for l in (SRC / "diamond-eq/diamondeq/data/diamond_target.csv").read_text().splitlines()
            if l and not l.startswith("#") and l[0].isdigit()]
    f, db = np.array(rows, float).T
    lx = np.log10(f)
    cols = 56
    cx = np.linspace(lx.min(), lx.max(), cols)
    top = np.interp(cx, lx, db)
    base = db.min() - 14
    step = (top.max() - base) / 46
    parts = []
    for i in range(cols):
        ys = np.arange(base, top[i], step)
        depth = (ys - base) / (top[i] - base)
        parts.append((np.full(len(ys), cx[i]), ys, MUTED, 10 + 16 * depth))
    cap_x, cap_y = along(lx, db, 2200, 0)
    parts.append((cap_x, cap_y + rng.normal(0, 0.12, 2200), ACCENT, 20))
    x, y, c, s = cat(parts)
    y = y * (lx.max() - lx.min()) / (db.max() - base) * 0.72  # flatter than square
    x, y = fit(x, y)
    return (x, y, c, s), [], [["accent", "Diamond target"]]


def marea():
    """270 lessons in three courses, one a day; every seventh is a revision."""
    parts = []
    for i, n in enumerate([100, 70, 100]):  # one band per course, a column per week
        for k in range(n):
            week, day = k // 7, k % 7
            wave = 0.9 * np.sin(week * 0.55 + i * 1.3)
            px, py = disc(22, week * 1.15, -i * 10.5 - day + wave, 0.36)
            rev = (k + 1) % 7 == 0
            parts.append((px, py, ACCENT if rev else INK, one_dot(22, 0.40 if rev else 0.33)))
    x, y, c, s = cat(parts)
    raw = np.ptp(y)
    x, y = fit(x, y)
    s = s * np.ptp(y) / raw
    return (x, y, c, s), [], [["ink", "Lesson"], ["accent", "Revision lesson"]]


def pertrophy():
    """Fitness, fatigue and readiness over a 12-week block, from the app's Banister constants."""
    tau_fit, tau_fat, w = 30.0, 5.0, 1.3   # ml_engine/models/simple_lifting_predictor.py
    days = np.arange(0, 112, 0.25)
    sessions = [d for wk in range(12) for d in (wk * 7, wk * 7 + 2, wk * 7 + 4) if wk != 7]  # week 8 is a deload
    def resp(tau):
        return sum(np.where(days >= t, np.exp(-(days - t) / tau), 0) for t in sessions)
    fit_c, fat_c = resp(tau_fit), w * resp(tau_fat)
    ready = fit_c - fat_c
    parts = []
    for curve, colour, n, size in ((fit_c, 3, 1700, 15), (fat_c, 4, 1700, 15), (ready, ACCENT, 2300, 21)):
        px, py = along(days / 112 * 14, curve, n, 0.012)
        parts.append((px, py, colour, size))
    sx = np.array(sessions) / 112 * 14
    parts.append((np.repeat(sx, 9), np.tile(np.linspace(-0.9, -0.5, 9), len(sx)), MUTED, 10))
    x, y, c, s = cat(parts)
    x, y = fit(x, y)
    return (x, y, c, s), [BLUE, RED], [[BLUE, "Fitness"], [RED, "Fatigue"], ["accent", "Readiness"], ["muted", "Session"]]


def scrape():
    """Sector tags on the lobby register the toolkit collects; area follows the count."""
    stats = json.loads((SRC / "eu-parl-observatory/site/data/stats.json").read_text())
    tags = stats["tag_counts"]
    items = sorted(tags.items(), key=lambda kv: -kv[1])
    total = sum(v for _, v in items)
    r = np.array([np.sqrt(v / total) for _, v in items])
    pos = rng.normal(0, 0.3, (len(r), 2))
    for _ in range(4000):  # pull to the centre, push overlapping discs apart
        pos *= 0.995
        for i in range(len(r)):
            d = pos[i] - pos
            dist = np.hypot(*d.T) + 1e-9
            over = (r[i] + r) * 1.06 - dist
            over[i] = 0
            push = (d.T / dist * np.clip(over, 0, None)).T.sum(0)
            pos[i] += push * 0.5
    pal = [GREEN, BLUE, ORANGE, PURPLE, RED, PINK, BROWN, "#3bb5c4", "#c9a227", "#7d8597"]
    parts = []
    for i, (_, v) in enumerate(items):
        n = max(8, round(N * v / total))
        px, py = disc(n, pos[i, 0], pos[i, 1], r[i])
        parts.append((px, py, 3 + i, 15))
    x, y, c, s = cat(parts)
    x, y = fit(x, y)
    return (x, y, c, s), pal, [[p, stats["tag_labels"].get(k, k)] for p, (k, _) in zip(pal, items)]


def optiver():
    """Volatility contagion between the 20 most systemic stocks, read from the published matrix."""
    from PIL import Image
    im = np.asarray(Image.open(SRC / "optiver-volatility-gnn/results/contagion_matrix.png").convert("RGB"), float)
    x0, x1, y0, k = 108, 1678, 100, 20
    cell = (x1 - x0) / k
    w = np.zeros((k, k))
    for i in range(k):
        for j in range(k):
            cy, cx = int(y0 + (i + 0.5) * cell), int(x0 + (j + 0.5) * cell)
            g = im[cy - 8:cy + 8, cx - 8:cx + 8, 1].mean()
            b = im[cy - 8:cy + 8, cx - 8:cx + 8, 2].mean()
            w[i, j] = 1 - (g + b * 0.25) / (255 * 1.25)  # YlOrRd runs light to dark
    w = (w - w.min()) / (w.max() - w.min())
    parts = []
    for i in range(k):
        for j in range(k):
            r = 0.1 + 0.36 * np.sqrt(w[i, j])  # one bubble per pair of stocks
            px, py = disc(N // (k * k), j, -i, r)
            colour = 3 if w[i, j] > 0.62 else 4 if w[i, j] > 0.3 else MUTED
            parts.append((px, py, colour, one_dot(N // (k * k), r)))
    x, y, c, s = cat(parts)
    raw = np.ptp(y)
    x, y = fit(x, y)
    s = s * np.ptp(y) / raw
    return (x, y, c, s), [RED, ORANGE], [[RED, "Strong link"], [ORANGE, "Medium"], ["muted", "Weak"]]


def econ():
    """Policy rate in paired runs: Taylor rule against the learned policy after a financial shock."""
    import pandas as pd
    df = pd.read_parquet(SRC / "econlab-causal-macro-rl/results/data/counterfactual_panel.parquet")
    parts = []
    for name, sub in df.groupby("policy"):
        base = "taylor" in str(name).lower()
        colour = INK if base else ACCENT
        run = (sub["period"] == 0).cumsum()  # the file stores the runs one after another
        for _, g in list(sub.groupby(run))[:14]:
            px, py = along(g["period"].to_numpy(float) / 10, g["policy_rate"].to_numpy(float) * 100, 110)
            parts.append((px, py, colour, 8))
        mean = sub.groupby("period")["policy_rate"].mean()
        px, py = along(mean.index.to_numpy(float) / 10, mean.to_numpy(float) * 100, 1400, 0.012)
        parts.append((px, py, colour, 22))
    x, y, c, s = cat(parts)
    x, y = fit(x, y)
    return (x, y, c, s), [], [["ink", "Taylor rule"], ["accent", "Learned policy (SAC)"]]


def hvac():
    """Room temperature over one cold day under three controllers, with the 21 to 23 degree band."""
    repo = SRC / "smart-hvac-rl-lab"
    sys.path.insert(0, str(repo / "src"))
    from smart_hvac.core.parameters import Parameters
    from smart_hvac.control.thermostat import Thermostat
    from smart_hvac.control.pid_controller import PIDController
    from smart_hvac.evaluation.rollouts import run_episode
    from smart_hvac.envs.hvac_env import HvacEnv
    params = Parameters()
    policies = {"Thermostat": Thermostat(params), "PID": PIDController(params)}
    model = repo / "results/models/sac_hvac.zip"
    if model.exists():
        from smart_hvac.rl.policies import load_sac
        policies["SAC"] = load_sac(str(model))
    parts = []
    for i, pol in enumerate(policies.values()):
        df = run_episode(pol, HvacEnv(params=params, day_type="cold", seed=42), seed=42)
        px, py = along(df["t_hours"].to_numpy(float) / 24 * 9, df["T_in"].to_numpy(float), 1700, 0.01)
        parts.append((px, py, 3 + i, 22 if i == 2 else 12))
    for level in (params.T_min, params.T_max):
        parts.append((np.linspace(0, 9, 150), np.full(150, level), MUTED, 10))
    x, y, c, s = cat(parts)
    x, y = fit(x, y)
    return (x, y, c, s), [ORANGE, BLUE, GREEN], [[ORANGE, "Thermostat"], [BLUE, "PID"], [GREEN, "SAC"], ["muted", "Comfort band"]]


def marketmaker():
    """Profit of each of 50 seeded episodes for three quoting policies."""
    res = json.loads((SRC / "deep-rl-market-maker-lob/data/processed/simulations/compare_results.json").read_text())
    parts, each = [], 38
    lo = min(e["total_pnl"] for v in res.values() for e in v)
    hi = max(e["total_pnl"] for v in res.values() for e in v)
    scale = 3.0 / (hi - lo)
    for i, (name, eps) in enumerate(res.items()):
        ys = np.sort([e["total_pnl"] for e in eps]) * scale
        placed = []
        for yv in ys:  # beeswarm: slide sideways until the dot is free
            off = 0.0
            for step in range(200):
                off = (step // 2 + 1) * 0.055 * (1 if step % 2 else -1) if step else 0.0
                if all((off - o) ** 2 + (yv - p) ** 2 > 0.062 ** 2 for o, p in placed):
                    break
            placed.append((off, yv))
            px, py = disc(each, i * 1.25 + off, yv, 0.026)
            parts.append((px, py, 3 + i, one_dot(each, 0.027)))
    n_dots = len(parts) * each
    parts.append((np.linspace(-0.5, 3.0, 300), np.zeros(300), MUTED, 9))
    x, y, c, s = cat(parts)
    raw = np.ptp(y)
    x, y = fit(x, y)
    s[:n_dots] *= np.ptp(y) / raw
    return (x, y, c, s), [BLUE, ORANGE, GREEN], [[BLUE, "Avellaneda-Stoikov"], [ORANGE, "DQN"], [GREEN, "DQN with volatility"]]


def cropland():
    """Aweil, South Sudan: cells flooded in 2022, the Lol river and the hand-labelled sample points."""
    import pandas as pd
    base = UNI / "Y3/Q1/Capstone/group_repo/cropland"
    pts = pd.read_csv(base / "results/map_values.csv", usecols=["id", "area", "lon", "lat"]).merge(
        pd.read_csv(base / "labels_final.csv", usecols=["id", "final"]), on="id")
    pts = pts[pts["area"] == "aweil"]
    flood = pd.read_csv(base / "results/flood_cells_aweil_2022.csv", usecols=["lat", "lon", "days"])
    flood = flood.sample(3600, random_state=404, weights=np.sqrt(flood["days"]))
    river = json.loads((base / "lol_river_osm.geojson").read_text())
    lon0, lon1, lat0, lat1 = pts["lon"].min(), pts["lon"].max(), pts["lat"].min(), pts["lat"].max()
    parts = [(flood["lon"].to_numpy(), flood["lat"].to_numpy(), 3, 6 + 2.2 * np.sqrt(flood["days"].to_numpy()))]
    for feat in river["features"]:
        geom = feat["geometry"]
        lines = [geom["coordinates"]] if geom["type"] == "LineString" else geom["coordinates"]
        for line in lines:
            xy = np.array(line, float)
            xy = xy[(xy[:, 0] >= lon0) & (xy[:, 0] <= lon1) & (xy[:, 1] >= lat0) & (xy[:, 1] <= lat1)]
            if len(xy) > 1:
                n = max(2, int(np.hypot(*np.diff(xy, axis=0).T).sum() * 260))
                px, py = along(xy[:, 0], xy[:, 1], n)
                parts.append((px, py, INK, 9))
    r = 0.011
    for _, p in pts.iterrows():
        crop = str(p["final"]).startswith("crop")
        colour = ACCENT if crop else MUTED if p["final"] == "disagreed" else INK
        px, py = disc(5, p["lon"], p["lat"], r)
        parts.append((px, py, colour, one_dot(5, r * (1.0 if crop else 0.62))))
    x, y, c, s = cat(parts)
    n_bg = len(x) - 5 * len(pts)
    raw = np.ptp(x)
    x, y = fit(x, y)
    s[n_bg:] *= np.ptp(x) / raw
    return (x, y, c, s), [BLUE], [[BLUE, "Flooded in 2022"], ["ink", "Lol river and non-crop points"], ["accent", "Labelled cropland"], ["muted", "Labellers disagreed"]]


def crime():
    """Police forces of England and Wales by recorded crimes per officer (height); area follows officers."""
    import pandas as pd
    base = UNI / "Y2/Q4/cbl/CBL020_group29/outputs"
    wf = pd.read_csv(base / "workforce_demand_capacity.csv")
    kind = pd.read_csv(base / "07_clustering/force_clusters.csv", usecols=["force_clean", "urban_rural"])
    wf = wf.merge(kind, left_on="crime_force", right_on="force_clean", how="left")
    order = ["Urban", "Mixed", "Rural"]
    wf = wf.sort_values("officers_fte", ascending=False).reset_index(drop=True)
    ly = wf["crimes_per_officer"].to_numpy(float)
    ly = (ly - ly.min()) / np.ptp(ly) * 1.7
    rad = 0.03 + 0.15 * np.sqrt(wf["officers_fte"].to_numpy(float) / wf["officers_fte"].max())
    lx = np.zeros(len(wf))
    for i in range(len(wf)):  # beeswarm: the height is the value, slide sideways until the bubble is free
        for step in range(400):
            off = ((step + 1) // 2) * 0.02 * (1 if step % 2 else -1)
            if all((off - lx[j]) ** 2 + (ly[i] - ly[j]) ** 2 > (rad[i] + rad[j] + 0.012) ** 2 for j in range(i)):
                lx[i] = off
                break
    each, parts = N // len(wf), []
    for i, row in wf.iterrows():
        r = rad[i]
        colour = 3 + order.index(row["urban_rural"]) if row["urban_rural"] in order else MUTED
        px, py = disc(each, lx[i], ly[i], r)
        parts.append((px, py, colour, 3.6 * 1500 * r / np.sqrt(each)))  # dots just touch inside the disc
    x, y, c, s = cat(parts)
    raw = np.ptp(x)
    x, y = fit(x, y)
    s = s * np.ptp(x) / raw
    pal = [PURPLE, ORANGE, GREEN]
    return (x, y, c, s), pal, [[p, o] for p, o in zip(pal, order)]


def xray():
    """Where 100 X-rays of each true class end up, from the group's final confusion matrix."""
    # more_artifacts/confusion_matrix_final_03_12_15_32.png in the group repository (row-normalised, percent)
    classes = ["Atelectasis", "Effusion", "Infiltration", "No Finding", "Nodule", "Pneumothorax"]
    matrix = [[47.9, 9.0, 5.0, 30.2, 1.3, 6.5], [13.4, 57.6, 8.7, 11.1, 0.7, 8.5], [13.4, 8.3, 23.6, 49.2, 1.6, 3.9],
              [11.9, 5.7, 7.7, 67.3, 1.9, 5.5], [10.9, 3.7, 10.7, 55.6, 11.2, 7.9], [9.0, 10.6, 9.5, 20.1, 0.9, 49.9]]
    healthy, parts = classes.index("No Finding"), []
    for k, row in enumerate(matrix):
        correct = round(row[k])
        if k == healthy:
            groups = [(ACCENT, correct), (4, 100 - correct)]              # the rest are false alarms
        else:
            missed = round(row[healthy])
            groups = [(ACCENT, correct), (3, missed), (MUTED, 100 - correct - missed)]
        colours = [col for col, n in groups for _ in range(n)]
        bx, by = (k % 3) * 12.5, -(k // 3) * 12.5
        for j, col in enumerate(colours):
            px, py = disc(10, bx + j % 10, by - j // 10, 0.4)
            parts.append((px, py, col, one_dot(10, 0.4)))
    x, y, c, s = cat(parts)
    raw = np.ptp(x)
    x, y = fit(x, y)
    s = s * np.ptp(x) / raw
    return (x, y, c, s), [RED, ORANGE], [["accent", "Correct"], [RED, "Disease called no finding"], ["muted", "Other disease"], [ORANGE, "False alarm"]]


FIGURES = {f.__name__: f for f in (reddit, eu, diamond, marea, pertrophy, scrape, optiver, econ, hvac, marketmaker,
                                   cropland, crime, xray)}


def save(name, data, palette, legend):
    x, y, c, s = (np.asarray(a) for a in data)
    n = len(x)
    if n >= N:
        keep = np.sort(rng.choice(n, N, replace=False))
        x, y, c, s = x[keep], y[keep], c[keep], s[keep]
    else:  # pad with hidden copies so every figure has N points
        extra = rng.choice(n, N - n)
        x, y, c = np.concatenate([x, x[extra]]), np.concatenate([y, y[extra]]), np.concatenate([c, c[extra]])
        s = np.concatenate([s, np.zeros(N - n)])
    order = np.lexsort((y, x))  # left to right, so a morph sweeps instead of crossing at random
    xy = np.clip(np.stack([x, y], 1)[order] * 32767, -32767, 32767).astype("<i2")
    blob = xy.tobytes() + c[order].astype(np.uint8).tobytes() + np.clip(s[order], 0, 255).astype(np.uint8).tobytes()
    assert len(blob) == N * 6
    (OUT / f"{name}.bin").write_bytes(blob)
    index_path = OUT / "index.json"
    index = json.loads(index_path.read_text()) if index_path.exists() else {"n": N, "figures": {}}
    index["n"] = N
    index["figures"][name] = {"palette": palette, "legend": legend}
    index_path.write_text(json.dumps(index, indent=1) + "\n")
    print(f"{name}: {n} points -> figures/{name}.bin")


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    unknown = [a for a in sys.argv[1:] if a not in FIGURES]
    if unknown:
        sys.exit(f"unknown figure: {', '.join(unknown)} (have: {', '.join(FIGURES)})")
    for name in sys.argv[1:] or FIGURES:
        save(name, *FIGURES[name]())
