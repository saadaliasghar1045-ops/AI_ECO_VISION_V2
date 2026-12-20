
import { fetchReports } from "../../js/api.js";
import { createReportCard, showEmptyState } from "../../js/report-card.js";

let cachedReports = [];

let searchInput = null;
let clearSearchButton = null;
let dateFilter = null;
let materialFilter = null;
let resetFiltersButton = null;

const $ = (root, selector) => root?.querySelector(selector) || null;

function normalise(value) {
    return String(value ?? "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9\s.-]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}

function getReportMaterials(report) {
    const materials = new Set();

    const addMaterial = value => {
        if (typeof value === "string" && value.trim()) {
            materials.add(value.trim());
            return;
        }

        if (!value || typeof value !== "object") return;

        const material =
            value.material ||
            value.material_type ||
            value.materialType ||
            value.name ||
            value.type;

        if (typeof material === "string" && material.trim()) {
            materials.add(material.trim());
        }
    };

    const materialTypes = report?.material_types;

    if (Array.isArray(materialTypes)) {
        materialTypes.forEach(addMaterial);
    } else if (materialTypes) {
        addMaterial(materialTypes);
    }

    const detectedObjects = report?.detected_objects;

    if (Array.isArray(detectedObjects)) {
        detectedObjects.forEach(addMaterial);
    }

    return [...materials];
}

/* =========================================
   SEARCH CONTENT EXTRACTION
========================================= */

const EXCLUDED_SEARCH_KEYS = new Set([
    "id",
    "user_id",
    "waste_report_id",
    "image_path",
    "image_url",
    "avatar_url",
    "avatar_path",
    "storage_path",
    "created_at",
    "updated_at",
    "provider_used"
]);

function collectSearchableText(value, key = "", output = []) {
    if (value === null || value === undefined) return output;

    if (EXCLUDED_SEARCH_KEYS.has(key.toLowerCase())) {
        return output;
    }

    if (typeof value === "string" || typeof value === "number") {
        const text = String(value).trim();

        if (text) output.push(text);

        return output;
    }

    if (Array.isArray(value)) {
        value.forEach(item => {
            collectSearchableText(item, "", output);
        });

        return output;
    }

    if (typeof value === "object") {
        Object.entries(value).forEach(([childKey, childValue]) => {
            collectSearchableText(childValue, childKey, output);
        });
    }

    return output;
}

function getReportSearchText(report) {
    return normalise(
        collectSearchableText(report).join(" ")
    );
}

/* =========================================
   SEARCH MATCHING
========================================= */

function getLevenshteinDistance(a, b) {
    if (a === b) return 0;

    if (!a.length) return b.length;
    if (!b.length) return a.length;

    if (Math.abs(a.length - b.length) > 1) {
        return 2;
    }

    let previous = Array.from(
        { length: b.length + 1 },
        (_, index) => index
    );

    for (let i = 1; i <= a.length; i++) {
        const current = [i];

        for (let j = 1; j <= b.length; j++) {
            const cost = a[i - 1] === b[j - 1] ? 0 : 1;

            current[j] = Math.min(
                current[j - 1] + 1,
                previous[j] + 1,
                previous[j - 1] + cost
            );
        }

        previous = current;
    }

    return previous[b.length];
}

function keywordMatches(keyword, searchableText) {
    if (searchableText.includes(keyword)) {
        return true;
    }

    const words = searchableText.split(" ");

    return words.some(word => {
        if (!word) return false;

        // Allow partial word matches.
        if (word.startsWith(keyword) || keyword.startsWith(word)) {
            return true;
        }

        // Allow one-character spelling mistakes in longer words.
        if (keyword.length >= 5 && word.length >= 5) {
            return getLevenshteinDistance(keyword, word) <= 1;
        }

        return false;
    });
}

function matchesSearch(report, query) {
    if (!query) return true;

    const searchableText = getReportSearchText(report);
    const keywords = normalise(query).split(" ").filter(Boolean);

    if (!searchableText) return false;

    // Every keyword must match somewhere in the report.
    return keywords.every(keyword =>
        keywordMatches(keyword, searchableText)
    );
}

/* =========================================
   MATERIAL FILTER
========================================= */

function populateMaterialFilter(reports) {
    if (!materialFilter) return;

    const selectedValue = materialFilter.value;
    const materials = new Map();

    reports.forEach(report => {
        getReportMaterials(report).forEach(material => {
            const normalisedMaterial = normalise(material);

            if (normalisedMaterial && !materials.has(normalisedMaterial)) {
                materials.set(normalisedMaterial, material);
            }
        });
    });

    materialFilter.replaceChildren();

    const allOption = document.createElement("option");
    allOption.value = "all";
    allOption.textContent = "All materials";

    materialFilter.appendChild(allOption);

    [...materials.entries()]
        .sort((a, b) => a[1].localeCompare(b[1]))
        .forEach(([normalisedMaterial, material]) => {
            const option = document.createElement("option");

            option.value = normalisedMaterial;
            option.textContent = material;

            materialFilter.appendChild(option);
        });

    const selectedOptionExists = [...materialFilter.options].some(
        option => option.value === selectedValue
    );

    materialFilter.value = selectedOptionExists ? selectedValue : "all";
}

function matchesMaterialFilter(report, selectedMaterial) {
    if (selectedMaterial === "all") return true;

    return getReportMaterials(report).some(
        material => normalise(material) === selectedMaterial
    );
}

/* =========================================
   DATE FILTER
========================================= */

function matchesDateFilter(report, period) {
    if (period === "all") return true;

    const reportDate = new Date(
        report?.created_at || report?.createdAt || ""
    );

    if (Number.isNaN(reportDate.getTime())) {
        return false;
    }

    const now = new Date();
    const cutoff = new Date();

    cutoff.setDate(cutoff.getDate() - Number(period));
    cutoff.setHours(0, 0, 0, 0);

    return reportDate >= cutoff && reportDate <= now;
}

/* =========================================
   FILTERING
========================================= */

function getFilteredReports() {
    const query = searchInput?.value.trim() || "";
    const period = dateFilter?.value || "all";
    const material = materialFilter?.value || "all";

    return cachedReports.filter(report => {
        return (
            matchesSearch(report, query) &&
            matchesDateFilter(report, period) &&
            matchesMaterialFilter(report, material)
        );
    });
}

/* =========================================
   RENDER REPORTS
========================================= */

function renderReports(reports) {
    const reportsContainer = document.getElementById("reports-container");
    const countLabel = document.getElementById("reports-count");

    if (!reportsContainer) return;

    reportsContainer.replaceChildren();

    const safeReports = Array.isArray(reports) ? reports : [];

    if (countLabel) {
        countLabel.textContent =
            safeReports.length === cachedReports.length
                ? `${cachedReports.length} ${cachedReports.length === 1 ? "report" : "reports"}`
                : `${safeReports.length} of ${cachedReports.length} reports`;
    }

    if (!safeReports.length) {
        showEmptyState(
            reportsContainer,
            cachedReports.length
                ? "No reports match your search or selected filters."
                : "No reports yet. Your waste analysis reports will appear here."
        );

        return;
    }

    safeReports.forEach(report => {
        reportsContainer.appendChild(createReportCard(report));
    });
}

/* =========================================
   APPLY FILTERS
========================================= */

function applyFilters() {
    renderReports(getFilteredReports());

    if (clearSearchButton) {
        clearSearchButton.hidden = !searchInput?.value.trim();
    }
}

function handleSearch() {
    applyFilters();
}

function handleFilterChange() {
    applyFilters();
}

function clearSearch() {
    if (searchInput) {
        searchInput.value = "";
        searchInput.focus();
    }

    applyFilters();
}

function resetFilters() {
    if (searchInput) searchInput.value = "";
    if (dateFilter) dateFilter.value = "all";
    if (materialFilter) materialFilter.value = "all";

    applyFilters();
}

/* =========================================
   MOUNT
========================================= */

export async function mount(_root, ctx) {
    const session = ctx.getSession();

    if (!session?.access_token) return;

    searchInput = document.getElementById("reports-search");
    clearSearchButton = document.getElementById("clear-reports-search");
    dateFilter = document.getElementById("reports-date-filter");
    materialFilter = document.getElementById("reports-material-filter");
    resetFiltersButton = document.getElementById("reset-reports-filters");

    searchInput?.addEventListener("input", handleSearch);

    dateFilter?.addEventListener("change", handleFilterChange);

    materialFilter?.addEventListener("change", handleFilterChange);

    clearSearchButton?.addEventListener("click", clearSearch);

    resetFiltersButton?.addEventListener("click", resetFilters);

    try {
        const reports = await fetchReports(session.access_token);

        cachedReports = Array.isArray(reports) ? reports : [];

        populateMaterialFilter(cachedReports);

        applyFilters();

    } catch (error) {
        console.error("Reports loading error:", error);

        showEmptyState(
            document.getElementById("reports-container"),
            "Unable to load reports. Make sure your backend is running."
        );
    }
}

/* =========================================
   UNMOUNT
========================================= */

export function unmount() {
    searchInput?.removeEventListener("input", handleSearch);

    dateFilter?.removeEventListener("change", handleFilterChange);

    materialFilter?.removeEventListener("change", handleFilterChange);

    clearSearchButton?.removeEventListener("click", clearSearch);

    resetFiltersButton?.removeEventListener("click", resetFilters);

    cachedReports = [];

    searchInput = null;
    clearSearchButton = null;
    dateFilter = null;
    materialFilter = null;
    resetFiltersButton = null;
}
