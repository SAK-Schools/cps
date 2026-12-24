// The festive season's effects (owner request, 24 December 2026), shared by the Sir Apollo Kaggwa Schools websites and
// the City Parents website (a copy is kept there as src/lib/festive-engine.js; change both).
//
//   const stop = startFestive('christmas' | 'newyear', { assets: '/festive/' });
//
// Christmas: falling snow, warm lights under the header, a Santa hat on the badge and snow lying on the footer.
// New Year: falling gold and brand-coloured paper, the lights, a party hat and fireworks over the hero photograph.
// Everything is decoration: it lies above the page without catching clicks, is hidden from screen readers and in
// print, rests while the tab is hidden, thins out as the visitor reads on, and stays still for visitors who ask for
// less motion or save data. No library, no inline code, and nothing is left behind by stop().

const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (list) => list[Math.floor(Math.random() * list.length)];

function sheet(size) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    return [canvas, canvas.getContext('2d')];
}

function overlay(className, parent) {
    const el = document.createElement('div');
    el.className = className;
    el.setAttribute('aria-hidden', 'true');
    parent.append(el);
    return el;
}

function fit(canvas, width, height, scale) {
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    canvas.getContext('2d').setTransform(scale, 0, 0, scale, 0, 0);
}

// Snow ---------------------------------------------------------------------------------------------------------------
// Falling flakes are small clumps of crystals, never perfect circles. Each picture is a few soft blobs, a little
// blue so it shows on a white page and still reads as white over a photograph.
function flakeSprites() {
    return Array.from({ length: 10 }, (_, n) => {
        const [canvas, c] = sheet(64);
        const blobs = 5 + (n % 5);
        for (let i = 0; i < blobs; i++) {
            const a = rand(0, TAU);
            const d = i === 0 ? 0 : rand(4, 13);
            const r = rand(8, 15);
            const x = 32 + Math.cos(a) * d;
            const y = 32 + Math.sin(a) * d;
            const g = c.createRadialGradient(x, y, 0, x, y, r);
            g.addColorStop(0, 'rgba(246,250,254,1)');
            g.addColorStop(0.45, 'rgba(228,237,247,.72)');
            g.addColorStop(1, 'rgba(172,193,219,0)');
            c.fillStyle = g;
            c.fillRect(0, 0, 64, 64);
        }
        return canvas;
    });
}

function snow() {
    const sprites = flakeSprites();
    let flakes = [];
    const make = (w, h, anywhere) => {
        // Most flakes are far away: small and slow. A few pass close by: large, quick and out of focus.
        const near = Math.random() ** 2.6;
        return {
            sprite: pick(sprites), near,
            size: 5 + near * 17,
            x: rand(-40, w + 40), y: anywhere ? rand(-20, h) : rand(-60, -12),
            fall: 20 + near * 52 + rand(-5, 8),
            sway: rand(6, 20) * (0.6 + near), swing: rand(0.35, 0.9), phase: rand(0, TAU),
            turn: rand(-0.5, 0.5), angle: rand(0, TAU),
            alpha: near > 0.7 ? rand(0.55, 0.72) : rand(0.8, 1),
        };
    };
    return {
        resize(w, h, quality) {
            const count = Math.round(Math.min(140, Math.max(32, (w * h) / 9000)) * quality);
            flakes = Array.from({ length: count }, () => make(w, h, true));
        },
        thin() { flakes = flakes.filter((_, i) => i % 2 === 0); },
        draw(c, w, h, t, dt) {
            // The wind changes slowly and is felt more by what is near.
            const wind = Math.sin(t * 0.11) * 14 + Math.sin(t * 0.043 + 2) * 18;
            for (let i = 0; i < flakes.length; i++) {
                const f = flakes[i];
                f.y += f.fall * dt;
                f.x += wind * (0.35 + f.near) * dt;
                f.angle += f.turn * dt;
                if (f.y > h + 24 || f.x < -80 || f.x > w + 80) flakes[i] = make(w, h, false);
                const x = f.x + Math.sin(t * f.swing + f.phase) * f.sway;
                c.globalAlpha = f.alpha;
                c.translate(x, f.y);
                c.rotate(f.angle);
                c.drawImage(f.sprite, -f.size / 2, -f.size / 2, f.size, f.size);
                c.rotate(-f.angle);
                c.translate(-x, -f.y);
            }
            c.globalAlpha = 1;
        },
    };
}

