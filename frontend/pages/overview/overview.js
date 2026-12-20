
import { fetchReports } from "../../js/api.js";

let activePeriod = "30";
let cachedReports = [];
let pageRoot = null;
let pageContext = null;
let periodHandler = null;

const $ = (root, selector) => root?.querySelector(selector) || null;
const list = value => Array.isArray(value) ? value : [];
const text = value => typeof value === "string" ? value.trim() : "";
const normalise = value => text(value).toLowerCase().replace(/\s+/g, " ");

function makeElement(tag, className, content) {
    const element = document.createElement(tag);

    if (className) element.className = className;

    if (content !== undefined && content !== null) {
        element.textContent = String(content);
    }

    return element;
}

function getReportDate(report) {
    if (!report?.created_at) return null;

    const date = new Date(report.created_at);

    return Number.isNaN(date.getTime()) ? null : date;
}

function getDetectedObjects(reports) {
    return reports.flatMap(report =>
        list(report.detected_objects)
            .filter(object =>
                object &&
                typeof object === "object" &&
                !Array.isArray(object)
            )
            .map(object => ({ object, report }))
    );
}

function getHazardState(object) {
    const value = object?.hazard_assessment?.is_potentially_hazardous;

    if (value === true) return "flagged";
    if (value === false) return "not-flagged";

    return "unassessed";
}

function getSeverity(object) {
    const raw = normalise(object?.hazard_assessment?.hazard_level);

    if (/critical|severe|very high/.test(raw)) return "Critical / severe";
    if (/high/.test(raw)) return "High";
    if (/moderate|medium/.test(raw)) return "Moderate";
    if (/low|minor/.test(raw)) return "Low";

    return "Not specified";
}

function getHazardNotes(object) {
    const hazard = object?.hazard_assessment || {};

    return text(
        hazard.hazard_notes ||
        hazard.assessment ||
        hazard.description
    ) || text(object.notes) || "No assessment notes were supplied.";
}

function getObjectName(object) {
    return text(object.object_name) || "Unspecified object";
}

function getMaterialName(object) {
    return text(object.material) || "Material not specified";
}

function renderEmpty(container, message) {
    if (!container) return;

    container.replaceChildren(
        makeElement("p", "environment-empty", message)
    );
}

function setValue(root, selector, value) {
    const target = $(root, selector);

    if (target) target.textContent = String(value);
}

/* =========================================
   KPI INDICATORS
========================================= */

function renderKpis(root, reports, objects, substances) {
    const recyclable = objects.filter(
        ({ object }) => object.recyclable === true
    ).length;

    const nonRecyclable = objects.filter(
        ({ object }) => object.recyclable === false
    ).length;

    const assessed = recyclable + nonRecyclable;

    const flagged = objects.filter(
        ({ object }) => getHazardState(object) === "flagged"
    ).length;

    const recoveryShare = assessed
        ? Math.round((recyclable / assessed) * 100)
        : null;

    setValue(
        root,
        "#env-objects-assessed",
        objects.length.toLocaleString()
    );

    setValue(
        root,
        "#env-objects-context",
        `${reports.length} analysed ${reports.length === 1 ? "report" : "reports"} in this period`
    );

    setValue(
        root,
        "#env-recovery-rate",
        recoveryShare === null ? "—" : `${recoveryShare}%`
    );

    setValue(
        root,
        "#env-recovery-context",
        assessed
            ? `${recyclable} recyclable · ${nonRecyclable} not recyclable · ${objects.length - assessed} unclassified`
            : "No recyclability classifications available"
    );

    setValue(root, "#env-hazard-count", flagged.toLocaleString());

    setValue(
        root,
        "#env-hazard-context",
        `${objects.filter(({ object }) => getHazardState(object) === "unassessed").length} objects lack a hazard assessment`
    );

    setValue(
        root,
        "#env-substance-count",
        substances.length.toLocaleString()
    );

    setValue(
        root,
        "#env-substance-context",
        "Distinct names or formulas in saved assessments"
    );
}

