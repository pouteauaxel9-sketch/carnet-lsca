/**
 * schema-editor.js — Éditeur de schémas d'exercice (v8.72.0)
 *
 * Dessin vectoriel sur un terrain : joueurs (2 équipes + gardien), plots,
 * ballon, mini-buts, passes / courses / conduites (flèches), zones, textes.
 * Souris et tactile (Pointer Events).
 *
 * Résultat :
 *   - schema : { v:1, field:'libre'|'demi'|'entier', items:[…] } (re-modifiable)
 *   - photo  : 'data:image/svg+xml;charset=utf-8,…' — quelques Ko, net à toute
 *              taille, s'affiche partout où une photo d'exo s'affiche déjà.
 *
 * Expose : window.SchemaEditor.{ open, close, renderSvg, toPhoto, normalize, wavePath }
 */
(function () {
  'use strict';

  const W = 1000, H = 650, M = 25;             // viewBox + marge autour du terrain
  const FIELDS = [
    { key: 'libre',  label: 'Surface' },
    { key: 'demi',   label: 'Demi-terrain' },
    { key: 'entier', label: 'Terrain' },
  ];
  const TOOLS = [
    { key: 'move',    icon: '✋', label: 'Déplacer' },
    { key: 'pA',      icon: '🔵', label: 'Joueur A' },
    { key: 'pB',      icon: '🟠', label: 'Joueur B' },
    { key: 'gk',      icon: '🟡', label: 'Gardien' },
    { key: 'pN',      icon: '🟢', label: 'Joker' },
    { key: 'cone',    icon: '🔺', label: 'Plot' },
    { key: 'ball',    icon: '⚽', label: 'Ballon' },
    { key: 'goal',    icon: '🥅', label: 'Mini-but' },
    { key: 'pass',    icon: '➡', label: 'Passe' },
    { key: 'run',     icon: '⇢', label: 'Course' },
    { key: 'dribble', icon: '〰', label: 'Conduite' },
    { key: 'zone',    icon: '▭', label: 'Zone' },
    { key: 'text',    icon: '🔤', label: 'Texte' },
    { key: 'erase',   icon: '🧽', label: 'Gommer' },
  ];
  const POINT_TYPES = ['pA', 'pB', 'gk', 'pN', 'cone', 'ball', 'goal', 'text'];
  const LINE_TYPES = ['pass', 'run', 'dribble', 'zone'];

  /* ── v8.76.0 : modèles de départ (dispositifs génériques, dessins originaux) ── */
  const P = (t, x, y, n) => (n ? { t, x, y, n } : { t, x, y });
  const L = (t, x1, y1, x2, y2) => ({ t, x1, y1, x2, y2 });
  const corners = (x1, y1, x2, y2) => [P('cone', x1, y1), P('cone', x2, y1), P('cone', x1, y2), P('cone', x2, y2)];
  const BUILTIN_TEMPLATES = [
    { id: 'rondo-4c1', name: 'Rondo 4c1', schema: { field: 'libre', items: [
      L('zone', 330, 155, 670, 495), ...corners(330, 155, 670, 495),
      P('pA', 330, 325, 1), P('pA', 500, 155, 2), P('pA', 670, 325, 3), P('pA', 500, 495, 4),
      P('pB', 500, 325, 1), P('ball', 356, 342), L('pass', 345, 310, 480, 172) ] } },
    { id: 'rondo-5c2', name: 'Rondo 5c2', schema: { field: 'libre', items: [
      L('zone', 290, 120, 710, 530), ...corners(290, 120, 710, 530),
      P('pA', 290, 260, 1), P('pA', 500, 120, 2), P('pA', 710, 260, 3), P('pA', 620, 530, 4), P('pA', 380, 530, 5),
      P('pB', 460, 300, 1), P('pB', 545, 390, 2), P('ball', 312, 278), L('pass', 305, 245, 482, 134) ] } },
    { id: 'conservation-4c4-jokers', name: 'Conservation 4c4 + 2 jokers', schema: { field: 'libre', items: [
      L('zone', 150, 100, 850, 550), ...corners(150, 100, 850, 550),
      P('pA', 300, 220, 1), P('pA', 450, 410, 2), P('pA', 610, 180, 3), P('pA', 700, 430, 4),
      P('pB', 380, 300, 1), P('pB', 530, 255, 2), P('pB', 570, 470, 3), P('pB', 260, 430, 4),
      P('pN', 150, 325), P('pN', 850, 325), P('ball', 322, 236), L('pass', 318, 220, 592, 186) ] } },
    { id: '1c1-mini-buts', name: '1c1 vers mini-buts', schema: { field: 'libre', items: [
      L('zone', 220, 150, 800, 500), P('goal', 800, 240), P('goal', 800, 410), P('goal', 220, 325),
      P('pA', 320, 325, 1), P('ball', 344, 340), P('pB', 560, 325, 1),
      P('pA', 110, 290, 2), P('pA', 110, 360, 3), L('dribble', 345, 330, 520, 290), L('run', 520, 280, 760, 240) ] } },
    { id: '2c1-finition', name: '2c1 + gardien (finition)', schema: { field: 'demi', items: [
      P('pA', 480, 220, 1), P('ball', 503, 236), P('pA', 480, 450, 2), P('pB', 690, 330, 1), P('gk', 945, 325),
      L('dribble', 500, 225, 640, 230), L('pass', 650, 245, 790, 410), L('run', 495, 445, 780, 425),
      P('cone', 380, 160), P('cone', 380, 490) ] } },
    { id: 'jeu-4c4-gardiens', name: 'Jeu réduit 4c4 + gardiens', schema: { field: 'entier', items: [
      P('gk', 60, 325), P('gk', 940, 325),
      P('pA', 230, 190, 1), P('pA', 230, 460, 2), P('pA', 390, 325, 3), P('pA', 540, 200, 4),
      P('pB', 770, 190, 1), P('pB', 770, 460, 2), P('pB', 610, 325, 3), P('pB', 460, 455, 4),
      P('ball', 412, 342) ] } },
    { id: 'passes-triangle', name: 'Passes en triangle', schema: { field: 'libre', items: [
      P('cone', 300, 470), P('cone', 700, 470), P('cone', 500, 160),
      P('pA', 300, 470, 1), P('pA', 500, 160, 2), P('pA', 700, 470, 3), P('pA', 250, 520, 4), P('ball', 322, 486),
      L('pass', 318, 452, 488, 182), L('pass', 515, 182, 688, 450), L('run', 290, 440, 470, 175) ] } },
    { id: 'circuit-conduite-frappe', name: 'Conduite + frappe', schema: { field: 'demi', items: [
      P('pA', 170, 325, 1), P('ball', 194, 340), P('pA', 110, 325, 2),
      P('cone', 300, 325), P('cone', 390, 325), P('cone', 480, 325), P('cone', 570, 325), P('cone', 660, 325),
      L('dribble', 200, 330, 690, 330), L('pass', 720, 325, 935, 300), P('gk', 945, 325), { t: 'text', x: 780, y: 255, s: 'Frappe' } ] } },
  ];

  // Modèles personnels : rangés dans les données de l'app (state.data._schemaTemplates),
  // comme la bibliothèque d'exos → inclus dans les sauvegardes et la synchro (élément par id).
  function loadUserTemplates() {
    const a = window.appState && window.appState.data && window.appState.data._schemaTemplates;
    return Array.isArray(a) ? a.filter(x => x && x.id && x.schema) : [];
  }
  function saveUserTemplates(list) {
    const st = window.appState;
    if (!st || !st.data) return false;
    st.data._schemaTemplates = list;
    try { window.appUtils?.flushPersist?.(); return true; } catch { return false; }
  }
  function allTemplates() {
    return BUILTIN_TEMPLATES.map(x => ({ ...x, builtin: true })).concat(loadUserTemplates());
  }

  /* ── Pur (testé) ─────────────────────────────────────── */

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(v) || 0)));

  // Nettoie un schéma (données venant du stockage ou d'une autre version).
  function normalize(s) {
    const field = FIELDS.some(f => f.key === s?.field) ? s.field : 'libre';
    const items = (Array.isArray(s?.items) ? s.items : []).map(it => {
      if (!it || typeof it !== 'object') return null;
      if (POINT_TYPES.includes(it.t)) {
        const o = { t: it.t, x: clampN(it.x, 0, W), y: clampN(it.y, 0, H) };
        if (it.t === 'pA' || it.t === 'pB') o.n = clampN(it.n, 0, 99);
        if (it.t === 'text') o.s = String(it.s || '').slice(0, 40);
        return o;
      }
      if (LINE_TYPES.includes(it.t)) {
        return { t: it.t, x1: clampN(it.x1, 0, W), y1: clampN(it.y1, 0, H), x2: clampN(it.x2, 0, W), y2: clampN(it.y2, 0, H) };
      }
      return null;
    }).filter(Boolean).filter(it => it.t !== 'text' || it.s);
    return { v: 1, field, items };
  }

  // Chemin ondulé (conduite de balle) de (x1,y1) à (x2,y2), dernier tronçon droit pour la pointe.
  function wavePath(x1, y1, x2, y2) {
    const dx = x2 - x1, dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 1) return `M${x1} ${y1}`;
    const ux = dx / len, uy = dy / len, nx = -uy, ny = ux;
    const tail = Math.min(30, len * 0.25);
    const waveLen = len - tail;
    const steps = Math.max(2, Math.round(waveLen / 22));
    const amp = 8;
    let d = `M${x1.toFixed(1)} ${y1.toFixed(1)}`;
    for (let i = 1; i <= steps; i++) {
      const t0 = (i - 0.5) / steps * waveLen, t1 = i / steps * waveLen;
      const side = i % 2 ? 1 : -1;
      const cx = x1 + ux * t0 + nx * amp * side, cy = y1 + uy * t0 + ny * amp * side;
      const ex = x1 + ux * t1, ey = y1 + uy * t1;
      d += ` Q${cx.toFixed(1)} ${cy.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`;
    }
    return d + ` L${x2.toFixed(1)} ${y2.toFixed(1)}`;
  }

  function fieldSvg(field) {
    const x0 = M, y0 = M, w = W - 2 * M, h = H - 2 * M;
    const bands = 10;
    let g = `<rect x="0" y="0" width="${W}" height="${H}" fill="#2f8f3f"/>`;
    for (let i = 0; i < bands; i++) {
      g += `<rect x="${x0 + i * w / bands}" y="${y0}" width="${w / bands}" height="${h}" fill="${i % 2 ? '#3d9e4c' : '#45a854'}"/>`;
    }
    const L = 'fill="none" stroke="#fff" stroke-width="4" stroke-opacity=".9"';
    g += `<rect x="${x0}" y="${y0}" width="${w}" height="${h}" ${L}/>`;
    const cy = y0 + h / 2;
    const box = (side) => { // surface + but, side = 1 (droite) / -1 (gauche)
      const gx = side > 0 ? x0 + w : x0;
      const bw = 150, bh = 330, sw = 55, sh = 150;
      const bx = side > 0 ? gx - bw : gx, sx = side > 0 ? gx - sw : gx;
      const goalX = side > 0 ? gx : gx - 14;
      return `<rect x="${bx}" y="${cy - bh / 2}" width="${bw}" height="${bh}" ${L}/>`
        + `<rect x="${sx}" y="${cy - sh / 2}" width="${sw}" height="${sh}" ${L}/>`
        + `<circle cx="${gx - side * 105}" cy="${cy}" r="4" fill="#fff"/>`
        + `<rect x="${goalX}" y="${cy - 45}" width="14" height="90" fill="#fff" fill-opacity=".85"/>`;
    };
    if (field === 'demi') {
      g += `<path d="M${x0} ${cy - 85} A85 85 0 0 1 ${x0} ${cy + 85}" ${L}/>` + box(1);
    } else if (field === 'entier') {
      const mx = x0 + w / 2;
      g += `<line x1="${mx}" y1="${y0}" x2="${mx}" y2="${y0 + h}" ${L}/>`
        + `<circle cx="${mx}" cy="${cy}" r="70" ${L}/><circle cx="${mx}" cy="${cy}" r="4" fill="#fff"/>`
        + box(1) + box(-1);
    }
    return g;
  }

  function itemSvg(it, i, editing) {
    const tag = editing ? ` data-idx="${i}"` : '';
    const hit = (d) => editing ? `<path d="${d}" stroke="transparent" stroke-width="28" fill="none"/>` : '';
    switch (it.t) {
      case 'pA': case 'pB': case 'gk': case 'pN': {
        const fill = it.t === 'pA' ? '#2563eb' : it.t === 'pB' ? '#f97316' : it.t === 'pN' ? '#a3e635' : '#facc15';
        const txt = it.t === 'gk' ? 'G' : it.t === 'pN' ? 'J' : (it.n || '');
        const tc = it.t === 'gk' ? '#422006' : it.t === 'pN' ? '#1a2e05' : '#fff';
        return `<g${tag}><circle cx="${it.x}" cy="${it.y}" r="21" fill="${fill}" stroke="#fff" stroke-width="3"/>`
          + `<text x="${it.x}" y="${it.y + 7}" text-anchor="middle" font-family="Arial,sans-serif" font-size="20" font-weight="700" fill="${tc}">${esc(txt)}</text></g>`;
      }
      case 'cone':
        return `<g${tag}><path d="M${it.x} ${it.y - 15} L${it.x + 13} ${it.y + 10} L${it.x - 13} ${it.y + 10} Z" fill="#fb923c" stroke="#7c2d12" stroke-width="2"/></g>`;
      case 'ball':
        return `<g${tag}><circle cx="${it.x}" cy="${it.y}" r="11" fill="#fff" stroke="#111827" stroke-width="2.5"/>`
          + `<circle cx="${it.x}" cy="${it.y}" r="4" fill="#111827"/></g>`;
      case 'goal':
        return `<g${tag}><rect x="${it.x - 32}" y="${it.y - 14}" width="64" height="28" fill="#ffffff" fill-opacity=".25" stroke="#fff" stroke-width="4"/>`
          + `<path d="M${it.x - 16} ${it.y - 14} V${it.y + 14} M${it.x} ${it.y - 14} V${it.y + 14} M${it.x + 16} ${it.y - 14} V${it.y + 14}" stroke="#fff" stroke-width="1.5"/></g>`;
      case 'text':
        return `<g${tag}><text x="${it.x}" y="${it.y}" text-anchor="middle" font-family="Arial,sans-serif" font-size="24" font-weight="700" fill="#fff" stroke="#14532d" stroke-width="5" paint-order="stroke">${esc(it.s)}</text></g>`;
      case 'zone': {
        const x = Math.min(it.x1, it.x2), y = Math.min(it.y1, it.y2);
        const w = Math.abs(it.x2 - it.x1), h = Math.abs(it.y2 - it.y1);
        return `<g${tag}><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#fff" fill-opacity=".14" stroke="#fff" stroke-width="3" stroke-dasharray="12 8"/></g>`;
      }
      case 'pass': case 'run': case 'dribble': {
        const d = it.t === 'dribble' ? wavePath(it.x1, it.y1, it.x2, it.y2) : `M${it.x1} ${it.y1} L${it.x2} ${it.y2}`;
        const dash = it.t === 'run' ? ' stroke-dasharray="14 10"' : '';
        const col = it.t === 'pass' ? '#ffffff' : it.t === 'run' ? '#fde047' : '#e0f2fe';
        const mk = it.t === 'pass' ? 'sa-w' : it.t === 'run' ? 'sa-y' : 'sa-b';
        return `<g${tag}>${hit(`M${it.x1} ${it.y1} L${it.x2} ${it.y2}`)}<path d="${d}" fill="none" stroke="${col}" stroke-width="4" stroke-linecap="round"${dash} marker-end="url(#${mk})"/></g>`;
      }
      default: return '';
    }
  }

  // v8.75.0 : cadre serré autour des éléments (pour l'impression : éléments plus grands).
  // → { x, y, w, h } dans le repère 1000×650 ; terrain entier si aucun élément.
  function cropBox(schema, margin) {
    const s = normalize(schema);
    const m = margin == null ? 50 : margin;
    if (!s.items.length) return { x: 0, y: 0, w: W, h: H };
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const add = (x, y, r) => { x0 = Math.min(x0, x - r); y0 = Math.min(y0, y - r); x1 = Math.max(x1, x + r); y1 = Math.max(y1, y + r); };
    s.items.forEach(it => {
      if ('x' in it) add(it.x, it.y, it.t === 'goal' ? 34 : it.t === 'text' ? 60 : 24);
      else { add(it.x1, it.y1, 12); add(it.x2, it.y2, 12); }
    });
    x0 -= m; y0 -= m; x1 += m; y1 += m;
    // Taille minimale (un schéma minuscule ne doit pas devenir énorme)
    const minW = 360, minH = 240;
    if (x1 - x0 < minW) { const c = (x0 + x1) / 2; x0 = c - minW / 2; x1 = c + minW / 2; }
    if (y1 - y0 < minH) { const c = (y0 + y1) / 2; y0 = c - minH / 2; y1 = c + minH / 2; }
    // Rester dans le terrain
    const shift = (a, b, lo, hi) => { if (a < lo) { b += lo - a; a = lo; } if (b > hi) { a -= b - hi; b = hi; } return [Math.max(lo, a), Math.min(hi, b)]; };
    [x0, x1] = shift(x0, x1, 0, W);
    [y0, y1] = shift(y0, y1, 0, H);
    return { x: Math.round(x0), y: Math.round(y0), w: Math.round(x1 - x0), h: Math.round(y1 - y0) };
  }

  // SVG complet (autonome : utilisable en <img src="data:image/svg+xml,…">).
  // opts.crop : cadre serré autour des éléments (cropBox).
  function renderSvg(schema, opts) {
    const b = opts && opts.crop ? cropBox(schema) : { x: 0, y: 0, w: W, h: H };
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${b.x} ${b.y} ${b.w} ${b.h}" width="${b.w}" height="${b.h}">`
      + svgInner(schema, opts) + `</svg>`;
  }
  function svgInner(schema, opts) {
    const s = normalize(schema);
    const editing = !!(opts && opts.editing);
    const marker = (id, col) => `<marker id="${id}" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="${col}"/></marker>`;
    return `<defs>${marker('sa-w', '#ffffff')}${marker('sa-y', '#fde047')}${marker('sa-b', '#e0f2fe')}</defs>`
      + fieldSvg(s.field)
      + s.items.map((it, i) => itemSvg(it, i, editing)).join('')
      + (opts && opts.preview ? opts.preview : '');
  }

  function toPhoto(schema, opts) {
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(renderSvg(schema, opts));
  }

  // Élément le plus proche d'un point (tolérance pour le doigt) : -1 si aucun.
  function distToSeg(p, x1, y1, x2, y2) {
    const dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy;
    const k = l2 ? Math.max(0, Math.min(1, ((p.x - x1) * dx + (p.y - y1) * dy) / l2)) : 0;
    return Math.hypot(p.x - (x1 + k * dx), p.y - (y1 + k * dy));
  }
  function nearestItem(items, p, tol) {
    let best = -1, bestD = tol;
    items.forEach((it, i) => {
      let d;
      if ('x' in it) d = Math.hypot(it.x - p.x, it.y - p.y);
      else if (it.t === 'zone') {
        const xa = Math.min(it.x1, it.x2), xb = Math.max(it.x1, it.x2), ya = Math.min(it.y1, it.y2), yb = Math.max(it.y1, it.y2);
        d = Math.min(distToSeg(p, xa, ya, xb, ya), distToSeg(p, xb, ya, xb, yb), distToSeg(p, xa, yb, xb, yb), distToSeg(p, xa, ya, xa, yb));
      } else d = distToSeg(p, it.x1, it.y1, it.x2, it.y2);
      if (d <= bestD) { bestD = d; best = i; }
    });
    return best;
  }

  function nextNumber(items, t) {
    const used = new Set(items.filter(it => it.t === t).map(it => it.n));
    let n = 1;
    while (used.has(n)) n++;
    return n;
  }

  /* ── Éditeur (modal) ─────────────────────────────────── */

  let ed = null; // { schema, tool, undo:[], onSave, drag }

  function root() {
    let r = document.getElementById('schema-editor-root');
    if (!r) { r = document.createElement('div'); r.id = 'schema-editor-root'; document.body.appendChild(r); }
    return r;
  }

  function open(schema, onSave) {
    ed = { schema: normalize(schema || {}), tool: 'pA', undo: [], onSave, drag: null };
    render();
  }
  function close() {
    ed = null;
    root().innerHTML = '';
  }

  // Construit la fenêtre une seule fois ; ensuite on ne met à jour que ce qui change
  // (sinon chaque clic reconstruit tout et rejoue l'animation d'ouverture).
  function render() {
    if (!ed) return;
    if (!root().querySelector('.sch-box')) { build(); return; }
    const s = ed.schema;
    const r = root();
    const svg = r.querySelector('.sch-stage svg');
    if (svg) svg.innerHTML = svgInner(s, { editing: true });
    r.querySelectorAll('[data-sch-action="tool"]').forEach(b => b.classList.toggle('on', b.dataset.val === ed.tool));
    r.querySelectorAll('[data-sch-action="field"]').forEach(b => b.classList.toggle('on', b.dataset.val === s.field));
    const hint = r.querySelector('.sch-hint'); if (hint) hint.textContent = hintFor(ed.tool);
    const undo = r.querySelector('[data-sch-action="undo"]'); if (undo) undo.disabled = !ed.undo.length;
    const clear = r.querySelector('[data-sch-action="clear"]'); if (clear) clear.disabled = !s.items.length;
    // v8.76.0 : panneau des modèles (remplace le terrain tant qu'il est ouvert)
    const panel = r.querySelector('.sch-templates');
    const stage = r.querySelector('.sch-stage');
    const tplBtn = r.querySelector('[data-sch-action="templates"]');
    if (panel && stage) {
      const show = !!ed.showTpl;
      if (show && (panel.hidden || ed.tplDirty)) { panel.innerHTML = templatesPanelHtml(); ed.tplDirty = false; }
      panel.hidden = !show;
      stage.hidden = show;
      r.querySelector('.sch-tools').hidden = show;
      if (tplBtn) tplBtn.classList.toggle('on', show);
      if (hint && show) hint.textContent = 'Touche un modèle : il remplace le schéma (↶ Annuler pour revenir).';
    }
  }

  function templatesPanelHtml() {
    const mine = loadUserTemplates();
    const card = (tp, own) => `
      <div class="sch-tpl">
        <button type="button" class="sch-tpl-pick" data-sch-action="apply-tpl" data-id="${esc(tp.id)}" title="${esc(tp.name)}">
          <img src="${toPhoto(tp.schema)}" alt=""><span>${esc(tp.name)}</span>
        </button>
        ${own ? `<button type="button" class="sch-tpl-del" data-sch-action="del-tpl" data-id="${esc(tp.id)}" title="Supprimer ce modèle">×</button>` : ''}
      </div>`;
    return `
      <div class="sch-tpl-grid">${BUILTIN_TEMPLATES.map(tp => card(tp, false)).join('')}</div>
      <div class="sch-tpl-mine-head">
        <strong>⭐ Mes modèles</strong>
        <button type="button" class="sch-chip" data-sch-action="save-tpl" ${ed.schema.items.length ? '' : 'disabled'}>＋ Enregistrer le schéma actuel</button>
      </div>
      ${mine.length ? `<div class="sch-tpl-grid">${mine.map(tp => card(tp, true)).join('')}</div>`
        : '<p class="sch-tpl-empty">Dessine un dispositif que tu utilises souvent, puis enregistre-le ici pour repartir de lui la prochaine fois.</p>'}`;
  }

  function build() {
    const s = ed.schema;
    root().innerHTML = `
      <div class="modal-overlay sch-overlay">
        <div class="modal-box sch-box">
          <div class="modal-head">
            <div><div class="card-kicker">Exercice</div><h3>✏️ Schéma</h3></div>
            <button class="modal-close" type="button" data-sch-action="cancel">×</button>
          </div>
          <div class="sch-bar">
            ${FIELDS.map(f => `<button type="button" class="sch-chip ${s.field === f.key ? 'on' : ''}" data-sch-action="field" data-val="${f.key}">${f.label}</button>`).join('')}
            <button type="button" class="sch-chip sch-chip-tpl" data-sch-action="templates">📋 Modèles</button>
          </div>
          <div class="sch-templates" hidden></div>
          <div class="sch-tools" role="toolbar" aria-label="Outils">
            ${TOOLS.map(t => `<button type="button" class="sch-tool ${ed.tool === t.key ? 'on' : ''}" data-sch-action="tool" data-val="${t.key}" title="${esc(t.label)}">
              <span class="sch-tool-ic">${t.icon}</span><span class="sch-tool-lbl">${esc(t.label)}</span></button>`).join('')}
          </div>
          <div class="sch-stage">${renderSvg(s, { editing: true })}</div>
          <p class="sch-hint">${hintFor(ed.tool)}</p>
          <div class="modal-footer sch-footer">
            <button class="btn btn-ghost" type="button" data-sch-action="undo" ${ed.undo.length ? '' : 'disabled'}>↶ Annuler</button>
            <button class="btn btn-ghost" type="button" data-sch-action="clear" ${s.items.length ? '' : 'disabled'}>🗑 Tout effacer</button>
            <span class="sch-spacer"></span>
            <button class="btn btn-ghost" type="button" data-sch-action="cancel">Fermer</button>
            <button class="btn btn-primary" type="button" data-sch-action="save">✅ Utiliser ce schéma</button>
          </div>
        </div>
      </div>`;
    bindStage();
  }

  function hintFor(tool) {
    if (tool === 'move') return 'Fais glisser un élément pour le déplacer.';
    if (tool === 'erase') return 'Touche un élément pour l\'effacer.';
    if (LINE_TYPES.includes(tool)) return tool === 'zone' ? 'Fais glisser pour tracer la zone.' : 'Fais glisser du départ vers l\'arrivée.';
    if (tool === 'text') return 'Touche le terrain puis écris le texte (ex. « Zone 1 », « 10 m »).';
    return 'Touche le terrain pour placer. Outil ✋ pour déplacer, 🧽 pour effacer.';
  }

  function pushUndo() {
    ed.undo.push(JSON.stringify(ed.schema));
    if (ed.undo.length > 50) ed.undo.shift();
  }

  function svgPoint(svg, ev) {
    const pt = svg.createSVGPoint();
    pt.x = ev.clientX; pt.y = ev.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM().inverse());
    return { x: Math.round(Math.max(0, Math.min(W, p.x))), y: Math.round(Math.max(0, Math.min(H, p.y))) };
  }

  function bindStage() {
    const svg = root().querySelector('.sch-stage svg');
    if (!svg) return;
    svg.addEventListener('pointerdown', onDown);
  }

  function onDown(ev) {
    if (!ed) return;
    const svg = ev.currentTarget;
    ev.preventDefault();
    const p = svgPoint(svg, ev);
    const hitEl = ev.target.closest && ev.target.closest('[data-idx]');
    // Tolérance ≈ 22 px à l'écran (le terrain est petit sur téléphone)
    const tol = Math.max(30, 22 * W / (svg.getBoundingClientRect().width || W));
    const idx = hitEl ? Number(hitEl.dataset.idx) : nearestItem(ed.schema.items, p, tol);
    const tool = ed.tool;
    const items = ed.schema.items;

    if (tool === 'erase') {
      if (idx >= 0) { pushUndo(); items.splice(idx, 1); render(); }
      return;
    }
    if (tool === 'move') {
      if (idx < 0) return;
      pushUndo();
      ed.drag = { kind: 'move', idx, last: p };
    } else if (LINE_TYPES.includes(tool)) {
      ed.drag = { kind: 'line', t: tool, x1: p.x, y1: p.y, x2: p.x, y2: p.y };
    } else if (tool === 'text') {
      const s = (window.prompt('Texte à afficher sur le schéma :', '') || '').trim().slice(0, 40);
      if (!s) return;
      pushUndo(); items.push({ t: 'text', x: p.x, y: p.y, s }); render();
      return;
    } else {
      pushUndo();
      const it = { t: tool, x: p.x, y: p.y };
      if (tool === 'pA' || tool === 'pB') it.n = nextNumber(items, tool);
      items.push(it);
      render();
      return;
    }
    // Pendant le geste, on ne remplace PAS le <svg> (sinon le geste est perdu) :
    // seul l'élément déplacé ou l'aperçu de la flèche est mis à jour.
    const NS = 'http://www.w3.org/2000/svg';
    const toNode = markup => { const tmp = document.createElementNS(NS, 'svg'); tmp.innerHTML = markup; return tmp.firstElementChild; };
    let preview = null;
    const move = e => {
      if (!ed || !ed.drag) return;
      e.preventDefault();
      const q = svgPoint(svg, e);
      const d = ed.drag;
      if (d.kind === 'move') {
        const it = items[d.idx];
        const dx = q.x - d.last.x, dy = q.y - d.last.y;
        if ('x' in it) { it.x = clampN(it.x + dx, 0, W); it.y = clampN(it.y + dy, 0, H); }
        else { it.x1 += dx; it.x2 += dx; it.y1 += dy; it.y2 += dy; }
        d.last = q;
        const old = svg.querySelector(`[data-idx="${d.idx}"]`);
        const fresh = toNode(itemSvg(it, d.idx, true));
        if (old && fresh) old.replaceWith(fresh);
      } else {
        d.x2 = q.x; d.y2 = q.y;
        const fresh = toNode(itemSvg({ t: d.t, x1: d.x1, y1: d.y1, x2: d.x2, y2: d.y2 }, -1, false));
        if (preview) preview.remove();
        if (fresh) { svg.appendChild(fresh); preview = fresh; }
      }
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      const d = ed && ed.drag;
      if (!d) return;
      ed.drag = null;
      if (d.kind === 'line') {
        if (Math.hypot(d.x2 - d.x1, d.y2 - d.y1) >= 18) {
          pushUndo();
          items.push({ t: d.t, x1: d.x1, y1: d.y1, x2: d.x2, y2: d.y2 });
        }
        render();
      } else {
        ed.schema = normalize(ed.schema);
        render();
      }
    };
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }

  function handleAction(el) {
    const a = el.dataset.schAction;
    if (!ed || !a) return;
    if (a === 'tool') { ed.tool = el.dataset.val; render(); return; }
    if (a === 'templates') { ed.showTpl = !ed.showTpl; render(); return; }
    if (a === 'apply-tpl') {
      const tp = allTemplates().find(x => x.id === el.dataset.id);
      if (!tp) return;
      if (ed.schema.items.length && !confirm(`Remplacer le schéma actuel par « ${tp.name} » ?\n(↶ Annuler permet de revenir en arrière)`)) return;
      pushUndo();
      ed.schema = normalize(JSON.parse(JSON.stringify(tp.schema)));
      ed.showTpl = false; ed.tool = 'move';
      render(); return;
    }
    if (a === 'save-tpl') {
      if (!ed.schema.items.length) return;
      const name = (window.prompt('Nom du modèle (ex. « Rondo 6c3 en losange ») :', '') || '').trim().slice(0, 40);
      if (!name) return;
      const list = loadUserTemplates();
      list.push({ id: 'u_' + Date.now().toString(36), name, schema: normalize(ed.schema) });
      if (!saveUserTemplates(list)) { alert('Impossible d\'enregistrer le modèle (stockage plein ?)'); return; }
      ed.tplDirty = true; render(); return;
    }
    if (a === 'del-tpl') {
      const list = loadUserTemplates();
      const tp = list.find(x => x.id === el.dataset.id);
      if (!tp || !confirm(`Supprimer le modèle « ${tp.name} » ?`)) return;
      saveUserTemplates(list.filter(x => x.id !== tp.id));
      ed.tplDirty = true; render(); return;
    }
    if (a === 'field') { pushUndo(); ed.schema.field = el.dataset.val; render(); return; }
    if (a === 'undo') { const prev = ed.undo.pop(); if (prev) ed.schema = JSON.parse(prev); render(); return; }
    if (a === 'clear') {
      if (!confirm('Effacer tout le schéma ?')) return;
      pushUndo(); ed.schema.items = []; render(); return;
    }
    if (a === 'cancel') {
      if (ed.undo.length && !confirm('Fermer sans utiliser ce schéma ?')) return;
      close(); return;
    }
    if (a === 'save') {
      const s = normalize(ed.schema);
      const cb = ed.onSave;
      close();
      if (typeof cb === 'function') cb({ schema: s, photo: toPhoto(s) });
    }
  }

  document.addEventListener('click', ev => {
    const t = ev.target.closest && ev.target.closest('[data-sch-action]');
    if (!t || !ed) return;
    ev.preventDefault();
    ev.stopPropagation();
    handleAction(t);
  }, true);

  window.SchemaEditor = { open, close, renderSvg, toPhoto, normalize, wavePath, nextNumber, nearestItem, cropBox, BUILTIN_TEMPLATES, loadUserTemplates, TOOLS, FIELDS };
})();
