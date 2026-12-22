const globe = document.getElementById("globe");
const gx = globe.getContext("2d");
const story = document.querySelector(".together");
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const CITIES = [["Karachi",67.01,24.86],["Gwadar",62.33,25.12],["Quetta",66.99,30.18],["Sukkur",68.86,27.7],["Multan",71.52,30.16],["Lahore",74.35,31.52],["Faisalabad",73.08,31.42],["Islamabad",73.05,33.68],["Peshawar",71.52,34.01],["Swat",72.36,34.77],["Gilgit",74.31,35.92]];
const LINKS = [[0,1],[0,3],[1,2],[2,3],[3,4],[2,4],[4,6],[6,5],[5,7],[6,7],[7,8],[8,9],[9,10],[7,10],[4,8]];
const RAD = Math.PI / 180;
let view = {}, frame;

const clamp = (v) => Math.max(0, Math.min(1, v));
const ease = (v) => (v < 0.5 ? 4 * v * v * v : 1 - Math.pow(-2 * v + 2, 3) / 2);

// orthographic projection; points behind the globe are pushed to its edge
function project(lon, lat) {
    const l = (lon - view.lon) * RAD, p = lat * RAD, p0 = view.lat * RAD;
    let x = Math.cos(p) * Math.sin(l);
    let y = Math.cos(p0) * Math.sin(p) - Math.sin(p0) * Math.cos(p) * Math.cos(l);
    const front = Math.sin(p0) * Math.sin(p) + Math.cos(p0) * Math.cos(p) * Math.cos(l) > 0;
    if (!front) {
        const d = Math.hypot(x, y) || 1;
        x /= d;
        y /= d;
    }
    return [view.cx + x * view.r, view.cy - y * view.r, front];
}

function shape(rings, fill, stroke) {
    gx.beginPath();
    rings.forEach((ring) => {
        const points = ring.map(([a, b]) => project(a, b));
        if (!points.some((p) => p[2])) return;
        points.forEach(([x, y], i) => (i ? gx.lineTo(x, y) : gx.moveTo(x, y)));
        gx.closePath();
    });
    gx.fillStyle = fill;
    gx.fill();
    gx.strokeStyle = stroke;
    gx.stroke();
}

function render(now) {
    // scroll position through the pinned section sets the point in the story
    const travel = story.offsetHeight - window.innerHeight;
    const target = reduced || travel <= 0 ? 11 : clamp(-story.getBoundingClientRect().top / travel) * 11;
    shown += (target - shown) * 0.12;
    const t = reduced ? 11 : shown;
    const w = globe.clientWidth, h = globe.clientHeight, ratio = window.devicePixelRatio || 1;
    if (globe.width !== Math.round(w * ratio)) {
        globe.width = Math.round(w * ratio);
        globe.height = Math.round(h * ratio);
    }
    gx.setTransform(ratio, 0, 0, ratio, 0, 0);
    gx.clearRect(0, 0, w, h);

    const turn = ease(clamp(t / 3.5));
    const zoom = ease(clamp((t - 3) / 3));
    const small = Math.min(w, h) * 0.38, big = Math.min(w, h) * 2.9;
    view = {
        lon: -50 + 119.5 * turn,
        lat: 8 + 22 * turn,
        r: small * Math.pow(big / small, zoom),
        cx: w * (w > 760 ? 0.64 : 0.5),
        cy: h * (w > 760 ? 0.5 : 0.62)
    };

    for (let i = 0; i < 130; i++) {
        gx.fillStyle = `rgba(255,255,255,${0.25 + 0.2 * Math.sin(t + i)})`;
        gx.fillRect((i * 137.5) % w, (i * 89.3) % h, 1.5, 1.5);
    }

    const ocean = gx.createRadialGradient(view.cx - view.r * 0.3, view.cy - view.r * 0.3, 0, view.cx, view.cy, view.r);
    ocean.addColorStop(0, "#1d6173");
    ocean.addColorStop(1, "#0a2532");
    gx.fillStyle = ocean;
    gx.shadowColor = "#55b889";
    gx.shadowBlur = 40 * (1 - zoom);
    gx.beginPath();
    gx.arc(view.cx, view.cy, view.r, 0, Math.PI * 2);
    gx.fill();
    gx.shadowBlur = 0;

    gx.lineWidth = 1;
    shape(LAND, "#2e6b4c", "#4f9a72");
    shape(PAKISTAN, `rgba(98,198,151,${0.25 + 0.55 * zoom})`, "#d6ffe9");

    CITIES.forEach(([name, lon, lat], i) => {
        const a = clamp((t - 6 - i * 0.18) * 3);
        if (!a) return;
        const [x, y] = project(lon, lat);
        gx.globalAlpha = a;
        gx.fillStyle = "#fff";
        gx.beginPath();
        gx.arc(x, y, 4 + (1 - a) * 14, 0, Math.PI * 2);
        gx.fill();
        gx.font = "600 12px Manrope, sans-serif";
        gx.fillText(name, x + 8, y - 6);
        gx.globalAlpha = 1;
    });

    LINKS.forEach(([a, b], i) => {
        const k = clamp((t - 8 - i * 0.12) * 2);
        if (!k) return;
        const [x1, y1] = project(CITIES[a][1], CITIES[a][2]);
        const [x2, y2] = project(CITIES[b][1], CITIES[b][2]);
        gx.strokeStyle = "#fff";
        gx.lineWidth = 1.5;
        gx.beginPath();
        gx.moveTo(x1, y1);
        gx.lineTo(x1 + (x2 - x1) * k, y1 + (y2 - y1) * k);
        gx.stroke();
        // a light travelling along each finished link
        const s = (now / 2500 + i * 0.13) % 1;
        if (k === 1) gx.fillRect(x1 + (x2 - x1) * s - 2.5, y1 + (y2 - y1) * s - 2.5, 5, 5);
    });

    story.classList.toggle("done", t > 9.6);
    if (!reduced) frame = requestAnimationFrame(render);
}

let shown = 0;

// draw only while the section is on screen
new IntersectionObserver(([entry]) => {
    cancelAnimationFrame(frame);
    if (entry.isIntersecting) frame = requestAnimationFrame(render);
}).observe(story);
