import { fetchReports } from "../../js/api.js";
import { countRecyclable, createReportCard, showEmptyState } from "../../js/report-card.js";

function renderReportsPreview(reports) {
    const overviewReports = document.getElementById("overview-reports");
    if (!overviewReports) return;

    overviewReports.replaceChildren();
    const safeReports = Array.isArray(reports) ? reports : [];

    if (!safeReports.length) {
        showEmptyState(overviewReports, "No reports yet. Your waste analysis reports will appear here.");
        return;
    }

    safeReports.slice(0, 3).forEach(report => {
        overviewReports.appendChild(createReportCard(report));
    });
}

function renderRecyclabilityChart({ total, recyclable, notRecyclable }) {
    const container = document.getElementById("recyclability-chart");
    if (!container) return;
    container.replaceChildren();

    if (!total) {
        const empty = document.createElement("p");
        empty.className = "chart-empty";
        empty.textContent = "Recycling data will appear after your first analysis.";
        container.appendChild(empty);
        return;
    }

    const unknown = total - recyclable - notRecyclable;
    const yesEnd = (recyclable / total) * 100;
    const noEnd = yesEnd + (notRecyclable / total) * 100;

    const layout = document.createElement("div");
    layout.className = "donut-layout";

    const donut = document.createElement("div");
    donut.className = "donut";
    donut.style.setProperty("--yes-end", `${yesEnd}%`);
    donut.style.setProperty("--no-end", `${noEnd}%`);
    donut.setAttribute("role", "img");
    donut.setAttribute("aria-label", `${Math.round(yesEnd)}% of detected objects are recyclable`);

    const center = document.createElement("div");
    center.className = "donut-center";
    const percent = document.createElement("strong");
    percent.textContent = `${Math.round(yesEnd)}%`;
    const caption = document.createElement("span");
    caption.textContent = "recyclable";
    center.append(percent, caption);
    donut.appendChild(center);

    const legend = document.createElement("ul");
    legend.className = "donut-legend";
    [
        ["yes", "Recyclable", recyclable],
        ["no", "Not recyclable", notRecyclable],
        ["unknown", "Unknown", unknown]
    ].forEach(([type, label, value]) => {
        const item = document.createElement("li");
        const dot = document.createElement("span");
        dot.className = `dot ${type}`;
        const name = document.createElement("span");
        name.textContent = label;
        const count = document.createElement("b");
        count.textContent = value;
        item.append(dot, name, count);
        legend.appendChild(item);
    });

    layout.append(donut, legend);
    container.appendChild(layout);
}

function renderMaterialsChart(counts) {
    const container = document.getElementById("materials-chart");
    if (!container) return;
    container.replaceChildren();

    const entries = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 7);
    if (!entries.length) {
        const empty = document.createElement("p");
        empty.className = "chart-empty";
        empty.textContent = "Material statistics will appear after your first analysis.";
        container.appendChild(empty);
        return;
    }

    const max = Math.max(...entries.map(item => item[1]));
    entries.forEach(([name, count]) => {
        const row = document.createElement("div");
        row.className = "bar-row";
        const label = document.createElement("span");
        label.className = "bar-label";
        label.textContent = name;
        label.title = name;
        const track = document.createElement("div");
        track.className = "bar-track";
        const fill = document.createElement("span");
        fill.className = "bar-fill";
        fill.style.width = `${Math.max(8, (count / max) * 100)}%`;
        track.appendChild(fill);
        const value = document.createElement("strong");
        value.className = "bar-value";
        value.textContent = count;
        row.append(label, track, value);
        container.appendChild(row);
    });
}

function renderActivityChart(reports) {
    const container = document.getElementById("activity-chart");
    if (!container) return;
    container.replaceChildren();

    const days = [];
    for (let i = 6; i >= 0; i--) {
        const date = new Date();
        date.setHours(0, 0, 0, 0);
        date.setDate(date.getDate() - i);
        days.push({ date, count: 0, label: date.toLocaleDateString("en", { weekday: "short" }) });
    }

    reports.forEach(report => {
        if (!report.created_at) return;
        const date = new Date(report.created_at);
        const day = days.find(item => item.date.toDateString() === date.toDateString());
        if (day) day.count++;
    });

    const max = Math.max(1, ...days.map(day => day.count));
    days.forEach((day, index) => {
        const column = document.createElement("div");
        column.className = "activity-column";
        column.classList.toggle("is-today", index === days.length - 1);
        column.title = `${day.label}: ${day.count} ${day.count === 1 ? "analysis" : "analyses"}`;
        const count = document.createElement("strong");
        count.textContent = day.count;
        const track = document.createElement("div");
        track.className = "activity-bar-track";
        const bar = document.createElement("span");
        bar.className = "activity-bar";
        bar.style.height = `${Math.max(day.count ? 12 : 3, (day.count / max) * 100)}%`;
        track.appendChild(bar);
        const label = document.createElement("small");
        label.textContent = day.label;
        column.append(count, track, label);
        container.appendChild(column);
    });
}

function updateOverview(reports) {
    const total = reports.length;
    const materialCounts = new Map();
    const uniqueMaterials = new Set();
    const recycling = { total: 0, recyclable: 0, notRecyclable: 0 };

    reports.forEach(report => {
        const counts = countRecyclable(report.detected_objects);
        recycling.total += counts.total;
        recycling.recyclable += counts.recyclable;
        recycling.notRecyclable += counts.notRecyclable;

        (report.material_types || []).forEach(material => {
            const name = String(material);
            uniqueMaterials.add(name);
            materialCounts.set(name, (materialCounts.get(name) || 0) + 1);
        });
    });

    const totalEl = document.getElementById("total-analyses");
    const materialsEl = document.getElementById("materials-count");
    const activityEl = document.getElementById("recent-activity");
    const rateEl = document.getElementById("recycling-rate");

    if (totalEl) totalEl.textContent = total;
    if (materialsEl) materialsEl.textContent = uniqueMaterials.size;
    if (activityEl) {
        activityEl.textContent = reports[0]?.created_at
            ? new Date(reports[0].created_at).toLocaleDateString()
            : "None";
    }
    if (rateEl) {
        const rate = recycling.total ? Math.round((recycling.recyclable / recycling.total) * 100) : 0;
        rateEl.textContent = `${rate}%`;
    }

    renderMaterialsChart(materialCounts);
    renderActivityChart(reports);
    renderRecyclabilityChart(recycling);
}

export async function mount(_root, ctx) {
    const session = ctx.getSession();
    if (!session) return;

    try {
        const reports = await fetchReports(session.access_token);
        renderReportsPreview(reports);
        updateOverview(reports);
    } catch (error) {
        console.error("Reports loading error:", error);
        showEmptyState(
            document.getElementById("overview-reports"),
            "Unable to load reports. Make sure your backend is running."
        );
    }
}

export function unmount() {}