// Paper --------------------------------------------------------------------------------------------------------------
function confetti(colours) {
    const papers = [...colours, 'gold', 'gold', 'gold'];
    let pieces = [];
    const make = (w, h, anywhere) => {
        const near = Math.random() ** 1.7;
        const ribbon = Math.random() < 0.16;
        return {
            colour: pick(papers), near, ribbon,
            wide: ribbon ? rand(2, 3) : rand(4, 7) + near * 3, long: ribbon ? rand(16, 26) : rand(7, 11) + near * 4,
            x: rand(-20, w + 20), y: anywhere ? rand(-h * 0.6, h) : rand(-70, -14),
            fall: rand(34, 58) + near * 34, sway: rand(12, 34), swing: rand(0.7, 1.6), phase: rand(0, TAU),
            flip: rand(0, TAU), flipping: rand(2.2, 5.5) * pick([-1, 1]), angle: rand(0, TAU), turn: rand(-1.1, 1.1),
        };
    };
    const metal = (light) => `rgb(${Math.round(150 + 105 * light)} ${Math.round(104 + 126 * light)} ${Math.round(24 + 124 * light ** 2)})`;
    return {
        resize(w, h, quality) {
            const count = Math.round(Math.min(64, Math.max(18, (w * h) / 21000)) * quality);
            pieces = Array.from({ length: count }, () => make(w, h, true));
        },
        thin() { pieces = pieces.filter((_, i) => i % 2 === 0); },
        draw(c, w, h, t, dt) {
            const wind = Math.sin(t * 0.13) * 12;
            for (let i = 0; i < pieces.length; i++) {
                const p = pieces[i];
                p.flip += p.flipping * dt;
                p.angle += p.turn * dt;
                const facing = Math.cos(p.flip);
                // Paper falls fast edge-on and hangs in the air when it lies flat.
                p.y += p.fall * (1.25 - 0.5 * Math.abs(facing)) * dt;
                p.x += (wind + Math.sin(t * p.swing + p.phase) * p.sway) * dt;
                if (p.y > h + 30) pieces[i] = make(w, h, false);
                c.save();
                c.translate(p.x, p.y);
                c.rotate(p.angle);
                c.globalAlpha = 0.92;
                if (p.ribbon) {
                    // A curled streamer.
                    c.strokeStyle = p.colour === 'gold' ? metal(0.35 + 0.5 * Math.abs(facing)) : p.colour;
                    c.lineWidth = p.wide;
                    c.beginPath();
                    for (let k = 0; k <= 12; k++) {
                        const y = (k / 12 - 0.5) * p.long;
                        const x = Math.sin(k * 1.05 + p.flip) * 3.2;
                        k ? c.lineTo(x, y) : c.moveTo(x, y);
                    }
                    c.stroke();
                } else {
                    // The light catches a piece for a moment as it turns.
                    const shine = Math.max(0, Math.cos(p.flip * 1 - 0.7)) ** 10;
                    c.scale(1, Math.max(0.08, Math.abs(facing)));
                    c.fillStyle = p.colour === 'gold' ? metal(0.25 + 0.4 * Math.abs(facing) + 0.35 * shine) : p.colour;
                    c.fillRect(-p.wide / 2, -p.long / 2, p.wide, p.long);
                    if (p.colour !== 'gold') {
                        c.fillStyle = facing < 0 ? 'rgba(0,0,0,.22)' : `rgba(255,255,255,${0.1 + 0.4 * shine})`;
                        c.fillRect(-p.wide / 2, -p.long / 2, p.wide, p.long);
                    }
                }
                c.restore();
            }
            c.globalAlpha = 1;
        },
    };
}

