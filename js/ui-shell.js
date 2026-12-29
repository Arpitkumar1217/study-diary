/* Hairline-style isometric study-sheets figure for Sign-In screen.
   Built to Hairline's rules: single isometric projection, uniform 0.9px
   stroke weight, rounded plates with single dim crease, spring damping,
   zero text in SVG, zero glow/gradients, prefers-reduced-motion safe. */
(function(){
  const stage = document.getElementById('auth-hairline-stage');
  const read = document.getElementById('auth-hl-read');
  if (!stage) return;

  const NS = 'http://www.w3.org/2000/svg';
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '-160 -130 320 260');
  svg.setAttribute('aria-hidden', 'true');
  stage.appendChild(svg);

  // Isometric projection (30° dimetric)
  const COS = Math.cos(Math.PI / 6), SIN = Math.sin(Math.PI / 6);
  const iso = (x, y, z) => [(x - y) * COS, (x + y) * SIN - z];

  function roundRectPts(w, h, r, n = 5) {
    const pts = [], hx = w / 2, hy = h / 2;
    const corners = [
      [hx - r, -hy + r, -Math.PI / 2, 0],
      [hx - r,  hy - r,  0, Math.PI / 2],
      [-hx + r, hy - r,  Math.PI / 2, Math.PI],
      [-hx + r,-hy + r,  Math.PI, Math.PI * 1.5]
    ];
    for (const [cx, cy, a0, a1] of corners) {
      for (let i = 0; i <= n; i++) {
        const a = a0 + (a1 - a0) * (i / n);
        pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
      }
    }
    return pts;
  }

  function polyPath(pts) {
    return 'M' + pts.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join('L') + 'Z';
  }

  function makeEl(tag, attrs) {
    const el = document.createElementNS(NS, tag);
    for (const k in attrs) el.setAttribute(k, attrs[k]);
    return el;
  }

  const basePts = roundRectPts(136, 98, 12, 4);
  const LAYERS = [
    { name: 'archive',  baseZ: -28, thickness: 9,  accent: false, lines: 0 },
    { name: 'records',  baseZ: -6,  thickness: 8,  accent: false, lines: 2 },
    { name: 'sessions', baseZ: 16,  thickness: 8,  accent: false, lines: 3 },
    { name: 'today',    baseZ: 38,  thickness: 9,  accent: true,  lines: 4 }
  ];

  const nodes = LAYERS.map(layer => {
    const g = makeEl('g', {});
    const body = makeEl('path', { fill: 'var(--hl-plate)', stroke: 'var(--hl-edge)', 'stroke-width': '0.9', 'vector-effect': 'non-scaling-stroke', 'stroke-linejoin': 'round' });
    const top = makeEl('path', { fill: 'var(--hl-plate)', stroke: 'var(--hl-edge)', 'stroke-width': '0.9', 'vector-effect': 'non-scaling-stroke', 'stroke-linejoin': 'round' });
    const crease = makeEl('path', { fill: 'none', stroke: 'var(--hl-lo)', 'stroke-width': '0.9', 'vector-effect': 'non-scaling-stroke' });
    const marks = [];
    for (let i = 0; i < layer.lines; i++) {
      marks.push(makeEl('path', { fill: 'none', stroke: i === 0 && layer.accent ? 'var(--hl-accent)' : 'var(--hl-mid)', 'stroke-width': '0.9', 'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke' }));
    }
    const tab = layer.accent ? makeEl('path', { fill: 'var(--hl-accent)', stroke: 'var(--hl-accent)', 'stroke-width': '0.9', 'vector-effect': 'non-scaling-stroke', 'stroke-linejoin': 'round' }) : null;
    g.appendChild(body); g.appendChild(top); g.appendChild(crease);
    marks.forEach(m => g.appendChild(m));
    if (tab) g.appendChild(tab);
    svg.appendChild(g);
    return { layer, g, body, top, crease, marks, tab, z: layer.baseZ, vz: 0 };
  });

  let gapTarget = 0, pick = -1, hovering = false, raf = null;

  function drawLayer(n) {
    const { z, layer } = n;
    const t = layer.thickness;
    const topP = basePts.map(([x, y]) => iso(x, y, z + t));
    const botP = basePts.map(([x, y]) => iso(x, y, z));
    // Build closed silhouette: lower half of bottom + top perimeter
    const all = botP.concat(topP);
    n.body.setAttribute('d', polyPath(botP) + ' ' + polyPath(topP));
    n.top.setAttribute('d', polyPath(topP));
    // Single dim crease along front-facing lip
    const c0 = iso(-58, 49, z + t - 0.5);
    const c1 = iso(58, 49, z + t - 0.5);
    const c2 = iso(68, 39, z + t - 0.5);
    n.crease.setAttribute('d', `M${c0[0].toFixed(1)},${c0[1].toFixed(1)}L${c1[0].toFixed(1)},${c1[1].toFixed(1)}L${c2[0].toFixed(1)},${c2[1].toFixed(1)}`);

    // Highlight active picked layer cleanly (move stroke from edge -> hi)
    const isLit = (pick === -1 && layer.accent) || (layersMatch(n));
    n.top.setAttribute('stroke', isLit ? 'var(--hl-hi)' : 'var(--hl-edge)');
    n.body.setAttribute('stroke', isLit ? 'var(--hl-edge)' : 'var(--hl-mid)');

    // Ruled geometry marks (no text!)
    n.marks.forEach((m, i) => {
      const y = -28 + i * 18;
      const len = i === 0 ? 52 : (i % 2 === 0 ? 78 : 64);
      const a = iso(-48, y, z + t);
      const b = iso(-48 + len, y, z + t);
      m.setAttribute('d', `M${a[0].toFixed(1)},${a[1].toFixed(1)}L${b[0].toFixed(1)},${b[1].toFixed(1)}`);
    });

    if (n.tab) {
      const tp = [
        iso(38, -49, z + t),
        iso(54, -49, z + t),
        iso(54, -22, z + t),
        iso(38, -22, z + t)
      ];
      n.tab.setAttribute('d', polyPath(tp));
    }
  }

  function layersMatch(n) {
    return pick >= 0 && nodes[pick] === n;
  }

  function step() {
    let moving = false;
    nodes.forEach((n, i) => {
      const spread = gapTarget * (i - 1.5) * 14;
      const lift = (pick === i) ? 10 : 0;
      const targetZ = n.layer.baseZ + spread + lift;
      if (reduce) {
        n.z = targetZ; n.vz = 0;
      } else {
        const dz = targetZ - n.z;
        n.vz = n.vz * 0.72 + dz * 0.16;
        n.z += n.vz;
        if (Math.abs(dz) > 0.1 || Math.abs(n.vz) > 0.1) moving = true;
      }
      drawLayer(n);
    });
    if (moving) raf = requestAnimationFrame(step);
    else raf = null;
  }

  function kick() { if (!raf) raf = requestAnimationFrame(step); }

  stage.addEventListener('pointermove', e => {
    const r = stage.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
    hovering = true;
    gapTarget = 0.25 + nx * 1.15;
    pick = Math.min(nodes.length - 1, Math.max(0, Math.floor((1 - ny) * nodes.length)));
    if (read) read.textContent = nodes[pick].layer.name;
    kick();
  });

  stage.addEventListener('pointerleave', () => {
    hovering = false;
    gapTarget = 0;
    pick = -1;
    if (read) read.textContent = 'rest';
    kick();
  });

  nodes.forEach(drawLayer);
})();