/* =========================================
   MATERIAL STREAM DISTRIBUTION
========================================= */

function renderMaterialChart(root, objects) {
    const container = $(root, "#env-material-chart");

    if (!container) return;

    const counts = new Map();

    objects.forEach(({ object }) => {
        const material = getMaterialName(object);

        counts.set(
            material,
            (counts.get(material) || 0) + 1
        );
    });

    const entries = [...counts.entries()]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, 9);

    container.replaceChildren();

    if (!entries.length) {
        return renderEmpty(
            container,
            "No object-level material data is available for this period."
        );
    }

    const max = Math.max(...entries.map(([, count]) => count));

    entries.forEach(([name, count]) => {
        const row = makeElement("div", "environment-bar-row");

        const label = makeElement("span", "environment-bar-label", name);
        label.title = name;

        const track = makeElement("div", "environment-bar-track");
        const fill = makeElement("span", "environment-bar-fill");

        fill.style.width = `${(count / max) * 100}%`;
        track.appendChild(fill);

        const value = makeElement("strong", "environment-bar-value", count);

        row.append(label, track, value);
        container.appendChild(row);
    });
}

/* =========================================
   RECYCLABILITY CLASSIFICATION
========================================= */

function renderRecoveryChart(root, objects) {
    const container = $(root, "#env-recovery-chart");

    if (!container) return;

    container.replaceChildren();

    const recyclable = objects.filter(
        ({ object }) => object.recyclable === true
    ).length;

    const nonRecyclable = objects.filter(
        ({ object }) => object.recyclable === false
    ).length;

    const unknown = objects.length - recyclable - nonRecyclable;
    const assessed = recyclable + nonRecyclable;

    if (!objects.length) {
        return renderEmpty(
            container,
            "No detected objects are available for this period."
        );
    }

    const layout = makeElement("div", "recovery-layout");
    const ring = makeElement("div", "recovery-ring");

    const yes = recyclable / objects.length * 100;
    const no = (recyclable + nonRecyclable) / objects.length * 100;

    ring.style.background = `
        conic-gradient(
            var(--env-green) 0 ${yes}%,
            var(--env-coral) ${yes}% ${no}%,
            var(--env-unclassified) ${no}% 100%
        )
    `;

    ring.setAttribute("role", "img");

    ring.setAttribute(
        "aria-label",
        `${recyclable} recyclable, ${nonRecyclable} not recyclable, ${unknown} unclassified objects`
    );

    const center = makeElement("div", "recovery-ring-center");

    center.append(
        makeElement(
            "strong",
            "",
            assessed ? `${Math.round(recyclable / assessed * 100)}%` : "—"
        )
    );

    center.append(makeElement("span", "", "of assessed"));
    ring.appendChild(center);

    const legend = makeElement("ul", "recovery-legend");

    [
        ["recyclable", "Classified recyclable", recyclable],
        ["not-recyclable", "Not recyclable", nonRecyclable],
        ["unclassified", "Not classified", unknown]
    ].forEach(([kind, label, count]) => {
        const item = makeElement("li", "");

        item.append(makeElement("span", `legend-swatch ${kind}`));
        item.append(makeElement("span", "legend-label", label));
        item.append(makeElement("strong", "legend-count", count));

        legend.appendChild(item);
    });

    layout.append(ring, legend);
    container.appendChild(layout);
}

/* =========================================
   HAZARD SEVERITY DISTRIBUTION
========================================= */

