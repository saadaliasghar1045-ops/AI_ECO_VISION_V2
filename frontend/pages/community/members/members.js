export async function mount(view, { api, esc, avatar, openModal }) {
    const $ = s => view.querySelector(s);
    const members = await api("/community/members");
    const nameOf = m => m.full_name || m.username || "Eco member";

    function open(m) {
        const badges = m.badges || [], completed = m.completed || [];
        openModal(`<div class="m-pop">${avatar(m)}<h2>${esc(nameOf(m))}</h2>
            ${m.username ? `<span class="c-muted">@${esc(m.username)}</span>` : ""}
            <p>${esc(m.bio || "No bio yet.")}</p>
            <div class="m-stats"><div><b>${esc(m.badges_earned ?? 0)}</b>Badges</div><div><b>${esc(m.challenges_completed ?? 0)}</b>Challenges done</div></div>
            <div class="m-badges">${badges.map(t => `<div><img src="../assets/icons/leaf.svg" alt="">${esc(t)}</div>`).join("")}</div>
            <div class="c-row">${completed.map(t => `<span class="c-chip">✓ ${esc(t)}</span>`).join("")}</div></div>`);
    }

    function render(query = "") {
        const shown = members.filter(m => `${m.full_name || ""} ${m.username || ""}`.toLowerCase().includes(query.toLowerCase()));
        $("#count").textContent = `Members (${shown.length})`;
        $("#members").innerHTML = shown.map(m => `
            <button type="button" class="m-person" data-id="${esc(m.id)}">${avatar(m)}<span>${esc(nameOf(m))}</span></button>`).join("")
            || `<p class="c-muted">No members found.</p>`;
        view.querySelectorAll("[data-id]").forEach(b => b.addEventListener("click", () => open(members.find(m => m.id === b.dataset.id))));
    }

    $("#search").addEventListener("input", e => render(e.target.value));
    render();
}
