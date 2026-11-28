// Portfolio page: renders projects.json and draws each project's figure as WebGL points.
(async function () {
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const root = document.documentElement;

  // ---------------------------------------------------------------- loading
  let done = 0;
  const steps = 4;
  const tick = (v) => { done++; $('#pct').textContent = Math.round((done / steps) * 100); return v; };
  const json = (url) => fetch(url).then((r) => { if (!r.ok) throw new Error(url); return r.json(); });
  let data, index;
  try {
    [data, index] = await Promise.all([json('projects.json').then(tick), json('figures/index.json').then(tick)]);
  } catch (e) {
    document.body.classList.add('ready');
    $('#work').innerHTML = '<p class="noscript">The project list could not be loaded. It is also on <a href="https://github.com/Matteo404404">GitHub</a>.</p>';
    return;
  }
  const N = index.n;
  const projects = data.projects;
  const items = [...projects, ...data.coursework];  // everything that has a figure, in page order

  // ---------------------------------------------------------------- content
  $('#role').textContent = data.person.role;
  $('#intro').textContent = data.person.intro;
  $('#about-text').textContent = data.person.about;
  $('#updated').textContent = 'Updated ' + data.updated;

  // Each project gets a composition: text on one side and the figure on the other, or a large figure with the
  // text on a plate. The course projects run as a horizontal strip pinned while you scroll.
  const CYCLE = ['left', 'right', 'full'];
  const groups = [['tool', 'Tools I use'], ['research', 'Research projects'], ['course', 'At TU/e']];
  const repoLinks = (p) => '<p class="links"><a class="arrow" href="' + esc(p.repo) + '">Repository <span aria-hidden="true">↗</span></a>' +
    (p.live ? '<a class="arrow" href="' + esc(p.live) + '">Live site <span aria-hidden="true">↗</span></a>' : '') + '</p>';
  let no = 0;
  $('#work').innerHTML = groups.map(([kind, title]) => {
    const list = kind === 'course' ? data.coursework : projects.filter((p) => p.kind === kind);
    const arts = list.map((p) => {
      no++;
      const num = '<b>' + String(no).padStart(2, '0') + '</b>';
      let inner, layout = CYCLE[(no - 1) % CYCLE.length];
      if (kind === 'course') {
        layout = 'strip';
        inner = '<p class="meta">' + num + '<span>' + esc(p.context) + '</span><span>' + esc(p.period) + '</span><span>Group project</span></p>' +
          '<h3 class="t">' + esc(p.title) + '</h3><p class="summary">' + esc(p.summary) + '</p>' + (p.repo ? repoLinks(p) : '');
      } else {
        inner = '<p class="meta">' + num + '<span>' + esc(p.id) + '</span></p>' + (kind === 'tool'
          ? '<h3>' + esc(p.title) + '</h3><p class="summary">' + esc(p.summary) + '</p>'
          : '<h3 class="q">' + esc(p.question) + '</h3><dl class="result"><dt>What came out</dt><dd><span>' + esc(p.result) + '</span></dd></dl>') + repoLinks(p);
      }
      return '<article class="panel ' + (kind === 'course' ? 'card' : 'l-' + layout) + '" id="' + esc(p.id) + '" data-layout="' + layout + '"><div class="copy">' + inner + '</div></article>';
    }).join('');
    return '<h2 class="group-title">' + title + ' <small>' + String(list.length).padStart(2, '0') + '</small></h2>' +
      (kind === 'course' ? '<div class="strip" id="strip" style="--cards:' + list.length + '"><div class="strip-view"><div class="strip-track">' + arts + '</div></div></div>' : arts);
  }).join('');

  const stats = projects.filter((p) => p.stat).map((p) => '<span>' + esc(p.stat) + '</span>').join('');
  $('#marquee').innerHTML = stats + stats + stats + stats;
  const names = items.map((p) => '<span>' + esc(p.title || p.id) + '</span>').join('');
  $('#marquee2').innerHTML = names + names;

  // ---------------------------------------------------------------- figures
  const cache = new Map();
  const loadFigure = (id) => {
    if (!cache.has(id)) {
      cache.set(id, fetch('figures/' + id + '.bin').then((r) => r.arrayBuffer()).then((buf) => ({
        id,
        xy: new Int16Array(buf, 0, N * 2),
        c: new Uint8Array(buf, N * 4, N),
        s: new Uint8Array(buf, N * 5, N),
        z: index.figures[id].z && buf.byteLength >= N * 8 ? new Int16Array(buf, N * 6, N) : null,  // 3D figures carry depth after the sizes (a stale cached file has none)
        turn: index.figures[id].turn,
        pitch: index.figures[id].pitch || 0,
        palette: index.figures[id].palette,
      })));
    }
    return cache.get(id);
  };
  const scatter = (() => {  // loose field used before the first figure and behind the text sections
    const xy = new Int16Array(N * 2), c = new Uint8Array(N), s = new Uint8Array(N);
    let seed = 404;
    const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
    for (let i = 0; i < N; i++) {
      const x = (i / N) * 2 - 1 + (rnd() - 0.5) * 0.2;  // keeps the left-to-right order the figures use
      xy[i * 2] = x * 30000;
      xy[i * 2 + 1] = (rnd() * 2 - 1) * 30000;
      const k = rnd();
      c[i] = k > 0.965 ? 2 : k > 0.6 ? 0 : 1;
      s[i] = 6 + rnd() * rnd() * 34;
    }
    return { id: 'scatter', xy, c, s, z: null, palette: [] };
  })();

  // ---------------------------------------------------------------- stage
  const canvas = $('#gl');
  const gl = canvas.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: true });
  const fonts = (document.fonts ? document.fonts.ready : Promise.resolve()).then(tick);
  const first = loadFigure(projects.find((p) => p.figure.id === 'reddit') ? 'reddit' : projects[0].figure.id).then(tick);

  const hex = (h) => { const v = parseInt(h.slice(1), 16); return [(v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255]; };
  const themeColours = () => {
    const cs = getComputedStyle(root);
    return ['--ink', '--muted', '--accent'].map((k) => cs.getPropertyValue(k).trim());
  };
  let theme = themeColours();
  const colourOf = (fig, idx) => (idx < 3 ? theme[idx] : fig.palette[idx - 3] || theme[1]);

  let stage = null;
  if (gl) {
    const vs = `
      attribute vec3 aFrom, aTo, aCF, aCT; attribute float aSF, aST; attribute vec4 aR;
      uniform float uT, uTime, uScale, uSize, uPR, uMotion, uSpread, uRoll, uBurst; uniform vec2 uRes, uCenter, uPointer, uTilt, uRotF, uRotT;
      varying vec3 vC; varying float vA;
      vec3 turn(vec3 q, vec2 a) {  // a.x around the vertical axis, then a.y around the horizontal one
        vec2 cs = vec2(cos(a.x), sin(a.x)), ct = vec2(cos(a.y), sin(a.y));
        q = vec3(q.x * cs.x + q.z * cs.y, q.y, q.z * cs.x - q.x * cs.y);
        return vec3(q.x, q.y * ct.x - q.z * ct.y, q.y * ct.y + q.z * ct.x);
      }
      void main() {
        float l = clamp((uT - aR.z * 0.6) / 0.4, 0.0, 1.0);
        float e = l * l * l * (l * (l * 6.0 - 15.0) + 10.0);
        vec3 p3 = mix(turn(aFrom, uRotF), turn(aTo, uRotT), e);
        float depth = 1.0 / (1.0 - p3.z * 0.22);  // perspective; flat figures have z = 0 and stay as they were
        vec2 p = p3.xy * depth;
        float mid = sin(3.14159 * e);
        float ang = aR.x * 6.2831 + uTime * 0.5;
        p += mid * 0.2 * (0.35 + aR.y) * vec2(cos(ang + p.y * 3.0), sin(ang * 1.3 + p.x * 3.0)) * uMotion;
        p += 0.004 * vec2(sin(uTime * 0.9 + aR.x * 40.0), cos(uTime * 0.7 + aR.y * 40.0)) * uMotion;
        p *= 1.0 + uSpread;
        float ba = aR.x * 6.2831 + uTime * 0.3;  // scroll transitions scatter the points outwards and let them regroup
        p += uBurst * (0.25 + aR.y) * vec2(cos(ba), sin(ba));
        vec2 rl = vec2(cos(uRoll), sin(uRoll));  // the whole figure rolls in its plane as it travels
        p = vec2(p.x * rl.x - p.y * rl.y, p.x * rl.y + p.y * rl.x);
        float z = aR.w - 0.5;
        p += z * uTilt * (0.3 + mid);
        vec2 d = p - uPointer;
        p += normalize(d + 1e-5) * exp(-dot(d, d) / (uPR * uPR)) * uPR * 0.85;
        vec2 px = uCenter + vec2(p.x, -p.y) * uScale;
        gl_Position = vec4(px / uRes * 2.0 - 1.0, 0.0, 1.0);
        gl_Position.y = -gl_Position.y;
        float size = mix(aSF, aST, e);
        gl_PointSize = size * uSize * (1.0 + z * 0.5 + mid * 0.5) * depth;
        vC = mix(aCF, aCT, e);
        vA = smoothstep(0.0, 0.4, size) * clamp(1.0 + p3.z * 1.6, 0.22, 1.0);  // the far side fades
      }`;
    const fs = `
      precision mediump float; varying vec3 vC; varying float vA; uniform float uAlpha;
      void main() {
        float a = smoothstep(0.5, 0.36, length(gl_PointCoord - 0.5)) * vA * uAlpha;
        gl_FragColor = vec4(vC * a, a);
      }`;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, vs));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(prog);
    if (gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.useProgram(prog);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      const arr = { aFrom: new Float32Array(N * 3), aTo: new Float32Array(N * 3), aCF: new Float32Array(N * 3), aCT: new Float32Array(N * 3), aSF: new Float32Array(N), aST: new Float32Array(N), aR: new Float32Array(N * 4) };
      const size = { aFrom: 3, aTo: 3, aCF: 3, aCT: 3, aSF: 1, aST: 1, aR: 4 };
      const buf = {};
      const upload = (name) => {
        gl.bindBuffer(gl.ARRAY_BUFFER, buf[name]);
        gl.bufferData(gl.ARRAY_BUFFER, arr[name], gl.DYNAMIC_DRAW);
      };
      const loc = {};
      for (const name in arr) {
        buf[name] = gl.createBuffer();
        upload(name);
        loc[name] = gl.getAttribLocation(prog, name);
        gl.enableVertexAttribArray(loc[name]);
      }
      const use = (set) => {  // point the attributes at one set of buffers
        for (const name in size) { gl.bindBuffer(gl.ARRAY_BUFFER, set[name]); gl.vertexAttribPointer(loc[name], size[name], gl.FLOAT, false, 0, 0); }
      };
      for (let i = 0; i < N; i++) {
        arr.aR[i * 4] = Math.random();
        arr.aR[i * 4 + 1] = Math.random();
        arr.aR[i * 4 + 2] = Math.min(1, (i / N) * 0.55 + Math.random() * 0.45);  // sweep left to right
        arr.aR[i * 4 + 3] = Math.random();
      }
      upload('aR');
      const U = {};
      for (const n of ['uT', 'uTime', 'uScale', 'uSize', 'uPR', 'uMotion', 'uSpread', 'uRes', 'uCenter', 'uPointer', 'uTilt', 'uAlpha', 'uRotF', 'uRotT', 'uRoll', 'uBurst']) U[n] = gl.getUniformLocation(prog, n);

      const fill = (fig, pos, col, siz) => {
        const cols = new Map();
        for (let i = 0; i < N; i++) {
          pos[i * 3] = fig.xy[i * 2] / 32767;
          pos[i * 3 + 1] = fig.xy[i * 2 + 1] / 32767;
          pos[i * 3 + 2] = fig.z ? fig.z[i] / 32767 : 0;
          const key = fig.c[i];
          if (!cols.has(key)) cols.set(key, hex(colourOf(fig, key)));
          col.set(cols.get(key), i * 3);
          siz[i] = fig.s[i] / 10;
        }
      };
      const turn = (a, i, [yaw, pitch]) => {  // same as turn() in the shader
        const x = a[i * 3], y = a[i * 3 + 1], z = a[i * 3 + 2];
        const cx = Math.cos(yaw), sx = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
        const x1 = x * cx + z * sx, z1 = z * cx - x * sx;
        return [x1, y * cp - z1 * sp, y * sp + z1 * cp];
      };
      stage = {
        t: 1, start: 0, dur: 1, fig: null, rotF: [0, 0], rotT: [0, 0],
        show(fig, dur) {
          if (this.fig === fig) return;
          if (this.fig) {  // bake where each point is now, turned as it is drawn, so a morph can be interrupted
            for (let i = 0; i < N; i++) {
              const l = Math.min(1, Math.max(0, (this.t - arr.aR[i * 4 + 2] * 0.6) / 0.4));
              const e = l * l * l * (l * (l * 6 - 15) + 10);
              const a = turn(arr.aFrom, i, this.rotF), b = turn(arr.aTo, i, this.rotT);
              for (let j = 0; j < 3; j++) arr.aFrom[i * 3 + j] = a[j] + (b[j] - a[j]) * e;
              for (const [p, q, k] of [[arr.aCF, arr.aCT, 3], [arr.aSF, arr.aST, 1]]) {
                for (let j = 0; j < k; j++) p[i * k + j] += (q[i * k + j] - p[i * k + j]) * e;
              }
            }
            this.rotF = [0, 0];
          } else {
            fill(scatter, arr.aFrom, arr.aCF, arr.aSF);
          }
          fill(fig, arr.aTo, arr.aCT, arr.aST);
          for (const n of ['aFrom', 'aTo', 'aCF', 'aCT', 'aSF', 'aST']) upload(n);
          this.fig = fig;
          this.t = reduce ? 1 : 0;
          this.start = performance.now();
          this.y0 = scrollY;
          this.dur = dur || 1500;
        },
        recolour() {
          if (!this.fig) return;
          fill(this.fig, arr.aTo, arr.aCT, arr.aST);
          arr.aCF.set(arr.aCT);
          upload('aCF'); upload('aCT');
        },
      };
      stage.U = U;
      stage.use = () => use(buf);
      stage.use();

      // a sparse field of dots over the whole page, so the cursor has something to push everywhere
      if (finePointer && !reduce) {
        const M = 520, a = { pos: new Float32Array(M * 3), col: new Float32Array(M * 3), siz: new Float32Array(M), r: new Float32Array(M * 4) };
        for (let i = 0; i < M; i++) {
          a.pos[i * 3] = Math.random() * 2 - 1;
          a.pos[i * 3 + 1] = Math.random() * 2 - 1;
          a.siz[i] = 1.6 + Math.random() * Math.random() * 4.5;
          for (let j = 0; j < 4; j++) a.r[i * 4 + j] = Math.random();
        }
        const mk = (data) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW); return b; };
        const pos = mk(a.pos), siz = mk(a.siz), col = mk(a.col);
        const set = { aFrom: pos, aTo: pos, aCF: col, aCT: col, aSF: siz, aST: siz, aR: mk(a.r) };
        stage.ambient = {
          count: M,
          use: () => use(set),
          recolour() {
            const muted = hex(theme[1]), accent = hex(theme[2]);
            for (let i = 0; i < M; i++) a.col.set(a.r[i * 4] > 0.93 ? accent : muted, i * 3);
            gl.bindBuffer(gl.ARRAY_BUFFER, col);
            gl.bufferData(gl.ARRAY_BUFFER, a.col, gl.DYNAMIC_DRAW);
          },
        };
        stage.ambient.recolour();
      }
    }
  }
  if (!stage) root.classList.add('no-gl');

  // ---------------------------------------------------------------- caption
  const figEl = $('#fig');
  let captionFor = null, swapTimer = 0;
  const setCaption = (p, layout) => {
    if (captionFor === p) return;
    captionFor = p;
    clearTimeout(swapTimer);
    figEl.classList.add('swap');
    swapTimer = setTimeout(() => {
      $('#fig-no').textContent = 'Fig. ' + String(items.indexOf(p) + 1).padStart(2, '0');
      const name = $('#fig-name');
      name.textContent = p.kind ? p.id : p.context;
      name.href = '#' + p.id;
      $('#fig-cap').textContent = p.figure.caption;
      const roles = { ink: 0, muted: 1, accent: 2 };
      $('#fig-legend').innerHTML = (index.figures[p.figure.id].legend || []).map(([col, label]) =>
        '<li><i style="background:' + (col in roles ? 'var(--' + col + ')' : esc(col)) + '"></i>' + esc(label) + '</li>').join('');
      document.body.dataset.layout = layout;  // the caption follows the figure's side
      figEl.classList.remove('swap');
    }, 180);
  };

  // ---------------------------------------------------------------- scenes
  // The page is a list of stops, one per place the figure rests (hero, each panel, each strip card, about,
  // contact). Between two stops the scroll position moves the figure along a path: it rolls across to the other
  // side, or rolls out of the screen and the next one rolls in, scattering and regrouping on the way.
  root.classList.toggle('motion', !reduce);
  const panels = [...document.querySelectorAll('.panel')];
  const cards = panels.filter((el) => el.classList.contains('card'));
  const stripEl = $('#strip'), stripTrack = stripEl && stripEl.querySelector('.strip-track'), stripView = stripEl && stripEl.querySelector('.strip-view');
  const pinned = stripEl && !reduce && cards.length > 1;  // with reduced motion the cards are a plain vertical list
  const byId = Object.fromEntries(items.map((p) => [p.id, p]));
  const heroFirst = ['reddit-polarization-lab', 'eu-parl-observatory', 'cropland-south-sudan', 'ai-pertrophy', 'diamond-eq', 'optiver-volatility-gnn', 'chest-xray', 'marea'].map((id) => byId[id]).filter(Boolean);
  const heroOrder = [...heroFirst, ...items.filter((p) => !heroFirst.includes(p))];
  let heroAt = 0, heroTimer = 0, scene = 'hero', active = null, wanted;

  const want = (p, layout, dur) => {
    if (wanted === p) return;
    wanted = p;
    if (p) setCaption(p, layout);
    if (!stage) return;
    if (!p) return stage.show(scatter, dur || 1700);
    loadFigure(p.figure.id).then((fig) => { if (wanted === p) stage.show(fig, dur); });
  };
  const cycle = () => {
    clearTimeout(heroTimer);
    if (reduce) return;
    heroTimer = setTimeout(() => {
      if (scene === 'hero' && !document.hidden) { heroAt = (heroAt + 1) % heroOrder.length; want(heroOrder[heroAt], 'hero'); }
      cycle();
    }, 6000);
  };
  const step = (d) => { heroAt = (heroAt + d + heroOrder.length) % heroOrder.length; want(heroOrder[heroAt], 'hero', 1200); cycle(); };
  $('#fig-prev').addEventListener('click', () => step(-1));
  $('#fig-next').addEventListener('click', () => step(1));

  const docTop = (el) => { let t = 0; for (let e = el; e; e = e.offsetParent) t += e.offsetTop; return t; };
  let stops = [], strip = { top: 0, len: 1, cardW: 1 }, contactTop = 0;
  const measure = () => {
    const h = innerHeight, list = [{ y: 0, layout: 'hero', scene: 'hero' }];
    for (const el of panels) {
      if (pinned && el.classList.contains('card')) continue;
      // phones: the text starts below the figure, so the panel rests with its top at the top of the screen
      const y = innerWidth <= 820 ? docTop(el) : docTop(el) + el.offsetHeight / 2 - h / 2;
      list.push({ y, layout: el.dataset.layout === 'strip' ? 'right' : el.dataset.layout, item: byId[el.id], el, scene: 'work' });
    }
    if (pinned) {
      strip = { top: docTop(stripEl), len: Math.max(1, stripEl.offsetHeight - stripView.offsetHeight), cardW: cards[0].offsetWidth };
      cards.forEach((el, k) => list.push({ y: strip.top + (strip.len * k) / (cards.length - 1), layout: 'strip', k, item: byId[el.id], el, scene: 'work' }));
    }
    const about = $('#about'), contact = $('#contact'), maxY = document.documentElement.scrollHeight - h;
    contactTop = docTop(contact);
    list.push({ y: docTop(about) + about.offsetHeight / 2 - h / 2, layout: 'about', scene: 'about' });
    list.push({ y: Math.min(maxY, contactTop + contact.offsetHeight / 2 - h / 2), layout: 'contact', scene: 'contact' });
    for (let i = 1; i < list.length; i++) list[i].y = Math.max(list[i].y, list[i - 1].y + 1);
    stops = list;
  };

  // where the figure rests at a stop, in CSS pixels; y is the scroll position (strip cards ride with the strip)
  const poseAt = (s, w, h, y) => {
    const small = w <= 820;
    if (s.layout === 'about' || s.layout === 'contact') {
      return { cx: w / 2, cy: h / 2, r: Math.max(w, h) * 0.5, alpha: s.layout === 'about' ? 0.2 : small ? 0.3 : 0.55, spread: 0.25 };
    }
    let p;
    if (small) p = { cx: w / 2, cy: h * 0.255, r: Math.min(w * 0.44, h * 0.185) };
    else if (s.layout === 'left') p = { cx: w * 0.265, cy: h * 0.5, r: Math.min(h * 0.37, w * 0.235) };
    else if (s.layout === 'full') p = { cx: w * 0.62, cy: h * 0.48, r: Math.min(h * 0.46, w * 0.34) };
    else if (s.layout === 'strip') p = { cx: w * 0.73, cy: h * 0.5, r: Math.min(h * 0.35, w * 0.22) };
    else p = { cx: w * 0.735, cy: h * (s.layout === 'hero' ? 0.47 : 0.5), r: Math.min(h * 0.37, w * 0.235) };
    if (s.layout === 'strip') p.cy += Math.max(0, strip.top - y) + Math.min(0, strip.top + strip.len - y);  // before and after the pin
    return Object.assign(p, { alpha: 1, spread: 0 });
  };
  const clamp01 = (x) => Math.min(1, Math.max(0, x));
  const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const TAU = Math.PI * 2;

  // the figure's pose for a scroll position, plus which stop is active
  const choreograph = (y, w, h) => {
    let j = 0;
    while (j < stops.length - 2 && stops[j + 1].y <= y) j++;
    const A = stops[j], B = stops[j + 1] || A;
    const u = B === A ? 0 : clamp01((y - A.y) / (B.y - A.y));
    const e = reduce ? (u < 0.5 ? 0 : 1) : smooth(0.2, 0.8, u);  // each stop holds still for a while
    const act = e < 0.5 ? A : B;
    const PA = poseAt(A, w, h, y), PB = poseAt(B, w, h, y);
    const field = (s) => s.layout === 'about' || s.layout === 'contact';
    let T;
    if (reduce) {  // no travel: the figure swaps in place behind a fade
      T = Object.assign(e < 0.5 ? PA : PB, { roll: 0, burst: 0 });
      if (!field(A) || !field(B)) T.alpha *= Math.min(1, Math.abs(u - 0.5) * 6);
    } else if (A.layout === 'strip' && B.layout === 'strip') {
      // the figure rides with its card, fades out as the card leaves, and the next one comes in with its card
      const P = act === A ? PA : PB, fade = e < 0.5 ? 1 - smooth(0.12, 0.5, e) : smooth(0.5, 0.88, e);
      T = Object.assign(P, { cx: P.cx + (act.k - A.k - e) * strip.cardW, alpha: fade, burst: (1 - fade) * 0.6, roll: TAU * (A.k + e) });
    } else if (!field(A) && !field(B) && (w <= 820 || Math.abs(PB.cx - PA.cx) < w * 0.15)) {
      // same place on both sides: roll out of the screen, the next figure rolls in from the other edge
      const dir = j % 2 ? 1 : -1, far = w * 0.5 + 1.35 * Math.max(PA.r, PB.r);
      const P = e < 0.5 ? PA : PB, dx = e < 0.5 ? -dir * far * (e * 2) ** 2 : dir * far * (2 - e * 2) ** 2;
      T = Object.assign(P, { cx: P.cx + dx, roll: -dx / P.r, burst: 0.3 * Math.sin(Math.PI * e) });
    } else {
      // travel across, one full turn on the way
      const bump = Math.sin(Math.PI * e), dx = PB.cx - PA.cx;
      T = {};
      for (const k in PA) T[k] = PA[k] + (PB[k] - PA[k]) * e;
      T.roll = field(A) || field(B) || Math.abs(dx) < w * 0.15 ? 0 : -Math.sign(dx) * TAU * e;
      T.alpha *= 1 - 0.7 * bump;  // thin and spread out while it crosses the text column
      T.burst = field(A) && field(B) ? 0 : bump * 0.7;
    }
    return { T, act, e, A };
  };

  if (stripEl) {  // a link in a card that is off to the side scrolls the page to that card
    stripEl.addEventListener('focusin', (ev) => {
      const card = ev.target.closest('.card');
      const s = card && stops.find((x) => x.el === card);
      if (pinned && s && Math.abs(scrollY - s.y) > 4) scrollTo({ top: s.y, behavior: 'instant' });
    });
  }

  const view = { cx: 0, cy: 0, r: 1, alpha: 0, spread: 0, roll: 0, burst: 0 };
  const pointer = { x: 9, y: 9, tx: 9, ty: 9, nx: 0, ny: 0, tnx: 0, tny: 0, px: -9999, py: -9999, sx: -9999, sy: -9999 };
  if (finePointer) {
    addEventListener('pointermove', (e) => {
      pointer.px = e.clientX; pointer.py = e.clientY;
      if (pointer.sx < -9000) { pointer.sx = e.clientX; pointer.sy = e.clientY; }
      pointer.tx = (e.clientX - view.cx) / view.r;
      pointer.ty = -(e.clientY - view.cy) / view.r;
      pointer.tnx = (e.clientX / innerWidth) * 2 - 1;
      pointer.tny = (e.clientY / innerHeight) * 2 - 1;
    }, { passive: true });
    document.addEventListener('pointerleave', () => { pointer.tx = 9; pointer.ty = 9; pointer.px = -9999; pointer.py = -9999; });
  }

  // big titles: every letter is its own span, and the ones near the cursor swell
  const titles = [];
  if (finePointer && !reduce) {
    for (const el of document.querySelectorAll('h1, .contact h2, .group-title, .panel h3:not(.q)')) {
      const swell = el.matches('h1, .contact h2');  // single words per line, so their width may change
      const letters = [];
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      const texts = [];
      while (walker.nextNode()) if (!walker.currentNode.parentElement.closest('small')) texts.push(walker.currentNode);
      el.setAttribute('aria-label', el.textContent.replace(/\s+/g, ' ').trim());
      for (const node of texts) {
        const frag = document.createDocumentFragment();
        for (const part of node.textContent.split(/(\s+)/)) {
          if (!part.trim()) { frag.append(part); continue; }
          const word = document.createElement('span');
          word.className = 'w';
          word.setAttribute('aria-hidden', 'true');
          for (const ch of part) {
            const s = document.createElement('span');
            s.className = 'ch';
            s.textContent = ch;
            word.append(s);
            letters.push({ el: s, v: 0, shown: 0 });
          }
          frag.append(word);
        }
        node.replaceWith(frag);
      }
      titles.push({ el, letters, swell });
    }
  }
  const moveLetters = () => {
    for (const t of titles) {
      const box = t.el.getBoundingClientRect();
      if (box.bottom < -50 || box.top > innerHeight + 50) continue;
      const reach = Math.max(70, parseFloat(getComputedStyle(t.el).fontSize) * 0.85);
      const near = pointer.px > box.left - reach && pointer.px < box.right + reach && pointer.py > box.top - reach && pointer.py < box.bottom + reach;
      const rects = near ? t.letters.map((l) => l.el.getBoundingClientRect()) : null;  // read first, write after
      t.letters.forEach((l, i) => {
        let goal = 0;
        if (rects) {
          const dx = pointer.px - (rects[i].left + rects[i].width / 2), dy = pointer.py - (rects[i].top + rects[i].height / 2);
          goal = Math.exp(-(dx * dx + dy * dy) / (reach * reach));
        }
        l.v += (goal - l.v) * 0.16;
        if (Math.abs(l.v - l.shown) < 0.004) return;
        l.shown = l.v < 0.004 ? 0 : l.v;
        if (t.swell) {
          l.el.style.fontVariationSettings = l.shown ? '"wght" ' + (700 + 100 * l.shown).toFixed(0) + ', "wdth" ' + (86 + 14 * l.shown).toFixed(1) : '';
          l.el.style.transform = l.shown ? 'translateY(' + (-0.035 * l.shown).toFixed(4) + 'em)' : '';
        } else {
          l.el.style.transform = l.shown ? 'translateY(' + (-0.09 * l.shown).toFixed(4) + 'em) scale(' + (1 + 0.07 * l.shown).toFixed(4) + ')' : '';
        }
      });
    }
  };

  const resize = () => {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(innerWidth * dpr);
    canvas.height = Math.round(innerHeight * dpr);
    if (stage) gl.viewport(0, 0, canvas.width, canvas.height);
    measure();
  };
  addEventListener('resize', resize);
  if (window.ResizeObserver) new ResizeObserver(() => measure()).observe($('main'));

  // ---------------------------------------------------------------- theme
  $('#theme').addEventListener('click', () => {
    const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    root.dataset.theme = next;
    try { localStorage.setItem('theme', next); } catch (e) {}
    theme = themeColours();
    if (stage) stage.recolour();
    if (stage && stage.ambient) stage.ambient.recolour();
  });
  // ---------------------------------------------------------------- frame loop
  const track = $('#marquee'), track2 = $('#marquee2'), topbar = $('#topbar'), ring = $('#roll');
  const heroLines = [...document.querySelectorAll('.hero .line')], kin = [...document.querySelectorAll('.contact .kin')];
  const put = (el, prop, v) => { if (el['_' + prop] !== v) { el['_' + prop] = v; el.style[prop] = v; } };  // write only on change
  let lastY = scrollY, drift = 0, vel = 0, dirn = 1, spin = 0, last = performance.now(), started = false, fa = -1;
  const frame = (now) => {
    requestAnimationFrame(frame);
    if (document.hidden) return;
    const dt = Math.min(64, now - last);
    last = now;
    const y = scrollY, w = innerWidth, h = innerHeight, small = w <= 820;
    if (titles.length) moveLetters();  // it reads layout, so it goes before the writes below

    const { T, act, e, A } = choreograph(y, w, h);
    if (act !== active) {
      if (active && active.el) active.el.classList.remove('is-active');
      if (act.el) act.el.classList.add('is-active');
      active = act;
      if (act.scene !== scene) { scene = act.scene; document.body.dataset.scene = scene; }
    }
    if (started) want(act.layout === 'hero' ? heroOrder[heroAt] : act.item || null, act.layout);

    const dy = y - lastY;
    lastY = y;
    topbar.classList.toggle('scrolled', y > 24);
    if (!reduce) {
      vel += (dy / Math.max(dt, 1) - vel) * 0.12;  // px per ms, smoothed
      if (Math.abs(dy) > 0.5) dirn = Math.sign(dy);
      drift += dirn * (dt * 0.035 + Math.abs(dy) * 0.6);
      const skew = 'skewX(' + Math.max(-10, Math.min(10, -vel * 3)).toFixed(1) + 'deg)';
      const half = track.scrollWidth / 2, half2 = track2.scrollWidth / 2;
      if (half) put(track, 'transform', 'translate3d(' + -(((drift % half) + half) % half).toFixed(1) + 'px,0,0) ' + skew);
      if (half2) put(track2, 'transform', 'translate3d(' + ((((drift * 0.8) % half2) + half2) % half2 - half2).toFixed(1) + 'px,0,0) ' + skew);
      spin += dt * 0.012 + dy * 0.18;
      if (ring && y < h * 1.5) put(ring, 'transform', 'rotate(' + spin.toFixed(1) + 'deg)');

      // big type moves with the scroll: the name parts as you leave the hero, the contact title closes in
      if (y < h * 1.5) {
        const k = Math.min(1.5, y / h);
        heroLines.forEach((l, i) => put(l, 'transform', 'translate3d(' + ((i ? 0.1 : -0.16) * k * w).toFixed(1) + 'px,0,0)'));
      }
      const c = 1 - smooth(0, 0.85, (y + h - contactTop) / h);
      kin.forEach((l, i) => put(l, 'transform', 'translate3d(' + ((i ? 1 : -1) * c * w * 0.22).toFixed(1) + 'px,0,0)'));

      // panel text slides in from its outer edge and leaves the same way; on phones it only drifts a little
      for (const s of stops) {
        if (!s.el || s.layout === 'strip') continue;
        const d = (y - s.y) / h;
        if (Math.abs(d) > 1.4) continue;
        const side = s.layout === 'left' && !small ? 1 : -1, a = Math.abs(d);
        const copy = s.el.firstElementChild;
        put(copy, 'transform', 'translate3d(' + (side * a * (small ? 28 : 110)).toFixed(1) + 'px,0,0)');
        if (!small) { const o = (1 - 0.8 * smooth(0.12, 0.45, a)).toFixed(2); for (const ch of copy.children) put(ch, 'opacity', o); }  // the plate behind the text stays solid
        const h3 = copy.querySelector('h3');
        if (h3 && !small) put(h3, 'transform', 'translate3d(' + (side * a * 150).toFixed(1) + 'px,0,0)');
      }
      if (pinned) {
        const s = clamp01((y - strip.top) / strip.len) * (cards.length - 1), i = Math.min(cards.length - 2, Math.floor(s));
        put(stripTrack, 'transform', 'translate3d(' + (-(i + smooth(0.2, 0.8, s - i)) * strip.cardW).toFixed(1) + 'px,0,0)');
      }
    }

    const a = Math.round(clamp01(T.alpha * 1.4) * (1 - Math.sin(Math.PI * e)) * 20) / 20;  // the caption fades out while its figure travels
    if (a !== fa) { fa = a; figEl.style.setProperty('--fa', a); }

    if (!stage) return;
    const jump = Math.abs(T.cx - view.cx) > w * 0.6;  // a figure that left on one side comes back on the other: no visible flight
    const k = 1 - Math.pow(0.001, dt / 260);
    for (const key in view) view[key] += (T[key] - view[key]) * (reduce || jump ? 1 : k);
    const kp = 1 - Math.pow(0.001, dt / 350);
    pointer.x += (pointer.tx - pointer.x) * kp; pointer.y += (pointer.ty - pointer.y) * kp;
    pointer.nx += (pointer.tnx - pointer.nx) * kp; pointer.ny += (pointer.tny - pointer.ny) * kp;
    stage.t = reduce ? 1 : Math.min(1, (now - stage.start) / stage.dur);

    const dpr = canvas.width / innerWidth, U = stage.U;
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(U.uRes, canvas.width, canvas.height);
    gl.uniform1f(U.uTime, now / 1000);
    gl.uniform1f(U.uRoll, 0);
    gl.uniform1f(U.uBurst, 0);
    if (stage.ambient) {
      const half = Math.max(innerWidth, innerHeight) / 2;
      pointer.sx += (pointer.px - pointer.sx) * kp; pointer.sy += (pointer.py - pointer.sy) * kp;
      stage.ambient.use();
      gl.uniform1f(U.uT, 1);
      gl.uniform1f(U.uScale, half * dpr);
      gl.uniform1f(U.uSize, dpr);
      gl.uniform1f(U.uPR, 150 / half);
      gl.uniform1f(U.uMotion, 1);
      gl.uniform1f(U.uSpread, 0);
      gl.uniform1f(U.uAlpha, 0.5 * Math.min(1, view.alpha * 2));
      gl.uniform2f(U.uCenter, canvas.width / 2, canvas.height / 2);
      gl.uniform2f(U.uPointer, (pointer.sx - innerWidth / 2) / half, -(pointer.sy - innerHeight / 2) / half);
      gl.uniform2f(U.uTilt, pointer.nx * 0.05, -pointer.ny * 0.05);
      gl.uniform2f(U.uRotF, 0, 0);
      gl.uniform2f(U.uRotT, 0, 0);
      gl.drawArrays(gl.POINTS, 0, stage.ambient.count);
      stage.use();
    }
    gl.uniform1f(U.uT, stage.t);
    gl.uniform1f(U.uScale, view.r * dpr);
    gl.uniform1f(U.uSize, (view.r / 300) * 1.5 * dpr);
    gl.uniform1f(U.uPR, 0.17);
    gl.uniform1f(U.uMotion, reduce ? 0 : 1);
    gl.uniform1f(U.uSpread, view.spread);
    gl.uniform1f(U.uRoll, view.roll);
    gl.uniform1f(U.uBurst, view.burst);
    gl.uniform1f(U.uAlpha, view.alpha);
    gl.uniform2f(U.uCenter, view.cx * dpr, view.cy * dpr);
    gl.uniform2f(U.uPointer, pointer.x, pointer.y);
    gl.uniform2f(U.uTilt, reduce ? 0 : pointer.nx * 0.07, reduce ? 0 : -pointer.ny * 0.07);
    const f = stage.fig;
    if (f && f.z) {  // 3D figures turn slowly and with the scroll; the pointer turns them a little further
      const age = reduce ? 0 : (now - stage.start) / 1000, sy = reduce ? 0 : (y - stage.y0) / h;
      const yaw = f.turn === 'sway' ? 0.3 + 0.45 * Math.sin(age * 0.35 + sy * 1.6) : -0.5 + age * 0.12 + sy * 1.4;
      stage.rotT = reduce ? [yaw, f.pitch] : [yaw + pointer.nx * 0.6, f.pitch + pointer.ny * 0.25];
    } else stage.rotT = [0, 0];
    gl.uniform2f(U.uRotF, stage.rotF[0], stage.rotF[1]);
    gl.uniform2f(U.uRotT, stage.rotT[0], stage.rotT[1]);
    gl.drawArrays(gl.POINTS, 0, N);
  };

  resize();
  Object.assign(view, choreograph(scrollY, innerWidth, innerHeight).T, { alpha: 0 });
  if (stage) stage.show(scatter, 1);
  requestAnimationFrame(frame);

  await Promise.all([fonts, first.catch(() => null)]);
  measure();
  document.body.classList.add('ready');
  started = true;
  cycle();
  for (const pr of items) loadFigure(pr.figure.id).catch(() => {});
})();