function renderSeverityChart(root, flaggedObjects) {
    const container = $(root, "#env-severity-chart");

    if (!container) return;

    container.replaceChildren();

    const order = [
        "Critical / severe",
        "High",
        "Moderate",
        "Low",
        "Not specified"
    ];

    const counts = new Map(order.map(label => [label, 0]));

    flaggedObjects.forEach(({ object }) => {
        const severity = getSeverity(object);

        counts.set(
            severity,
            (counts.get(severity) || 0) + 1
        );
    });

    const max = Math.max(1, ...counts.values());
    const entries = order.filter(label => counts.get(label) > 0);

    if (!entries.length) {
        return renderEmpty(
            container,
            "No objects have been flagged as potentially hazardous in this period."
        );
    }

    entries.forEach(label => {
        const count = counts.get(label);

        const row = makeElement(
            "div",
            `severity-row severity-${label.toLowerCase().replace(/[^a-z]+/g, "-")}`
        );

        const name = makeElement("span", "severity-label", label);
        const track = makeElement("div", "severity-track");
        const fill = makeElement("span", "severity-fill");

        fill.style.width = `${count / max * 100}%`;
        track.appendChild(fill);

        row.append(
            name,
            track,
            makeElement("strong", "severity-value", count)
        );

        container.appendChild(row);
    });
}

/* =========================================
   HAZARD TREND
   Follows the selected reporting period
========================================= */

