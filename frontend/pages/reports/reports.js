import { fetchReports } from "../../js/api.js";
import { createReportCard, showEmptyState } from "../../js/report-card.js";

function renderReports(reports) {
    const reportsContainer = document.getElementById("reports-container");
    const countLabel = document.getElementById("reports-count");
    if (!reportsContainer) return;

    reportsContainer.replaceChildren();
    const safeReports = Array.isArray(reports) ? reports : [];

    if (countLabel) {
        countLabel.textContent = `${safeReports.length} ${safeReports.length === 1 ? "report" : "reports"}`;
    }

    if (!safeReports.length) {
        showEmptyState(reportsContainer, "No reports yet. Your waste analysis reports will appear here.");
        return;
    }

    safeReports.forEach(report => reportsContainer.appendChild(createReportCard(report)));
}

export async function mount(_root, ctx) {
    const session = ctx.getSession();
    if (!session) return;

    try {
        const reports = await fetchReports(session.access_token);
        renderReports(reports);
    } catch (error) {
        console.error("Reports loading error:", error);
        showEmptyState(
            document.getElementById("reports-container"),
            "Unable to load reports. Make sure your backend is running."
        );
    }
}

export function unmount() {}