// Fireworks ----------------------------------------------------------------------------------------------------------
// Drawn over the hero photograph with a "screen" blend, so only their light shows. Sparks slow down in the air, fall,
// and cool from white through their colour to a dim ember.
function fireworks() {
    const tones = [[255, 196, 92], [255, 214, 140], [255, 92, 86], [120, 176, 255], [150, 235, 170], [240, 140, 255]];
    let rockets = [];
    let sparks = [];
    let next = 0.6;
    const burst = (x, y, scale) => {
        const willow = Math.random() < 0.35;
        const tone = willow ? tones[0] : pick(tones);
        const heart = Math.random() < 0.4 ? pick(tones) : null;
        const count = Math.round((willow ? 70 : 90) * scale);
        const power = rand(150, 215) * scale;
        for (let i = 0; i < count; i++) {
            const inner = heart !== null && i % 3 === 0;
            // Even directions on a ball, seen from the front.
            const z = rand(-1, 1);
            const a = rand(0, TAU);
            const flat = Math.sqrt(1 - z * z);
            const v = power * (inner ? 0.45 : rand(0.9, 1.05));
            sparks.push({ x, y, px: x, py: y, vx: Math.cos(a) * flat * v, vy: Math.sin(a) * flat * v, tone: inner ? heart : tone,
                age: 0, life: willow ? rand(2.1, 3) : rand(1.2, 1.9), drag: willow ? 1.5 : 1.9, pull: willow ? 46 : 58, glitter: Math.random() < 0.3 });
        }
    };
    return {
        draw(c, w, h, t, dt) {
            // The last frame fades instead of being wiped, which leaves the trails.
            c.globalCompositeOperation = 'destination-out';
            c.fillStyle = `rgba(0,0,0,${1 - Math.exp(-dt * 5.2)})`;
            c.fillRect(0, 0, w, h);
            c.globalCompositeOperation = 'lighter';
            c.lineCap = 'round';
            const scale = Math.min(1, Math.max(0.6, w / 1100));
            next -= dt;
            if (next <= 0 && sparks.length < 260) {
                const x = rand(0.12, 0.88) * w;
                rockets.push({ x, y: h, px: x, py: h, to: rand(0.14, 0.42) * h, vx: rand(-14, 14), vy: -h * rand(0.72, 0.86) });
                next = Math.random() < 0.3 ? 0.35 : rand(1.7, 3.4);
            }
            rockets = rockets.filter((r) => {
                r.px = r.x; r.py = r.y;
                r.vy *= Math.exp(-dt * 0.55);
                r.x += r.vx * dt; r.y += r.vy * dt;
                c.strokeStyle = 'rgba(255,214,150,.65)';
                c.lineWidth = 1.6;
                c.beginPath(); c.moveTo(r.px, r.py); c.lineTo(r.x, r.y); c.stroke();
                if (r.y > r.to && r.vy < -60) return true;
                burst(r.x, r.y, scale);
                return false;
            });
            sparks = sparks.filter((s) => {
                s.age += dt;
                if (s.age > s.life) return false;
                s.px = s.x; s.py = s.y;
                const slow = Math.exp(-dt * s.drag);
                s.vx *= slow; s.vy = s.vy * slow + s.pull * dt;
                s.x += s.vx * dt; s.y += s.vy * dt;
                const k = s.age / s.life;
                const white = Math.max(0, 1 - k * 4);
                const light = (1 - k) ** 1.4 * (s.glitter && k > 0.5 ? rand(0.2, 1.4) : 1);
                const [r, g, b] = s.tone.map((v) => Math.round((v + (255 - v) * white) * Math.min(1, light)));
                c.strokeStyle = `rgb(${r} ${g} ${b})`;
                c.lineWidth = 1.9 - k;
                c.beginPath(); c.moveTo(s.px, s.py); c.lineTo(s.x, s.y); c.stroke();
                return true;
            });
        },
    };
}

