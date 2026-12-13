/**
 * IBAC night sky & Earth → Moon flight
 * - A still star field, as a camera in space would record it: no twinkling,
 *   no shooting stars, stars fixed relative to one another
 * - The Earth (NASA Blue Marble) hangs above the top of the page; the rocket departs from its limb
 * - The Moon photo is the footer ground, where the lunar module lands and the rover drives out
 * - Skyroot-style scrollbar: a scroll-scrubbed rocket that sheds its stages on the way
 */

(function () {
  'use strict';

  if (window.__IBAC_COSMIC_INITIALIZED__) return;
  window.__IBAC_COSMIC_INITIALIZED__ = true;

  // Star field: how a camera exposed for a sunlit spacecraft sees the sky —
  // mostly faint points, a few bright ones, gentle colour temperature, a faint Milky Way
  const SKY = {
    pxPerStar: 2300,       // one star per this many CSS px² of viewport
    maxStars: 900,
    bandShare: 0.45,       // extra faint stars crowded along the Milky Way
    drift: 0.05,           // the sky drifts this many px per px scrolled (the camera travelling)
    seed: 1969
  };

  // Colour temperature of real stars as a camera records them (mostly white)
  const STAR_TINTS = [
    [255, 255, 255, 0.52],
    [214, 224, 255, 0.22],   // hot blue-white
    [255, 241, 222, 0.18],   // sun-like
    [255, 214, 178, 0.08]    // cool orange
  ];

  // Earth: an arc of the NASA Suomi-NPP "Blue Marble" disk (images/earth-limb-*.webp),
  // cut north-up so the limb's lowest point sits at (apexX, apexY). Sizes are in units of
  // the Earth's radius, so both files share one geometry. Transparent outside the atmosphere.
  const EARTH = {
    files: [{ r: 1600, src: 'earth-limb-1600.webp' }, { r: 4000, src: 'earth-limb-4000.webp' }],
    w: 0.91, h: 0.275, apexX: 0.85, apexY: 0.24
  };

  // DOM Elements
  let universeContainer = null;
  let canvas = null;
  let ctx = null;
  let skyTile = null;
  let earth = { band: null, img: null, scale: 1, apexY: 0 };

  // State
  let width = window.innerWidth;
  let height = window.innerHeight;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  let scrollY = window.scrollY || 0;
  let skyFrame = null;


  /**
   * 1. DOM INITIALIZATION
   */
  function initDOM() {
    universeContainer = document.getElementById('cosmic-universe');
    if (!universeContainer) {
      universeContainer = document.createElement('div');
      universeContainer.id = 'cosmic-universe';
      universeContainer.className = 'cosmic-universe';
      document.body.prepend(universeContainer);
    }

    // Canvas
    canvas = document.getElementById('cosmicCanvas');
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.id = 'cosmicCanvas';
      universeContainer.appendChild(canvas);
    }
    ctx = canvas.getContext('2d');

    setupEarthBackdrop();
    if (FLIGHT_ON) setupSkyrootRocketScrollbar();
    updateHeaderGlass();
  }

  /** The sticky header turns to dark glass once the page has scrolled. */
  function updateHeaderGlass() {
    const header = document.querySelector('.site-header');
    if (header) header.classList.toggle('is-scrolled', (window.scrollY || 0) > 24);
  }

  /**
   * 2. EARTH ABOVE THE PAGE
   * The Earth photo sits behind the header and the top of the first section,
   * turned so the planet hangs overhead. Its limb meets the right edge of the
   * screen exactly where the rocket starts, and it recedes as you scroll.
   */
  function setupEarthBackdrop() {
    if (document.querySelector('.earth-backdrop')) return;
    const band = document.createElement('div');
    band.className = 'earth-backdrop';
    band.setAttribute('aria-hidden', 'true');
    band.innerHTML = `<img class="earth-backdrop-img" alt="" draggable="false" decoding="async">`;
    document.body.prepend(band);
    earth.band = band;
    earth.img = band.querySelector('img');
    layoutEarth();
  }

  function layoutEarth() {
    if (!earth.band) return;
    const vw = document.documentElement.clientWidth || window.innerWidth;
    const header = document.querySelector('.site-header');
    const headerBottom = header ? header.getBoundingClientRect().bottom + (window.scrollY || 0) : 0;
    const mobile = vw < 900;
    const R = Math.max(880, vw * 1.26);                      // Earth's radius on screen, px
    const apexY = Math.round(headerBottom + (mobile ? 96 : 150));
    earth.scale = R;
    earth.apexY = apexY;
    // Smallest file that is still sharp at this size and pixel density
    const need = R * Math.min(window.devicePixelRatio || 1, 3);
    const file = EARTH.files.find((f) => f.r >= need * 0.9) || EARTH.files[EARTH.files.length - 1];
    const src = SITE_IMG + file.src;
    if (earth.img.dataset.src !== src) { earth.img.dataset.src = src; earth.img.src = src; }
    // The limb's lowest point sits on the right edge, where the rocket rides
    earth.img.style.width = `${(EARTH.w * R).toFixed(1)}px`;
    earth.img.style.height = `${(EARTH.h * R).toFixed(1)}px`;
    earth.img.style.left = `${(vw - EARTH.apexX * R).toFixed(1)}px`;
    earth.img.style.top = `${(apexY - EARTH.apexY * R).toFixed(1)}px`;
    earth.img.style.transformOrigin = `${(EARTH.apexX * R).toFixed(1)}px ${(EARTH.apexY * R).toFixed(1)}px`;
    // room below the limb for its glow, plus the parallax drift before the Earth leaves the screen
    earth.band.style.height = `${Math.round(apexY * 1.45 + 0.04 * R + 40)}px`;
    updateEarth();
  }

  /** As the rocket climbs away, the Earth falls behind more slowly than the page and shrinks a little. */
  function updateEarth() {
    if (!earth.img) return;
    const t = Math.min(1, scrollY / Math.max(1, earth.apexY * 2.5));
    earth.img.style.transform = `translate3d(0, ${(scrollY * 0.3).toFixed(1)}px, 0) scale(${(1 - 0.1 * t).toFixed(4)})`;
  }

  /**
   * 4. SKYROOT-STYLE EARTH → MOON SCROLLBAR — REAL PHOTOGRAPHY
   *
   * Like skyroot.in, the story is told with real imagery and scroll-scrubbed
   * motion (every state is a pure function of scroll progress, so scrolling
   * back up reassembles the vehicle). All photos are public-domain NASA images
   * (see images/flight/CREDITS.txt):
   *   - Saturn V (Apollo 11 launch), sliced at its real stage joints, nose
   *     pointing toward the Moon, trailing its real F-1 exhaust plume
   *   - Apollo 11 Lunar Module "Eagle" — emerges from the adapter and lands
   *   - Apollo 17 Lunar Roving Vehicle — drives out onto the footer's surface
   * The rocket leaves from the limb of the Earth photo at the top of the page
   * and the lunar module lands on the ground of the Moon photo in the footer.
   * The vehicle rides the right edge with only its left half in view.
   * No track line, no altitude numbers.
   */
  const FLIGHT = {
    ignition:   [0.000, 0.020],
    lesJett:    [0.100, 0.170],
    s1Sep:      [0.200, 0.290],
    s2Burn:     [0.215, 0.420],
    s2Sep:      [0.420, 0.510],
    s3Burn:     [0.440, 0.600],
    slaOpen:    [0.620, 0.700],
    csmAway:    [0.630, 0.720],
    s3Away:     [0.660, 0.760],
    lmReveal:   [0.640, 0.740],
    descent:    [0.780, 0.985],
    braking:    [0.860, 0.985],
    touchdown:   0.985
  };

  // Stage joints in the Saturn V photo, as fractions of the stack height (nose = 0)
  const STACK = { les: [0, 35], csm: [35, 60], sla: [60, 87], s3: [87, 131], s2: [131, 212], s1: [212, 420], total: 420, aspect: 77 / 420 };

  const prefersReducedMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  const flight = {
    corridor: null, track: null, vehicle: null, stack: null, lm: null, ground: null,
    parts: {},
    target: 0, shown: 0, raf: null, lastFrame: 0,
    dragging: false, grabOffset: 0, landed: null
  };

  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const ramp = (p, range) => clamp01((p - range[0]) / (range[1] - range[0]));
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  const lerp = (a, b, t) => a + (b - a) * t;

  // Resolve images/ relative to this script, so it works from any page depth
  const SITE_IMG = (() => {
    const src = document.currentScript && document.currentScript.src;
    return src ? new URL('images/', src).href : 'images/';
  })();
  // <script src="cosmic-background.js" data-flight="off"> keeps the sky, the
  // Earth and the Moon but leaves out the rocket scrollbar (article pages
  // have their own reading-progress rail)
  const FLIGHT_ON = !(document.currentScript && document.currentScript.dataset.flight === 'off');
  const FLIGHT_IMG = SITE_IMG + 'flight/';

  function maxScroll() {
    return Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
  }

  function scrollProgress() {
    const max = maxScroll();
    return max > 0 ? clamp01((window.scrollY || window.pageYOffset || 0) / max) : 0;
  }

  function scrollToProgress(p, smooth) {
    window.scrollTo({ top: clamp01(p) * maxScroll(), behavior: smooth ? 'smooth' : 'instant' });
  }

  function stagePiece(key, file) {
    const [a, b] = STACK[key];
    return `<img class="fv-piece fv-${key}" id="fv-${key}" src="${FLIGHT_IMG}${file}" alt="" draggable="false"
      style="top:${(a / STACK.total * 100).toFixed(3)}%;height:${((b - a) / STACK.total * 100).toFixed(3)}%">`;
  }

  function setupSkyrootRocketScrollbar() {
    if (document.getElementById('flightCorridor')) return;

    const slaTop = (STACK.sla[0] / STACK.total * 100).toFixed(3);
    const slaH = ((STACK.sla[1] - STACK.sla[0]) / STACK.total * 100).toFixed(3);

    const corridor = document.createElement('div');
    corridor.className = 'flight-corridor';
    corridor.id = 'flightCorridor';
    corridor.setAttribute('aria-hidden', 'true');
    corridor.innerHTML = `
      <div class="flight-track">
        <div class="flight-vehicle">
          <div class="fv-stack">
            <img class="fv-plume fv-plume--f1" id="fv-plume" src="${FLIGHT_IMG}plume-f1.webp" alt="" draggable="false">
            <span class="fv-glow" id="fv-glow"></span>
            ${stagePiece('s1', 'saturn-s1.webp')}
            ${stagePiece('s2', 'saturn-s2.webp')}
            ${stagePiece('s3', 'saturn-s3.webp')}
            <img class="fv-piece fv-sla fv-sla-left" id="fv-slaL" src="${FLIGHT_IMG}saturn-sla-left.webp" alt="" draggable="false" style="top:${slaTop}%;height:${slaH}%">
            <img class="fv-piece fv-sla fv-sla-right" id="fv-slaR" src="${FLIGHT_IMG}saturn-sla-right.webp" alt="" draggable="false" style="top:${slaTop}%;height:${slaH}%">
            ${stagePiece('csm', 'saturn-csm.webp')}
            ${stagePiece('les', 'saturn-les.webp')}
          </div>
          <div class="fv-lm" id="fv-lm">
            <img src="${FLIGHT_IMG}lunar-module.webp" alt="" draggable="false">
            <span class="fv-lm-glow" id="fv-lm-glow"></span>
          </div>
        </div>
      </div>
      <div class="flight-ground">
        <span class="flight-shadow" id="fv-shadow"></span>
        <span class="flight-dust"></span>
        <span class="flight-rover"><img src="${FLIGHT_IMG}lunar-rover.webp" alt="" draggable="false"></span>
      </div>
    `;
    document.body.appendChild(corridor);
    document.documentElement.classList.add('has-flight-scrollbar');

    flight.corridor = corridor;
    flight.track = corridor.querySelector('.flight-track');
    flight.vehicle = corridor.querySelector('.flight-vehicle');
    flight.stack = corridor.querySelector('.fv-stack');
    flight.lm = corridor.querySelector('#fv-lm');
    flight.ground = corridor.querySelector('.flight-ground');
    ['les', 'csm', 'slaL', 'slaR', 's3', 's2', 's1', 'plume', 'glow', 'lm-glow', 'shadow'].forEach((k) => {
      flight.parts[k] = corridor.querySelector('#fv-' + k);
    });

    // Drag the vehicle like a scrollbar thumb (mouse, pen and touch)
    flight.vehicle.addEventListener('pointerdown', (e) => {
      flight.dragging = true;
      flight.grabOffset = e.clientY - flight.vehicle.getBoundingClientRect().top;
      flight.vehicle.setPointerCapture(e.pointerId);
      flight.corridor.classList.add('is-dragging');
      e.preventDefault();
    });
    flight.vehicle.addEventListener('pointermove', (e) => {
      if (!flight.dragging) return;
      const rect = flight.track.getBoundingClientRect();
      const travel = Math.max(1, rect.height - flight.vehicle.offsetHeight);
      scrollToProgress((e.clientY - rect.top - flight.grabOffset) / travel, false);
    });
    const endDrag = () => {
      flight.dragging = false;
      flight.corridor.classList.remove('is-dragging');
    };
    flight.vehicle.addEventListener('pointerup', endDrag);
    flight.vehicle.addEventListener('pointercancel', endDrag);

    layoutFlight();
    flight.shown = flight.target = scrollProgress();
    renderFlight(flight.shown);

    if ('ResizeObserver' in window) {
      let pending = null;
      new ResizeObserver(() => {
        clearTimeout(pending);
        pending = setTimeout(layoutFlight, 120);
      }).observe(document.body);
    }
    window.addEventListener('load', () => { layoutEarth(); layoutFlight(); });
  }

  /** The corridor starts just under the Earth's limb: that is where the rocket departs. */
  function layoutFlight() {
    if (!flight.corridor) return;
    let top = earth.apexY;
    if (!top) {
      const header = document.querySelector('.site-header');
      top = header ? header.offsetHeight : 0;
    }
    flight.corridor.style.top = `${top + 4}px`;
    flight.corridor.classList.toggle('is-idle', maxScroll() < window.innerHeight * 0.25);
    requestFlightFrame(true);
  }

  function setPiece(el, x, y, rot, opacity) {
    if (!el) return;
    el.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) rotate(${rot.toFixed(2)}deg)`;
    el.style.opacity = opacity.toFixed(3);
    el.style.visibility = opacity <= 0.001 ? 'hidden' : 'visible';
  }

  /**
   * Pure function of progress p in [0, 1]. The stack is drawn nose-up and the
   * whole .fv-stack is rotated 180deg in CSS, so in stack-local coordinates
   * "+y" points back toward Earth (where spent stages fall away).
   */
  function renderFlight(p) {
    const P = flight.parts;
    const trackH = flight.track.clientHeight;
    const vehH = flight.vehicle.offsetHeight;
    const vehW = flight.vehicle.offsetWidth;
    const travel = Math.max(0, trackH - vehH);
    const y = p * travel;
    flight.vehicle.style.transform = `translate3d(-50%, ${y.toFixed(2)}px, 0)`;

    const u = vehH / 100; // 1% of the stack height, in px

    // Escape tower: fires forward and off to the side
    const les = ramp(p, FLIGHT.lesJett);
    setPiece(P.les, 9 * easeOut(les), -26 * u * easeOut(les), 25 * les, 1 - les);

    // Spent stages tumble back toward Earth and fade
    const s1 = ramp(p, FLIGHT.s1Sep);
    setPiece(P.s1, -6 * easeOut(s1), 34 * u * easeOut(s1), -38 * s1, 1 - s1);
    const s2 = ramp(p, FLIGHT.s2Sep);
    setPiece(P.s2, 6 * easeOut(s2), 30 * u * easeOut(s2), 34 * s2, 1 - s2);
    const s3 = ramp(p, FLIGHT.s3Away);
    setPiece(P.s3, -5 * easeOut(s3), 26 * u * easeOut(s3), -28 * s3, 1 - s3);

    // Adapter (SLA) panels petal open, hinged at their aft edge
    const sla = ramp(p, FLIGHT.slaOpen);
    const slaGone = 1 - ramp(p, [FLIGHT.slaOpen[0] + 0.03, FLIGHT.slaOpen[1] + 0.02]);
    setPiece(P.slaL, -7 * easeOut(sla), 2 * u * sla, -55 * easeOut(sla), slaGone);
    setPiece(P.slaR, 7 * easeOut(sla), 2 * u * sla, 55 * easeOut(sla), slaGone);

    // Command & service module peels away to stay in lunar orbit
    const csm = ramp(p, FLIGHT.csmAway);
    setPiece(P.csm, 12 * easeOut(csm), -10 * u * easeOut(csm), 70 * csm, 1 - csm);

    // F-1 plume (stage 1 only; real photograph) and the near-invisible hydrogen glow of stages 2/3
    if (P.plume) {
      const f1 = p < FLIGHT.s1Sep[0] ? ramp(p, FLIGHT.ignition) : 0;
      P.plume.style.opacity = f1.toFixed(3);
      P.plume.style.visibility = f1 > 0.001 ? 'visible' : 'hidden';
    }
    if (P.glow) {
      let at = null;
      if (p >= FLIGHT.s2Burn[0] && p < FLIGHT.s2Burn[1]) at = STACK.s2[1];
      else if (p >= FLIGHT.s3Burn[0] && p < FLIGHT.s3Burn[1]) at = STACK.s3[1];
      P.glow.style.opacity = at === null ? '0' : '1';
      if (at !== null) P.glow.style.top = `${(at / STACK.total * 100).toFixed(3)}%`;
    }

    // Lunar module: emerges from the adapter, grows to its landing size, descends onto the Moon
    const reveal = easeOut(ramp(p, FLIGHT.lmReveal));
    const desc = ramp(p, FLIGHT.descent);
    const lmH = flight.lm.offsetHeight;
    const slaCenterFromBottom = (1 - (STACK.sla[0] + STACK.sla[1]) / 2 / STACK.total) * vehH;  // screen space (stack is flipped)
    const startTop = slaCenterFromBottom - lmH / 2;
    const groundTop = flight.ground ? flight.ground.offsetTop : trackH;
    const groundY = groundTop - y;                   // the ground line, in vehicle coordinates
    const endTop = groundY - lmH;                    // feet on the lunar surface at p = 1
    const lmTop = lerp(startTop, endTop, easeOut(desc));
    flight.lm.style.transform = `translate3d(-50%, ${lmTop.toFixed(2)}px, 0) scale(${lerp(0.35, 1, reveal).toFixed(3)})`;
    flight.lm.style.opacity = reveal.toFixed(3);
    flight.lm.style.visibility = reveal > 0.001 ? 'visible' : 'hidden';
    if (P.shadow) {
      // The lander's shadow sharpens and closes in under it as it nears the ground
      const near = desc * desc;
      P.shadow.style.opacity = (0.85 * near).toFixed(3);
      P.shadow.style.transform = `translateX(-50%) scale(${lerp(2.2, 1, near).toFixed(3)}, ${lerp(1.6, 1, near).toFixed(3)})`;
    }
    if (P['lm-glow']) {
      const brake = p >= FLIGHT.braking[0] && p < FLIGHT.touchdown ? 0.6 + 0.4 * (1 - ramp(p, FLIGHT.braking)) : 0;
      P['lm-glow'].style.opacity = brake.toFixed(3);
    }

    // Touchdown → rover drives out onto the surface (time-based: no scroll left to scrub)
    const landed = p >= FLIGHT.touchdown;
    if (landed !== flight.landed) {
      flight.landed = landed;
      flight.corridor.classList.toggle('is-landed', landed);
    }
  }

  function flightFrame(now) {
    flight.raf = null;
    const t = flight.target;
    const dt = flight.lastFrame ? Math.min(0.1, (now - flight.lastFrame) / 1000) : 1 / 60;
    flight.lastFrame = now;
    if (prefersReducedMotion || flight.dragging) {
      flight.shown = t;
    } else {
      // Eased follow, like a smooth-scroll thumb; time-based so it settles at any frame rate
      flight.shown += (t - flight.shown) * (1 - Math.exp(-dt * 11));
      if (Math.abs(t - flight.shown) < 0.0004) flight.shown = t;
    }
    renderFlight(flight.shown);
    if (flight.shown !== t) flight.raf = requestAnimationFrame(flightFrame);
    else flight.lastFrame = 0;
  }

  function requestFlightFrame(force) {
    if (!flight.corridor) return;
    flight.target = scrollProgress();
    if (force && flight.shown === flight.target) renderFlight(flight.shown);
    if (!flight.raf) flight.raf = requestAnimationFrame(flightFrame);
  }

  /**
   * 6. STAR FIELD
   * Rendered once into an offscreen tile from a fixed seed (the same sky on every
   * page), then only shifted as the page scrolls: real stars never move relative
   * to each other on camera, and they do not twinkle outside an atmosphere.
   */
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function pickTint(rnd) {
    let u = rnd();
    for (const t of STAR_TINTS) { if ((u -= t[3]) <= 0) return t; }
    return STAR_TINTS[0];
  }

  function resizeCanvas() {
    width = window.innerWidth;
    height = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    }
    buildSky();
    drawSky();
  }

  function buildSky() {
    const W = Math.round(width * dpr), H = Math.round(height * dpr);
    skyTile = document.createElement('canvas');
    skyTile.width = W;
    skyTile.height = H;
    const g = skyTile.getContext('2d');
    g.scale(dpr, dpr);
    const rnd = mulberry32(SKY.seed);

    // Milky Way: a very faint diagonal glow
    const bx0 = -0.1 * width, by0 = 0.95 * height, bx1 = 1.1 * width, by1 = 0.1 * height;
    const bandLen = Math.hypot(bx1 - bx0, by1 - by0);
    const nx = -(by1 - by0) / bandLen, ny = (bx1 - bx0) / bandLen;   // band normal
    const bandW = Math.max(120, Math.min(width, height) * 0.22);
    for (const dy of [-height, 0, height]) {   // copies above and below so the tile wraps without a seam
      g.save();
      g.translate((bx0 + bx1) / 2, (by0 + by1) / 2 + dy);
      g.rotate(Math.atan2(by1 - by0, bx1 - bx0));
      const glow = g.createLinearGradient(0, -bandW * 1.6, 0, bandW * 1.6);
      glow.addColorStop(0, 'rgba(210, 205, 235, 0)');
      glow.addColorStop(0.5, 'rgba(210, 205, 235, 0.035)');
      glow.addColorStop(1, 'rgba(210, 205, 235, 0)');
      g.fillStyle = glow;
      g.fillRect(-bandLen, -bandW * 1.6, bandLen * 2, bandW * 3.2);
      g.restore();
    }

    const count = Math.min(SKY.maxStars, Math.round((width * height) / SKY.pxPerStar));
    const bandCount = Math.round(count * SKY.bandShare);
    const drawStar = (x, y, b, tint) => {
      // b in (0, 1]: apparent brightness. Faint stars are tiny, dim points.
      const r = 0.35 + 1.15 * Math.pow(b, 1.6);
      const a = Math.min(1, 0.18 + 0.82 * b);
      for (const dy of [0, -height, height]) {   // copies across the seam so the tile wraps cleanly
        const yy = y + dy;
        if (yy < -8 || yy > height + 8) continue;
        if (b > 0.82) {
          const halo = g.createRadialGradient(x, yy, 0, x, yy, r * 4.5);
          halo.addColorStop(0, `rgba(${tint[0]}, ${tint[1]}, ${tint[2]}, ${(0.22 * b).toFixed(3)})`);
          halo.addColorStop(1, `rgba(${tint[0]}, ${tint[1]}, ${tint[2]}, 0)`);
          g.fillStyle = halo;
          g.beginPath(); g.arc(x, yy, r * 4.5, 0, Math.PI * 2); g.fill();
        }
        g.fillStyle = `rgba(${tint[0]}, ${tint[1]}, ${tint[2]}, ${a.toFixed(3)})`;
        g.beginPath(); g.arc(x, yy, r, 0, Math.PI * 2); g.fill();
      }
    };
    // Field stars: brightness follows a steep power law, so most are faint
    for (let i = 0; i < count; i++) {
      drawStar(rnd() * width, rnd() * height, Math.pow(rnd(), 5.5), pickTint(rnd));
    }
    // Faint stars crowding the Milky Way
    for (let i = 0; i < bandCount; i++) {
      const t = rnd() - 0.5;
      const off = (rnd() + rnd() + rnd() - 1.5) * bandW * 0.8;
      const x = (bx0 + bx1) / 2 + t * (bx1 - bx0) + nx * off;
      const y = (by0 + by1) / 2 + t * (by1 - by0) + ny * off;
      if (x < 0 || x > width || y < 0 || y > height) continue;
      drawStar(x, y, Math.pow(rnd(), 3) * 0.45, pickTint(rnd));
    }
  }

  function drawSky() {
    skyFrame = null;
    if (!ctx || !skyTile) return;
    const H = canvas.height;
    const off = Math.round(((scrollY * SKY.drift * dpr) % H + H) % H);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, H);
    // The camera travels down the page toward the Moon, so the sky slides up
    ctx.drawImage(skyTile, 0, -off);
    if (off) ctx.drawImage(skyTile, 0, H - off);
  }

  function requestSky() {
    if (!skyFrame) skyFrame = requestAnimationFrame(drawSky);
  }

  function onScroll() {
    scrollY = window.scrollY || window.pageYOffset || 0;
    requestSky();
    updateEarth();
    updateHeaderGlass();
    requestFlightFrame(); // rAF-batched inside
  }

  // Window Event Listeners
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', () => {
    resizeCanvas();
    layoutEarth();
    layoutFlight();
  });

  // Kickstart
  function boot() {
    initDOM();
    resizeCanvas();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
