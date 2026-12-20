export function countRecyclable(objects) {
    const list = Array.isArray(objects) ? objects : [];
    return {
        total: list.length,
        recyclable: list.filter(item => item.recyclable === true).length,
        notRecyclable: list.filter(item => item.recyclable === false).length
    };
}

export function createReportCard(report) {
    const card = document.createElement("article");
    card.className = "report-card";

    const heading = document.createElement("h3");
    heading.textContent = report.material_types?.length
        ? report.material_types.join(", ")
        : "Waste analysis";

    const description = document.createElement("p");
    description.textContent = `${report.detected_objects?.length || 0} objects detected`;

    const date = document.createElement("span");
    date.className = "report-date";
    date.textContent = report.created_at
        ? new Date(report.created_at).toLocaleString()
        : "Date unavailable";

    const { recyclable, total } = countRecyclable(report.detected_objects);
    card.append(heading, description);

    if (total) {
        const badges = document.createElement("div");
        badges.className = "report-badges";
        const badge = document.createElement("span");
        badge.className = "recycling-status is-recyclable";
        badge.textContent = `${recyclable}/${total} recyclable`;
        badges.appendChild(badge);
        card.appendChild(badges);
    }

    card.appendChild(date);
    return card;
}

export function showEmptyState(container, text) {
    if (!container) return;
    container.replaceChildren();
    const p = document.createElement("p");
    p.className = "empty-state";
    p.textContent = text;
    container.appendChild(p);
}