function renderHazardTrend(root, reports) {
    const container = $(root, "#env-hazard-trend");

    if (!container) return;

    container.replaceChildren();

    const validDates = reports
        .map(getReportDate)
        .filter(Boolean)
        .map(date => {
            const normalized = new Date(date);
            normalized.setHours(0, 0, 0, 0);
            return normalized;
        });

    if (!validDates.length) {
        return renderEmpty(
            container,
            "No dated hazard records are available for this period."
        );
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    let startDate;

    if (activePeriod === "all") {
        startDate = new Date(
            Math.min(...validDates.map(date => date.getTime()))
        );
    } else {
        startDate = new Date(today);
        startDate.setDate(
            startDate.getDate() - Number(activePeriod) + 1
        );
    }

    const days = [];

    for (
        let date = new Date(startDate);
        date <= today;
        date.setDate(date.getDate() + 1)
    ) {
        days.push({
            date: new Date(date),
            key: date.toDateString(),
            count: 0
        });
    }

    const index = new Map(days.map(day => [day.key, day]));

    reports.forEach(report => {
        const date = getReportDate(report);

        if (!date) return;

        const dayDate = new Date(
            date.getFullYear(),
            date.getMonth(),
            date.getDate()
        );

        const day = index.get(dayDate.toDateString());

        if (!day) return;

        day.count += list(report.detected_objects).filter(
            object => getHazardState(object) === "flagged"
        ).length;
    });

    const max = Math.max(1, ...days.map(day => day.count));

    const plot = makeElement("div", "trend-plot");
    const grid = makeElement("div", "trend-grid-lines");

    ["", "", "", ""].forEach(() => {
        grid.appendChild(makeElement("span", ""));
    });

    const bars = makeElement("div", "trend-bars");

    const labelInterval = Math.max(1, Math.ceil(days.length / 6));

    days.forEach((day, position) => {
        const slot = makeElement("div", "trend-slot");
        const bar = makeElement("span", "trend-bar");

        if (day.count > 0) {
            bar.style.height = `${Math.max(4, day.count / max * 100)}%`;
        } else {
            bar.style.height = "0";
        }

        slot.title = `${day.date.toLocaleDateString()}: ${day.count} flagged objects`;
        slot.appendChild(bar);

        if (
            position % labelInterval === 0 ||
            position === days.length - 1
        ) {
            slot.appendChild(
                makeElement(
                    "small",
                    "trend-date",
                    day.date.toLocaleDateString("en", {
                        day: "numeric",
                        month: "short"
                    })
                )
            );
        }

        bars.appendChild(slot);
    });

    plot.append(grid, bars);
    container.append(plot);

    const total = days.reduce((sum, day) => sum + day.count, 0);

    const periodLabel = activePeriod === "all"
        ? "all recorded days"
        : `the last ${activePeriod} days`;

    container.appendChild(
        makeElement(
            "div",
            "trend-footnote",
            `${total} flagged object detections across ${periodLabel}`
        )
    );
}

/* =========================================
   PRIORITY REVIEW REGISTER
========================================= */

function renderRiskRegister(root, flaggedObjects) {
    const container = $(root, "#env-risk-register");

    if (!container) return;

    container.replaceChildren();

    setValue(
        root,
        "#env-risk-register-count",
        `${flaggedObjects.length} ${flaggedObjects.length === 1 ? "record" : "records"}`
    );

    const ordered = [...flaggedObjects]
        .sort((a, b) => {
            const rank = {
                "Critical / severe": 0,
                High: 1,
                Moderate: 2,
                Low: 3,
                "Not specified": 4
            };

            return rank[getSeverity(a.object)] - rank[getSeverity(b.object)];
        })
        .slice(0, 8);

    if (!ordered.length) {
        return renderEmpty(
            container,
            "No potentially hazardous objects were flagged in the selected period."
        );
    }

    ordered.forEach(({ object, report }) => {
        const row = makeElement("article", "risk-register-row");
        const main = makeElement("div", "risk-register-main");

        main.append(
            makeElement("strong", "risk-object-name", getObjectName(object))
        );

        main.append(
            makeElement("span", "risk-object-material", getMaterialName(object))
        );

        const severity = getSeverity(object);

        const badge = makeElement(
            "span",
            `risk-severity severity-badge-${severity.toLowerCase().replace(/[^a-z]+/g, "-")}`,
            severity
        );

        const notes = makeElement("p", "risk-notes", getHazardNotes(object));
        const date = getReportDate(report);

        const meta = makeElement(
            "span",
            "risk-date",
            date ? date.toLocaleDateString() : "Date unavailable"
        );

        row.append(main, badge, notes, meta);
        container.appendChild(row);
    });
}

/* =========================================
   SUBSTANCE INVENTORY
========================================= */

function collectSubstances(objects) {
    const records = new Map();

    objects.forEach(({ object }) => {
        const candidates = [
            ...list(object.environmental_profile?.identified_substances),
            ...list(object.chemical_composition?.components)
        ];

        const seen = new Set();

        candidates.forEach(item => {
            if (!item || typeof item !== "object") return;

            const name = text(item.name) || text(item.substance) || "";
            const formula = text(item.formula || item.chemical_formula);
            const display = name || formula;

            if (!display) return;

            const key = normalise(`${name}|${formula}`);

            if (seen.has(key)) return;

            seen.add(key);

            if (!records.has(key)) {
                records.set(key, {
                    name: display,
                    formula,
                    category: text(item.category) || text(item.source) || "Not specified",
                    effects: Array.isArray(item.environmental_effects)
                        ? item.environmental_effects.join("; ")
                        : text(item.environmental_effects) ||
                          text(item.description) ||
                          "Not specified in assessment",
                    objectNames: new Set(),
                    occurrences: 0
                });
            }

            const record = records.get(key);

            record.occurrences++;
            record.objectNames.add(getObjectName(object));

            if (record.category === "Not specified" && item.category) {
                record.category = text(item.category);
            }

            if (
                record.effects === "Not specified in assessment" &&
                item.environmental_effects
            ) {
                record.effects = Array.isArray(item.environmental_effects)
                    ? item.environmental_effects.join("; ")
                    : text(item.environmental_effects);
            }
        });
    });

    return [...records.values()].sort(
        (a, b) =>
            b.occurrences - a.occurrences ||
            a.name.localeCompare(b.name)
    );
}

function renderSubstanceRegister(root, substances) {
    const container = $(root, "#env-substance-register");

    if (!container) return;

    container.replaceChildren();

    if (!substances.length) {
        return renderEmpty(
            container,
            "No substance-level composition records were returned for this period."
        );
    }

    const chart = makeElement("div", "substance-bar-chart");

    const max = Math.max(
        1,
        ...substances.map(item => item.occurrences)
    );

    substances.forEach(item => {
        const row = makeElement("div", "substance-bar-row");

        const label = makeElement(
            "span",
            "substance-bar-label",
            item.name
        );

        label.title = item.formula
            ? `${item.name} (${item.formula})`
            : item.name;

        const track = makeElement("div", "substance-bar-track");
        const fill = makeElement("span", "substance-bar-fill");

        fill.style.width = `${item.occurrences / max * 100}%`;

        track.appendChild(fill);

        const count = makeElement(
            "strong",
            "substance-bar-count",
            item.occurrences
        );

        count.title = `${item.occurrences} objects reporting this substance`;

        row.append(label, track, count);
        chart.appendChild(row);
    });

    container.appendChild(chart);
}


/* =========================================
   PERIOD FILTERING
========================================= */

function getPeriodReports(allReports) {
    if (activePeriod === "all") return allReports;

    const cutoff = new Date();

    cutoff.setHours(0, 0, 0, 0);
    cutoff.setDate(cutoff.getDate() - Number(activePeriod) + 1);

    return allReports.filter(report => {
        const date = getReportDate(report);

        return date && date >= cutoff;
    });
}

function updatePeriodButtons(root) {
    root.querySelectorAll("[data-period]").forEach(button => {
        const active = button.dataset.period === activePeriod;

        button.classList.toggle("is-active", active);
        button.setAttribute("aria-pressed", String(active));
    });
}

/* =========================================
   DASHBOARD UPDATE
========================================= */

function renderDashboard(root, allReports) {
    updatePeriodButtons(root);

    const reports = getPeriodReports(allReports);
    const objects = getDetectedObjects(reports);

    const flagged = objects.filter(
        ({ object }) => getHazardState(object) === "flagged"
    );

    const substances = collectSubstances(objects);

    renderKpis(root, reports, objects, substances);
    renderMaterialChart(root, objects);
    renderRecoveryChart(root, objects);
    renderSeverityChart(root, flagged);
    renderHazardTrend(root, reports);
    renderRiskRegister(root, flagged);
    renderSubstanceRegister(root, substances);
}

/* =========================================
   DATA LOADING
========================================= */

async function loadDashboard(root, ctx) {
    const session = ctx?.getSession?.();

    if (!session?.access_token) {
        cachedReports = [];

        updatePeriodButtons(root);

        renderEmpty(
            $(root, "#env-material-chart"),
            "Sign in to view your environmental records."
        );

        return;
    }

    try {
        const response = await fetchReports(session.access_token);

        cachedReports = list(response).filter(
            report => report && typeof report === "object"
        );

        renderDashboard(root, cachedReports);
    } catch (error) {
        console.error("Environmental dashboard loading error:", error);

        [
            "#env-material-chart",
            "#env-recovery-chart",
            "#env-severity-chart",
            "#env-hazard-trend",
            "#env-risk-register",
            "#env-substance-register"
        ].forEach(selector => {
            renderEmpty(
                $(root, selector),
                "Environmental records could not be loaded. Check the API connection and try again."
            );
        });
    }
}

/* =========================================
   PAGE LIFECYCLE
========================================= */

export async function mount(root, ctx) {
    pageRoot = root;
    pageContext = ctx;
    activePeriod = "30";
    cachedReports = [];

    updatePeriodButtons(root);

    periodHandler = event => {
        const target = event.target;

        if (!(target instanceof Element)) return;

        const button = target.closest("[data-period]");

        if (!button || !pageRoot) return;

        const selectedPeriod = button.dataset.period;

        if (!["30", "90", "all"].includes(selectedPeriod)) return;

        activePeriod = selectedPeriod;

        renderDashboard(pageRoot, cachedReports);
    };

    root.addEventListener("click", periodHandler);

    await loadDashboard(root, ctx);
}

export function unmount() {
    if (pageRoot && periodHandler) {
        pageRoot.removeEventListener("click", periodHandler);
    }

    pageRoot = null;
    pageContext = null;
    periodHandler = null;
    cachedReports = [];
}
