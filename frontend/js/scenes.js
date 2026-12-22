// background particles that gather into a shape for each section
const scenes = {
    ".steps": "♻",
    ".try": "search",
    ".features": "chart",
    ".closing": "sprout",
    "footer": "♥"
};

function sample(kind) {
    const c = document.createElement("canvas");
    c.width = c.height = 200;
    const g = c.getContext("2d");
    g.lineWidth = 16;
    g.lineCap = "round";
    g.beginPath();
    if (kind === "search") {
        g.arc(82, 82, 55, 0, 7);
        g.moveTo(124, 124);
        g.lineTo(180, 180);
        g.stroke();
    } else if (kind === "chart") {
        [[20, 70], [65, 110], [110, 90], [155, 160]].forEach(([x, h]) => g.fillRect(x, 185 - h, 28, h));
    } else if (kind === "sprout") {
        g.moveTo(100, 190);
        g.lineTo(100, 90);
        g.stroke();
        g.beginPath();
        g.ellipse(60, 75, 48, 24, 0.6, 0, 7);
        g.ellipse(142, 52, 52, 26, -0.6, 0, 7);
        g.fill();
    } else {
        g.font = "190px sans-serif";
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText(kind + "\uFE0E", 100, 108);
    }
    const data = g.getImageData(0, 0, 200, 200).data;
    const points = [];
    for (let y = 0; y < 200; y += 6)
        for (let x = 0; x < 200; x += 6)
            if (data[(y * 200 + x) * 4 + 3] > 128) points.push([x / 200 - 0.5, y / 200 - 0.5]);
    return points;
}

const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

Object.entries(scenes).forEach(([selector, kind], n) => {
    const section = document.querySelector(selector);
    const canvas = document.createElement("canvas");
    canvas.className = "scene";
    canvas.setAttribute("aria-hidden", "true");
    section.prepend(canvas);
    const g = canvas.getContext("2d");
    const dots = sample(kind).map((home) => ({ home, rx: Math.random(), ry: Math.random() }));
    let visible = false, frame, mix = calm ? 1 : 0, time = 0;

    function draw() {
        const w = canvas.clientWidth, h = canvas.clientHeight;
        if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
        }
        g.clearRect(0, 0, w, h);
        g.fillStyle = kind === "sprout" ? "#9ccbb3" : "#2d9669";
        const size = Math.min(w * 0.7, h * 0.8, 620);
        const cx = w * (n % 2 ? 0.28 : 0.72);
        mix = Math.min(1, mix + 0.009);
        time += 0.02;
        const ease = 1 - Math.pow(1 - mix, 3);
        dots.forEach(({ home, rx, ry }, i) => {
            const x = rx * w + (cx + home[0] * size - rx * w) * ease;
            const y = ry * h + (h / 2 + home[1] * size - ry * h) * ease;
            g.beginPath();
            g.arc(x + Math.sin(time + i) * 3, y + Math.cos(time + i) * 3, size / 140, 0, 7);
            g.fill();
        });
        if (visible && !calm) frame = requestAnimationFrame(draw);
    }

    new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        cancelAnimationFrame(frame);
        if (visible) draw();
        else if (!calm) mix = 0;
    }).observe(section);
});
