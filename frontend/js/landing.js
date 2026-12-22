const canvas = document.getElementById("field");
const ctx = canvas.getContext("2d");
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const colors = ["#23865a", "#55b889", "#176b45", "#9ccbb3", "#8a8f94"];
const pointer = { x: -999, y: -999 };
let pieces = [];
let width, height;

// scattered pieces settle into a large leaf
function leafPoint() {
    const t = Math.random();
    const half = Math.sin(Math.PI * t) * 0.34;
    const side = (Math.random() * 2 - 1) * half;
    const size = Math.min(width, height) * (width < 760 ? 0.8 : 1.05);
    const along = (t - 0.5) * size;
    const across = side * size;
    const cx = width * (width < 760 ? 0.68 : 0.7);
    const cy = height * (width < 760 ? 0.3 : 0.48);
    return {
        x: cx + (along + across) * 0.707,
        y: cy + (-along + across) * 0.707,
        vein: Math.abs(side) < 0.012
    };
}

function build() {
    const ratio = window.devicePixelRatio || 1;
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);

    pieces = Array.from({ length: width < 760 ? 350 : 900 }, (_, i) => {
        const home = leafPoint();
        return {
            home,
            x: still ? home.x : Math.random() * width,
            y: still ? home.y : Math.random() * height,
            size: 4 + Math.random() * 9,
            angle: Math.random() * Math.PI,
            shape: i % 3,
            color: colors[i % colors.length],
            speed: 0.008 + Math.random() * 0.025
        };
    });
}

function draw() {
    ctx.clearRect(0, 0, width, height);
    for (const p of pieces) {
        const dx = p.x - pointer.x;
        const dy = p.y - pointer.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 110 && dist > 0) {
            p.x += (dx / dist) * (110 - dist) * 0.12;
            p.y += (dy / dist) * (110 - dist) * 0.12;
        }
        p.x += (p.home.x - p.x) * p.speed;
        p.y += (p.home.y - p.y) * p.speed;

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.fillStyle = p.color;
        ctx.globalAlpha = p.home.vein ? 0.15 : 0.85;
        ctx.beginPath();
        if (p.shape === 0) ctx.arc(0, 0, p.size / 2, 0, Math.PI * 2);
        else if (p.shape === 1) ctx.rect(-p.size / 2, -p.size / 4, p.size * 1.3, p.size / 2);
        else {
            ctx.moveTo(0, -p.size / 1.5);
            ctx.lineTo(p.size / 1.5, p.size / 2);
            ctx.lineTo(-p.size / 1.5, p.size / 2);
        }
        ctx.fill();
        ctx.restore();
    }
    if (!still) requestAnimationFrame(draw);
}

const hero = canvas.parentElement;
hero.addEventListener("pointermove", (e) => {
    const box = canvas.getBoundingClientRect();
    pointer.x = e.clientX - box.left;
    pointer.y = e.clientY - box.top;
});
hero.addEventListener("pointerleave", () => {
    pointer.x = pointer.y = -999;
});

let lastWidth = window.innerWidth;
window.addEventListener("resize", () => {
    // ignore height-only changes from mobile address bars
    if (window.innerWidth === lastWidth) return;
    lastWidth = window.innerWidth;
    build();
    if (still) draw();
});

document.getElementById("theme-toggle").addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    localStorage.setItem("ecovision-theme", next);
});

build();
draw();

// material strip, listed twice so the loop has no gap
const materials = ["PET plastic", "Cardboard", "Aluminium", "Glass", "Paper", "E-waste", "Organic waste"];
document.querySelector(".ticker p").innerHTML = materials.concat(materials)
    .map((name) => `<span>${name}</span>`).join("");

const samples = {
    bottle: ["PET plastic", "Generally recyclable", "Empty it, rinse it and keep it dry before handing it over."],
    can: ["Aluminium", "Widely recyclable", "Rinse it. Crushing it saves space until collection."],
    box: ["Cardboard", "Recyclable when clean and dry", "Flatten it and keep greasy parts out."],
    battery: ["Battery", "Needs careful handling", "Keep it out of the normal bin and take it to an e-waste collection point."]
};
const result = document.querySelector(".result");

document.querySelectorAll(".picks button").forEach((button) => {
    button.addEventListener("click", () => {
        document.querySelectorAll(".picks button").forEach((b) => b.setAttribute("aria-pressed", b === button));
        const [material, state, tip] = samples[button.dataset.item];
        document.getElementById("r-material").textContent = material;
        document.getElementById("r-state").textContent = state;
        document.getElementById("r-tip").textContent = tip;
        result.classList.remove("swap");
        void result.offsetWidth; // restart the animation
        result.classList.add("swap");
    });
});


// wake the backend as soon as the page opens; the reply is not needed
fetch("https://aiecovision-production.up.railway.app/", { mode: "no-cors", cache: "no-store" })
    .catch(() => {});