// Lights -------------------------------------------------------------------------------------------------------------
// A string of small warm bulbs that hangs from the header. The wire and the glass are drawn once; only the light moves.
function lights(season) {
    const warm = [255, 190, 96];
    const colours = season === 'christmas' ? [warm, warm, [232, 62, 52], warm, warm, [58, 168, 96]] : [warm, [255, 214, 150]];
    let bulbs = [];
    let wire = null;
    const glow = new Map();
    const glowOf = (rgb) => {
        const key = rgb.join();
        if (!glow.has(key)) {
            const [canvas, c] = sheet(64);
            const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
            g.addColorStop(0, `rgba(${key},.85)`);
            g.addColorStop(0.18, `rgba(${key},.42)`);
            g.addColorStop(0.5, `rgba(${key},.12)`);
            g.addColorStop(1, `rgba(${key},0)`);
            c.fillStyle = g;
            c.fillRect(0, 0, 64, 64);
            glow.set(key, canvas);
        }
        return glow.get(key);
    };
    return {
        resize(w, h, scale) {
            bulbs = [];
            wire = document.createElement('canvas');
            fit(wire, w, h, scale);
            const c = wire.getContext('2d');
            // Swags of slightly different length and drop, as when a person hangs them.
            const swags = Math.max(2, Math.round(w / 210));
            const ends = [0];
            for (let i = 1; i < swags; i++) ends.push((i + rand(-0.12, 0.12)) * (w / swags));
            ends.push(w);
            const points = [];
            for (let i = 0; i < swags; i++) {
                const span = ends[i + 1] - ends[i];
                const drop = rand(13, 18);
                const steps = Math.round(span / 3);
                for (let k = 0; k < steps; k++) {
                    const u = k / steps;
                    points.push([ends[i] + span * u, 1 + 4 * drop * u * (1 - u)]);
                }
            }
            points.push([w, 1]);
            for (const [shift, colour] of [[0, '#1f3a2c'], [Math.PI, '#33543f']]) {
                c.strokeStyle = colour;
                c.lineWidth = 1;
                c.beginPath();
                points.forEach(([x, y], i) => {
                    const twist = Math.sin(x * 0.75 + shift) * 0.8;
                    i ? c.lineTo(x, y + twist) : c.moveTo(x, y + twist);
                });
                c.stroke();
            }
            let since = 12;
            for (let i = 1; i < points.length; i++) {
                since += points[i][0] - points[i - 1][0];
                if (since < 23) continue;
                since = rand(-3, 3);
                const [x, y] = points[i];
                const tilt = rand(-0.4, 0.4);
                const rgb = colours[bulbs.length % colours.length];
                bulbs.push({ x: x - Math.sin(tilt) * 7, y: y + Math.cos(tilt) * 7, rgb, phase: rand(0, TAU), pace: rand(0.5, 1.5) });
                c.save();
                c.translate(x, y);
                c.rotate(tilt);
                c.fillStyle = '#1b3226';
                c.fillRect(-1.6, 0, 3.2, 3.4);
                const glass = c.createLinearGradient(-2.4, 0, 2.4, 0);
                const [r, g, b] = rgb;
                glass.addColorStop(0, `rgb(${r * 0.78} ${g * 0.72} ${b * 0.66})`);
                glass.addColorStop(0.4, `rgb(${Math.min(255, r + 40)} ${Math.min(255, g + 60)} ${Math.min(255, b + 90)})`);
                glass.addColorStop(1, `rgb(${r * 0.7} ${g * 0.62} ${b * 0.55})`);
                c.fillStyle = glass;
                c.beginPath();
                c.moveTo(-1.9, 3.2);
                c.bezierCurveTo(-3, 6.4, -1.8, 9.6, 0, 11.4);
                c.bezierCurveTo(1.8, 9.6, 3, 6.4, 1.9, 3.2);
                c.fill();
                c.restore();
            }
        },
        draw(c, w, h, t) {
            c.clearRect(0, 0, w, h);
            for (const b of bulbs) {
                // A slow breathing with a rare flicker, not a disco.
                const level = 0.62 + 0.3 * Math.sin(t * b.pace + b.phase) + 0.08 * Math.sin(t * 7.3 + b.phase * 5);
                c.globalAlpha = Math.max(0.15, level);
                c.drawImage(glowOf(b.rgb), b.x - 17, b.y - 17, 34, 34);
            }
            c.globalAlpha = 1;
            if (wire) c.drawImage(wire, 0, 0, w, h);
        },
    };
}

