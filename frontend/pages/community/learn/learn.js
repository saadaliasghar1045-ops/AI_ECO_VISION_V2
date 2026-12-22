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
            const body = openModal(`<h2>${esc(challenge.title)}</h2>
                <div class="q-progress"><span class="c-muted" data-count></span><div class="q-track"><i data-bar></i></div></div>
                <form class="q-form">${questions.map((q, i) => `
                    <fieldset class="q-step" data-question="${esc(q.question_id || q.id)}" hidden>
                        <legend>${esc(q.question_text || q.question)}</legend>
                        ${(q.options || []).map((o, n) => `<label class="q-option"><input type="radio" name="q${i}" value="${n}"><span>${esc(o?.text ?? o)}</span></label>`).join("")}
                    </fieldset>`).join("")}
                    <div class="q-nav">
                        <button type="button" class="c-chip" data-back>Back</button>
                        <button type="button" class="c-btn" data-next>Next</button>
                        <button type="submit" class="c-btn" data-submit>Submit answers</button>
                    </div>
                    <p role="alert"></p>
                </form>`);
            const form = body.querySelector("form");
            const steps = [...form.querySelectorAll(".q-step")];
            const back = form.querySelector("[data-back]");
            const next = form.querySelector("[data-next]");
            const submit = form.querySelector("[data-submit]");
            let current = 0;
            let timer;
            let byPointer = false;
            const answered = step => Boolean(step.querySelector(":checked"));

            function goTo(index) {
                clearTimeout(timer);
                current = Math.max(0, Math.min(index, steps.length - 1));
                const last = current === steps.length - 1;
                steps.forEach((step, i) => step.hidden = i !== current);
                body.querySelector("[data-count]").textContent = `Question ${current + 1} of ${steps.length}`;
                body.querySelector("[data-bar]").style.width = `${(current + 1) / steps.length * 100}%`;
                back.hidden = current === 0;
                next.hidden = last;
                submit.hidden = !last;
                next.disabled = submit.disabled = !answered(steps[current]);
            }

            // only a tap or click moves on by itself, so arrow keys can still change the choice
            form.addEventListener("pointerdown", () => byPointer = true);
            form.addEventListener("keydown", () => byPointer = false);
            form.addEventListener("change", () => {
                next.disabled = submit.disabled = !answered(steps[current]);
                clearTimeout(timer);
                if (byPointer && current < steps.length - 1) timer = setTimeout(() => goTo(current + 1), 300);
            });
            back.addEventListener("click", () => goTo(current - 1));
            next.addEventListener("click", () => goTo(current + 1));
            goTo(0);

            form.addEventListener("submit", async event => {
                event.preventDefault();
                // pressing Enter early only moves to the next question
                if (current < steps.length - 1) {
                    if (answered(steps[current])) goTo(current + 1);
                    return;
                }
                const missing = steps.findIndex(step => !answered(step));
                if (missing !== -1) return goTo(missing);
                submit.disabled = true;
                back.disabled = true;
                const answers = steps.map(f => ({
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
                    submit.disabled = back.disabled = false;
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
