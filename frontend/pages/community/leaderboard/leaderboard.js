export async function mount(view, { api, esc, avatar }) {
    const [board, stats] = await Promise.all([api("/community/leaderboard?limit=100"), api("/community/stats/me")]);
    const mine = board.findIndex(e => e.user_id === stats.user_id);
    view.querySelector("#chase").textContent = mine === 0 ? "You are leading the board"
        : mine > 0 ? `You are ranked ${mine + 1}. Earn ${board[mine - 1].total_points - stats.total_points + 1} more points to move up`
        : "Complete a challenge to join the board";
    view.querySelector("#ranks").innerHTML = board.map((e, i) => `
        <div class="c-card" style="flex-direction:row;align-items:center;gap:14px;margin-bottom:8px;${i === mine ? "border-color:var(--green)" : ""}">
            <b style="width:28px">${i + 1}</b>${avatar(e)}
            <p><b style="color:var(--text)">${esc(e.username || "Eco member")}${i === mine ? " (you)" : ""}</b><br>${esc(e.challenges_completed)} challenges, ${esc(e.badges_earned)} badges</p>
            <b>${esc(e.total_points)} pts</b>
        </div>`).join("") || `<p class="c-muted">No one is on the board yet.</p>`;
}