// A bank of snow on the footer's upper edge: a soft crest above it, and a rim that hangs over the dark footer. The
// footer begins 14 pixels down the picture (festive.css).
function drawDrift(canvas, w, scale) {
    const h = 58;
    fit(canvas, w, h, scale);
    const c = canvas.getContext('2d');
    const seed = rand(0, 100);
    const edge = (x) => 30 + 6.5 * Math.sin(x * 0.0052 + seed) + 4 * Math.sin(x * 0.0131 + seed * 2) + 1.2 * Math.sin(x * 0.031 + seed * 3);
    const crest = (x) => 7 + 3.4 * Math.sin(x * 0.0043 + seed * 4) + 2 * Math.sin(x * 0.0117 + seed);
    const shape = () => {
        c.beginPath();
        c.moveTo(0, crest(0));
        for (let x = 0; x <= w + 3; x += 6) c.lineTo(x, crest(x));
        c.lineTo(w + 3, edge(w + 3));
        for (let x = w + 3; x >= 0; x -= 3) c.lineTo(x, edge(x));
        c.lineTo(0, edge(0));
        c.closePath();
    };
    c.save();
    c.shadowColor = 'rgba(0,0,0,.35)';
    c.shadowBlur = 8 * scale;
    c.shadowOffsetY = 4 * scale;
    c.fillStyle = '#dbe6f2';
    shape();
    c.fill();
    c.restore();
    // A loose, powdery rim instead of a cut edge.
    for (let x = 0; x < w; x += 1.6) {
        c.fillStyle = `rgba(232,240,249,${rand(0.25, 0.8)})`;
        c.beginPath();
        c.arc(x, edge(x) + rand(-0.8, 1.1), rand(0.5, 1.5), 0, TAU);
        c.fill();
    }
    c.save();
    shape();
    c.clip();
    // Shaded along its own curve: bright on top, blue where it turns under.
    for (let x = 0; x < w; x += 2) {
        const y = edge(x);
        const g = c.createLinearGradient(0, crest(x), 0, y + 1);
        g.addColorStop(0, '#e9f0f8');
        g.addColorStop(0.16, '#fff');
        g.addColorStop(0.62, '#f6f9fd');
        g.addColorStop(1, '#bccde2');
        c.fillStyle = g;
        c.fillRect(x, 0, 2.5, h);
    }
    // Grains, so it is snow and not a cut-out.
    for (let i = 0; i < w * 0.9; i++) {
        const x = rand(0, w);
        const y = rand(crest(x) + 1, edge(x));
        c.fillStyle = Math.random() < 0.6 ? 'rgba(255,255,255,.85)' : 'rgba(140,164,196,.30)';
        c.fillRect(x, y, rand(0.6, 1.5), rand(0.6, 1.4));
    }
    c.restore();
}

