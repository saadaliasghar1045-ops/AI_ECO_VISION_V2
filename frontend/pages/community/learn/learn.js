export async function mount(view, { api, esc, avatar, openModal }) {
    const $ = s => view.querySelector(s);
    const [profile, lessons] = await Promise.all([
        api("/profile/me").catch(() => ({})),
        api("/community/knowledge/")
    ]);

    async function render() {
        const [challenges, mine, stats] = await Promise.all([
            api("/community/challenges"), api("/community/challenges/me"), api("/community/stats/me")
        ]);
        const progress = new Map(mine.map(m => [m.challenge_id, m.status]));
        const completed = mine.filter(m => m.status === "completed")
            .map(m => challenges.find(c => c.id === m.challenge_id) || { title: "Past challenge" });
        const badges = completed.filter(c => c.badge_name);

        $("#me").innerHTML = `
            <div class="c-row c-me">${avatar(profile)}
                <div><h3>${esc(profile.full_name || profile.username || "Eco member")}</h3><span class="c-muted">${esc(stats.total_points)} eco points</span></div>
                <div class="c-stat"><b>${esc(stats.badges_earned)}</b>Badges</div>
                <div class="c-stat"><b>${esc(stats.challenges_completed)}</b>Challenges done</div>
            </div>
            ${completed.length ? `
                <h2>Badges</h2><div class="c-row">${badges.map(c => `<div class="c-badge"><img src="../assets/icons/leaf.svg" alt="">${esc(c.badge_name)}</div>`).join("") || `<span class="c-muted">No badges yet.</span>`}</div>
                <h2>Completed challenges</h2><div class="c-row">${completed.map(c => `<span class="c-chip">✓ ${esc(c.title)}</span>`).join("")}</div>`
            : `<h2>Your first badge is waiting</h2><p class="c-muted">Take part in a challenge below, answer its questions and start earning points.</p>`}`;

        $("#challenges").innerHTML = challenges.map(c => {
            const done = progress.get(c.id) === "completed";
            return `<article class="c-card">
                <span class="c-chip">${esc(c.category)}, ${esc(c.difficulty)}, ${esc(c.points)} pts</span>
                <h3>${esc(c.title)}</h3><p>${esc(c.description)}</p>
                <button class="c-btn" data-challenge="${esc(c.id)}" ${done ? "disabled" : ""}>${done ? "Completed" : progress.has(c.id) ? "Continue" : "Start challenge"}</button>
            </article>`;
        }).join("") || `<p class="c-muted">No challenges are open right now.</p>`;

        view.querySelectorAll("[data-challenge]").forEach(button => button.addEventListener("click", () =>
            play(challenges.find(c => c.id === button.dataset.challenge), progress.has(button.dataset.challenge), button)));
    }

    async function play(challenge, started, button) {
        button.disabled = true;
        const base = `/community/challenges/${challenge.id}`;
        try {
            if (!started) await api(`${base}/start`, { method: "POST" });
            const questions = await api(`${base}/questions`);
            if (!questions?.length) throw new Error("This challenge has no questions yet.");
            const body = openModal(`<h2>${esc(challenge.title)}</h2><form>${questions.map((q, i) => `
                <fieldset data-question="${esc(q.question_id || q.id)}"><legend>${esc(q.question_text || q.question)}</legend>
                ${(q.options || []).map((o, n) => `<p><label><input type="radio" name="q${i}" value="${n}" required> ${esc(o?.text ?? o)}</label></p>`).join("")}
                </fieldset>`).join("")}<button class="c-btn">Submit answers</button><p role="alert"></p></form>`);
            const form = body.querySelector("form");
            form.addEventListener("submit", async event => {
                event.preventDefault();
                const submit = form.querySelector("button");
                submit.disabled = true;
                const answers = [...form.querySelectorAll("fieldset")].map(f => ({
                    question_id: f.dataset.question,
                    selected_option: Number(f.querySelector(":checked").value)
                }));
                try {
                    const result = await api(`${base}/submit`, {
                        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ answers })
                    });
                    const data = Array.isArray(result) ? result[0] : result;
                    openModal(`<h2>Answers submitted</h2>${Object.entries(data || {})
                        .filter(([k, v]) => typeof v !== "object" && !k.endsWith("id"))
                        .map(([k, v]) => `<p>${esc(k.replaceAll("_", " "))}: <b>${esc(v)}</b></p>`).join("")}`);
                    await render();
                } catch (error) {
                    form.querySelector("[role=alert]").textContent = error.message;
                    submit.disabled = false;
                }
            });
        } catch (error) {
            openModal(`<p>${esc(error.message)}</p>`);
        }
        await render();
    }

    async function read(id) {
        try {
            const lesson = await api(`/community/knowledge/${id}`);
            const { sections = [], key_facts = [], practical_tips = [] } = lesson.content || {};
            const list = (title, items) => items.length ? `<h2>${title}</h2><ul>${items.map(i => `<li>${esc(i)}</li>`).join("")}</ul>` : "";
            openModal(`<h2>${esc(lesson.title)}</h2><p>${esc(lesson.description)}</p>${sections.map(s => `<h3>${esc(s.heading)}</h3><p>${esc(s.body)}</p>`).join("")}${list("Key facts", key_facts)}${list("Try this", practical_tips)}`);
        } catch (error) {
            openModal(`<p>${esc(error.message)}</p>`);
        }
    }

    function showLessons(category) {
        $("#filters").innerHTML = ["All", ...new Set(lessons.map(l => l.category))]
            .map(c => `<button class="c-chip ${c === category ? "active" : ""}" data-category="${esc(c)}">${esc(c)}</button>`).join("");
        $("#lessons").innerHTML = lessons.filter(l => category === "All" || l.category === category).map(l => `
            <article class="c-card"><span class="c-chip">${esc(l.category)}</span><h3>${esc(l.title)}</h3><p>${esc(l.description)}</p>
            <button class="c-btn" data-lesson="${esc(l.id)}">Read, ${esc(l.read_time)} min</button></article>`).join("")
            || `<p class="c-muted">No lessons have been published yet.</p>`;
        view.querySelectorAll("[data-category]").forEach(b => b.addEventListener("click", () => showLessons(b.dataset.category)));
        view.querySelectorAll("[data-lesson]").forEach(b => b.addEventListener("click", () => read(b.dataset.lesson)));
    }

    showLessons("All");
    await render();
}
