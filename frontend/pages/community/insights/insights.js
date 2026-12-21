const COLORS = ["#22b88c", "#4aa3e0", "#f0cd6a", "#ef7d89", "#b08cf0", "#f29a5a"];
const iso = time => new Date(time).toISOString().slice(0, 10);

export async function mount(view, { api, esc }) {
    const $ = s => view.querySelector(s);
    const days = await api("/community/detections");
    const byDate = new Map(days.map(d => [d.date, d]));
    const state = { kind: "materials", range: 30, total: false, picked: null };
    const options = {
        kind: [["Materials", "materials"], ["Gases", "gases"]],
        range: [["7 days", 7], ["30 days", 30], ["90 days", 90], ["All", 0]],
        total: [["Daily", false], ["Running total", true]]
    };

    function draw() {
        for (const [key, list] of Object.entries(options)) {
            $(`#${key}`).innerHTML = list.map(([label, value], i) => `<button type="button" data-i="${i}" class="${state[key] === value ? "active" : ""}">${label}</button>`).join("");
            $(`#${key}`).querySelectorAll("button").forEach(b => b.addEventListener("click", () => {
                state[key] = list[b.dataset.i][1];
                if (key === "kind") state.picked = null;
                draw();
            }));
        }

        const today = Date.parse(iso(Date.now()));
        const start = state.range ? today - (state.range - 1) * 86400000 : Date.parse(days[0]?.date || iso(today));
        const x = [];
        for (let t = start; t <= today; t += 86400000) x.push(iso(t));

        const sum = {};
        x.forEach(d => Object.entries(byDate.get(d)?.[state.kind] || {}).forEach(([k, v]) => sum[k] = (sum[k] || 0) + v));
        const items = Object.entries(sum).sort((a, b) => b[1] - a[1]);
        state.picked ??= items.slice(0, 3).map(i => i[0]);
        const color = name => COLORS[state.picked.indexOf(name) % COLORS.length];

        $("#tiles").innerHTML = [["Total detections", items.reduce((n, i) => n + i[1], 0)], [`Different ${state.kind}`, items.length], ["Most detected", items[0]?.[0] || "None yet"]]
            .map(([label, value]) => `<div><b>${esc(value)}</b>${label}</div>`).join("");
        $("#title").textContent = `${state.kind === "gases" ? "Gases" : "Materials"} over time`;
        $("#note").textContent = state.kind === "gases" ? "Potential emissions estimated by AI, not sensor readings." : "";

        $("#items").innerHTML = items.map(([name, count], i) => `<label><input type="checkbox" data-n="${i}" ${state.picked.includes(name) ? "checked" : ""} ${state.picked.includes(name) ? `style="accent-color:${color(name)}"` : ""}>${esc(name)}<b>${count}</b></label>`).join("")
            || `<p class="c-muted">Nothing detected yet.</p>`;
        $("#items").querySelectorAll("input").forEach(box => box.addEventListener("change", () => {
            const name = items[box.dataset.n][0];
            state.picked = box.checked ? [...state.picked, name].slice(-6) : state.picked.filter(n => n !== name);
            draw();
        }));

        const series = state.picked.filter(n => sum[n]).map(name => {
            let run = 0;
            return { name, values: x.map(d => { const v = byDate.get(d)?.[state.kind][name] || 0; run += v; return state.total ? run : v; }) };
        });
        if (!series.length) {
            $("#chart").innerHTML = `<p class="empty-state">${items.length ? "Tick an item to plot it." : "Nothing detected in this period."}</p>`;
            return;
        }

        const max = Math.max(4, ...series.flatMap(s => s.values));
        const px = i => 36 + i * 650 / Math.max(1, x.length - 1);
        const py = v => 290 - v / max * 270;
        $("#chart").innerHTML = `<svg viewBox="0 0 700 320" role="img" aria-label="Detections over time">
            ${[0, .25, .5, .75, 1].map(f => `<line x1="36" x2="686" y1="${py(max * f)}" y2="${py(max * f)}" stroke="var(--border)"/><text x="0" y="${py(max * f) + 4}">${Math.round(max * f)}</text>`).join("")}
            <text x="36" y="314">${x[0]}</text><text x="686" y="314" text-anchor="end">${x.at(-1)}</text>
            ${series.map(s => `<path stroke="${color(s.name)}" d="M${s.values.map((v, i) => `${px(i)},${py(v)}`).join("L")}${x.length === 1 ? "h1" : ""}"/>`).join("")}
            </svg><div id="tip"></div>`;

        const svg = $("#chart svg"), tip = $("#tip");
        svg.addEventListener("pointermove", e => {
            const box = svg.getBoundingClientRect();
            const at = ((e.clientX - box.left) / box.width * 700 - 36) / 650 * (x.length - 1);
            const i = Math.max(0, Math.min(x.length - 1, Math.round(at)));
            tip.style.display = "block";
            tip.style.left = px(i) > 350 ? "8%" : "60%";
            tip.innerHTML = `<b>${x[i]}</b>${series.map(s => `<br><span style="color:${color(s.name)}">●</span> ${esc(s.name)}: ${s.values[i]}`).join("")}`;
        });
        svg.addEventListener("pointerleave", () => tip.style.display = "none");
    }

    draw();
}