export function startFestive(season, options = {}) {
    const assets = options.assets ?? '/festive/';
    const colours = options.colours ?? ['#b3202e', '#24408e', '#f4f1ea'];
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches || navigator.connection?.saveData === true;
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    const made = [];
    const add = (className, parent) => { const el = overlay(className, parent); made.push(el); return el; };
    const tidy = [];

    // The cap on the badge in the header.
    const badge = document.querySelector('header a img');
    const home = badge?.closest('a');
    let hat = null;
    const placeHat = () => {
        if (!hat || !badge.offsetWidth) return;
        const b = badge.getBoundingClientRect();
        const a = home.getBoundingClientRect();
        const santa = season === 'christmas';
        const width = b.width * (santa ? 0.74 : 0.5);
        hat.style.width = `${width}px`;
        hat.style.left = `${b.left - a.left + b.width / 2 - width * (santa ? 0.45 : 0.5)}px`;
        hat.style.top = `${b.top - a.top + b.height * 0.24 - width * (santa ? 0.8 : 1.34)}px`;
    };
    if (badge && home) {
        hat = new Image();
        hat.alt = '';
        hat.decoding = 'async';
        hat.className = `festive-hat festive-hat-${season}`;
        hat.setAttribute('aria-hidden', 'true');
        hat.src = `${assets}${season === 'christmas' ? 'santa-hat' : 'party-hat'}.webp`;
        const before = home.style.position;
        if (getComputedStyle(home).position === 'static') home.style.position = 'relative';
        home.append(hat);
        made.push(hat);
        tidy.push(() => { home.style.position = before; });
        badge.addEventListener('load', placeHat, { once: true });
        // Set down on the badge once the page has opened.
        const settle = setTimeout(() => hat.classList.add('is-on'), still ? 0 : (options.delay ?? 300));
        tidy.push(() => clearTimeout(settle));
    }

    const header = document.querySelector('header');
    const string = header ? document.createElement('canvas') : null;
    const lamps = lights(season);
    if (string) add('festive-lights', header).append(string);
    const footer = document.querySelector('footer');
    const drift = footer && season === 'christmas' ? document.createElement('canvas') : null;
    if (drift) {
        const before = footer.style.position;
        if (getComputedStyle(footer).position === 'static') footer.style.position = 'relative';
        tidy.push(() => { footer.style.position = before; });
        add('festive-drift', footer).append(drift);
    }

    const sky = document.createElement('canvas');
    const falling = season === 'christmas' ? snow() : confetti(colours);
    const hero = season === 'newyear' ? document.querySelector(options.hero ?? '.hero-banner') : null;
    const blaze = hero ? document.createElement('canvas') : null;
    const show = blaze ? fireworks() : null;
    if (!still) {
        add('festive-sky', document.body).append(sky);
        if (blaze) add('festive-fireworks', hero).append(blaze);
    }

    let w = 0;
    let h = 0;
    let quality = 1;
    let lightsWidth = 0;
    let heroSize = [0, 0];
    const resize = () => {
        placeHat();
        const width = document.documentElement.clientWidth;
        if (string && header.offsetWidth !== lightsWidth) {
            lightsWidth = header.offsetWidth;
            fit(string, lightsWidth, 44, scale);
            lamps.resize(lightsWidth, 44, scale);
            lamps.draw(string.getContext('2d'), lightsWidth, 44, 0);
            if (drift) drawDrift(drift, footer.offsetWidth, scale);
        }
        if (still) return;
        if (blaze) {
            heroSize = [hero.offsetWidth, hero.offsetHeight];
            fit(blaze, ...heroSize, Math.min(scale, 1.5));
        }
        // A phone's address bar changes the height while scrolling: that alone must not restart the snow.
        const restart = width !== w || Math.abs(window.innerHeight - h) > 160;
        if (restart) {
            w = width;
            h = window.innerHeight;
            fit(sky, w, h, Math.min(scale, 1.5));
            falling.resize(w, h, quality);
        }
    };
    resize();
    let waiting = 0;
    const onResize = () => { clearTimeout(waiting); waiting = setTimeout(resize, 120); };
    window.addEventListener('resize', onResize, { passive: true });
    tidy.push(() => { window.removeEventListener('resize', onResize); clearTimeout(waiting); });
    // The header changes height as fonts arrive or when it shrinks on scrolling.
    const watch = badge && 'ResizeObserver' in window ? new ResizeObserver(placeHat) : null;
    watch?.observe(badge);
    tidy.push(() => watch?.disconnect());

    // Out of the way of reading: the lights go up and the snow thins as the visitor moves down the page.
    const wrap = string?.parentElement;
    const onScroll = () => {
        const y = window.scrollY;
        wrap?.classList.toggle('is-away', y > 140);
        if (!still) sky.style.opacity = String(Math.max(0.4, 1 - y / (h * 1.1)));
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    tidy.push(() => window.removeEventListener('scroll', onScroll));

    let frame = 0;
    let last = 0;
    let lampTurn = 0;
    const costs = [];
    const tick = (now) => {
        frame = requestAnimationFrame(tick);
        const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
        if (last && costs.length < 90) {
            costs.push(now - last);
            // A device that cannot keep up gets half as much, once.
            if (costs.length === 90 && costs.slice(20).reduce((a, b) => a + b, 0) / 70 > 34) falling.thin();
        }
        last = now;
        const t = now / 1000;
        const c = sky.getContext('2d');
        c.clearRect(0, 0, w, h);
        falling.draw(c, w, h, t, dt);
        if (string && lampTurn++ % 3 === 0 && !wrap.classList.contains('is-away')) lamps.draw(string.getContext('2d'), lightsWidth, 44, t);
        if (show && window.scrollY < hero.offsetTop + heroSize[1]) show.draw(blaze.getContext('2d'), ...heroSize, t, dt);
    };
    const run = () => {
        cancelAnimationFrame(frame);
        last = 0;
        if (!still && !document.hidden) frame = requestAnimationFrame(tick);
    };
    document.addEventListener('visibilitychange', run);
    tidy.push(() => { document.removeEventListener('visibilitychange', run); cancelAnimationFrame(frame); });
    run();

    return () => {
        tidy.forEach((undo) => undo());
        made.forEach((el) => el.remove());
    };
}

// The visitor's own switch ("Pause effects"), remembered for the browser tab. Returns a function that ends it all.
const KEY = 'festive-paused';
export function festiveWithSwitch(season, button, options = {}) {
    let stop = null;
    let paused = false;
    try {
        paused = sessionStorage.getItem(KEY) === '1';
    } catch {
        // Private browsing without storage: the effects simply start again on the next page.
    }
    const apply = () => {
        stop?.();
        stop = paused ? null : startFestive(season, options);
        if (button) {
            button.textContent = paused ? 'Show effects' : 'Pause effects';
            button.hidden = false;
        }
    };
    const toggle = () => {
        paused = !paused;
        try {
            sessionStorage.setItem(KEY, paused ? '1' : '0');
        } catch {
            // As above.
        }
        apply();
    };
    button?.addEventListener('click', toggle);
    apply();
    return () => {
        button?.removeEventListener('click', toggle);
        stop?.();
        stop = null;
    };
}