(function(){
  window.closeTopPopovers = function(){
    ['subjects','account','notif'].forEach(k => {
      document.getElementById('pop-' + k)?.classList.remove('open');
      const btn = document.getElementById('btn-' + k + '-pop');
      if (btn) { btn.classList.remove('open'); btn.setAttribute('aria-expanded', 'false'); }
    });
    const mobBtn = document.getElementById('btn-notif-mob');
    if (mobBtn) { mobBtn.classList.remove('open'); mobBtn.setAttribute('aria-expanded', 'false'); }
  };
  window.toggleTopPopover = function(name){
    const pop = document.getElementById('pop-' + name);
    const btn = document.getElementById('btn-' + name + '-pop');
    const mobBtn = name === 'notif' ? document.getElementById('btn-notif-mob') : null;
    if (!pop) return;
    const willOpen = !pop.classList.contains('open');
    window.closeTopPopovers();
    if (willOpen) {
      if (name === 'notif' && typeof window.renderNotifications === 'function') window.renderNotifications();
      pop.classList.add('open');
      if (name === 'notif') { const b = document.getElementById('notif-pop-body'); if (b) b.scrollTop = 0; }
      if (btn) { btn.classList.add('open'); btn.setAttribute('aria-expanded', 'true'); }
      if (mobBtn) { mobBtn.classList.add('open'); mobBtn.setAttribute('aria-expanded', 'true'); }
    }
  };
  document.addEventListener('click', e => {
    if (!e.target.closest('.topnav-actions') && !e.target.closest('#pop-notif') && !e.target.closest('#btn-notif-mob')) window.closeTopPopovers();
    if (!e.target.closest('.subj-menu-wrap')) {
      document.querySelectorAll('.subj-corner-menu.open').forEach(m => m.classList.remove('open'));
      document.querySelectorAll('.subj-menu-btn[aria-expanded="true"]').forEach(b => b.setAttribute('aria-expanded', 'false'));
    }
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      window.closeTopPopovers();
      document.querySelectorAll('.subj-corner-menu.open').forEach(m => m.classList.remove('open'));
      document.querySelectorAll('.subj-menu-btn[aria-expanded="true"]').forEach(b => b.setAttribute('aria-expanded', 'false'));
      const evModal = document.getElementById('subj-event-modal');
      if (evModal && evModal.style.display === 'flex') evModal.style.display = 'none';
      const itemModal = document.getElementById('subj-item-modal');
      if (itemModal && itemModal.style.display === 'flex') itemModal.style.display = 'none';
    }
  });
})();
