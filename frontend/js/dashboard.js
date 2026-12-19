import { supabase } from "./supabase.js";

const API_BASE_URL = "http://127.0.0.1:8000";
const logoutButton = document.getElementById("logout-btn");
const reportsContainer = document.getElementById("reports-container");
const overviewReports = document.getElementById("overview-reports");
const imageInput = document.getElementById("waste-image");
const analyzeButton = document.getElementById("analyze-btn");
const appLayout = document.getElementById("app-layout");
const sidebarToggle = document.getElementById("sidebar-toggle");
const sidebar = document.querySelector(".sidebar");
const uploadMessage = document.getElementById("upload-message");
const uploadContent = document.getElementById("upload-content");

let selectedImageUrl = null;
let currentSession = null;
let allReports = [];

function setSidebarState(collapsed, persist = true) {
    appLayout.classList.toggle("sidebar-collapsed", collapsed);
    sidebarToggle.setAttribute("aria-expanded", String(!collapsed));
    sidebarToggle.setAttribute("aria-label", collapsed ? "Expand sidebar" : "Collapse sidebar");
    sidebarToggle.title = collapsed ? "Expand sidebar" : "Collapse sidebar";
    if (persist) localStorage.setItem("ecovision-sidebar-collapsed", String(collapsed));
}

const isMobile = () => window.innerWidth <= 650;

if (appLayout && sidebar && sidebarToggle) {
    const savedState = localStorage.getItem("ecovision-sidebar-collapsed");
    setSidebarState(isMobile() ? true : savedState !== "false", !isMobile());
    // on phones the open sidebar is an overlay, so close it when the page is tapped
    document.addEventListener("click", event => {
        if (isMobile() && !appLayout.classList.contains("sidebar-collapsed") && !sidebar.contains(event.target)) {
            setSidebarState(true, false);
        }
    });
    document.getElementById("menu-toggle")?.addEventListener("click", event => {
        event.stopPropagation();
        setSidebarState(false, false);
    });
    sidebarToggle.addEventListener("click", event => {
        event.stopPropagation();
        setSidebarState(!appLayout.classList.contains("sidebar-collapsed"), !isMobile());
    });
}

const themeToggle = document.getElementById("theme-toggle");
themeToggle?.addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    localStorage.setItem("ecovision-theme", next);
});

const navLinks = document.querySelectorAll(".nav-link[data-page]");
const pageViews = document.querySelectorAll(".page-view[data-view]");
const pageTitle = document.getElementById("page-title");
const pageTitles = { overview: "Overview", analyze: "Analyze waste", reports: "Recent reports" };

function showPage(pageName, updateHash = true) {
    if (!pageTitles[pageName]) pageName = "overview";
    pageViews.forEach(view => { view.hidden = view.dataset.view !== pageName; });
    navLinks.forEach(link => link.classList.toggle("active", link.dataset.page === pageName));
    document.querySelectorAll("[data-page-link]").forEach(link => {
        link.classList.toggle("active", link.dataset.pageLink === pageName);
    });
    pageTitle.textContent = pageTitles[pageName];
    if (updateHash && location.hash !== `#${pageName}`) history.replaceState(null, "", `#${pageName}`);
    window.scrollTo({ top: 0, behavior: "smooth" });
}

navLinks.forEach(link => link.addEventListener("click", event => {
    event.preventDefault();
    showPage(link.dataset.page);
    if (isMobile()) setSidebarState(true, false);
}));
document.querySelectorAll("[data-page-link]").forEach(link => link.addEventListener("click", event => {
    event.preventDefault();
    showPage(link.dataset.pageLink);
}));
window.addEventListener("hashchange", () => showPage(location.hash.slice(1), false));
showPage(location.hash.slice(1) || "overview", false);

const topbarDate = document.getElementById("topbar-date");
if (topbarDate) {
    topbarDate.textContent = new Date().toLocaleDateString("en", {
        weekday: "long",
        day: "numeric",
        month: "long"
    });
}

function updateUserDetails(fullName, email) {
    const initial = (fullName || "U").trim().charAt(0).toUpperCase() || "U";
    const sidebarName = document.getElementById("sidebar-name");
    const sidebarEmail = document.getElementById("sidebar-email");
    const userAvatar = document.getElementById("user-avatar");
    const topAvatar = document.getElementById("top-avatar");
    if (sidebarName) sidebarName.textContent = fullName;
    if (sidebarEmail) sidebarEmail.textContent = email;
    if (userAvatar) userAvatar.textContent = initial;
    if (topAvatar) topAvatar.textContent = initial;
}

async function initializeDashboard() {
    try {
        const { data, error } = await supabase.auth.getSession();
        if (error || !data.session) {
            window.location.href = "login.html";
            return;
        }
        currentSession = data.session;
        const user = currentSession.user;
        const fullName = user.user_metadata?.full_name || user.email?.split("@")[0] || "User";
        updateUserDetails(fullName, user.email || "");
        await Promise.all([loadProfile(currentSession.access_token), loadReports(currentSession.access_token)]);
    } catch (error) {
        console.error("Dashboard initialization error:", error);
    }
}

async function loadProfile(accessToken) {
    try {
        const response = await fetch(`${API_BASE_URL}/profile/me`, {
            headers: { Authorization: `Bearer ${accessToken}` }
        });
        if (!response.ok) throw new Error("Could not load profile");
        const profile = await response.json();
        const fullName = profile.full_name || profile.username;
        if (fullName) {
            const email = document.getElementById("sidebar-email")?.textContent || "";
            updateUserDetails(fullName, email);
        }
    } catch (error) {
        console.error("Profile loading error:", error);
    }
}

async function loadReports(accessToken) {
    try {
        const response = await fetch(`${API_BASE_URL}/reports/`, {
            headers: { Authorization: `Bearer ${accessToken}` }
        });
        if (!response.ok) throw new Error("Could not load reports");
        allReports = await response.json();
        renderReports(allReports);
        updateOverview(allReports);
    } catch (error) {
        console.error("Reports loading error:", error);
        const message = "Unable to load reports. Make sure your backend is running.";
        [reportsContainer, overviewReports].forEach(container => {
            container.replaceChildren();
            const p = document.createElement("p");
            p.className = "empty-state";
            p.textContent = message;
            container.appendChild(p);
        });
    }
}

function countRecyclable(objects) {
    const list = Array.isArray(objects) ? objects : [];
    return {
        total: list.length,
        recyclable: list.filter(item => item.recyclable === true).length,
        notRecyclable: list.filter(item => item.recyclable === false).length
    };
}

function createReportCard(report) {
    const card = document.createElement("article");
    card.className = "report-card";
    const heading = document.createElement("h3");
    heading.textContent = report.material_types?.length ? report.material_types.join(", ") : "Waste analysis";
    const description = document.createElement("p");
    description.textContent = `${report.detected_objects?.length || 0} objects detected`;
    const date = document.createElement("span");
    date.className = "report-date";
    date.textContent = report.created_at ? new Date(report.created_at).toLocaleString() : "Date unavailable";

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

function renderReports(reports) {
    reportsContainer.replaceChildren();
    overviewReports.replaceChildren();
    const safeReports = Array.isArray(reports) ? reports : [];
    document.getElementById("reports-count").textContent = `${safeReports.length} ${safeReports.length === 1 ? "report" : "reports"}`;

    if (!safeReports.length) {
        [reportsContainer, overviewReports].forEach(container => {
            const empty = document.createElement("p");
            empty.className = "empty-state";
            empty.textContent = "No reports yet. Your waste analysis reports will appear here.";
            container.appendChild(empty);
        });
        return;
    }

    safeReports.forEach(report => reportsContainer.appendChild(createReportCard(report)));
    safeReports.slice(0, 3).forEach(report => overviewReports.appendChild(createReportCard(report)));
}

function updateOverview(reports) {
    const total = reports.length;
    const materialCounts = new Map();
    const activityCounts = new Map();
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
        if (report.created_at) {
            const date = new Date(report.created_at);
            const key = date.toLocaleDateString("en", { month: "short", day: "numeric" });
            activityCounts.set(key, (activityCounts.get(key) || 0) + 1);
        }
    });

    document.getElementById("total-analyses").textContent = total;
    document.getElementById("materials-count").textContent = uniqueMaterials.size;
    document.getElementById("recent-activity").textContent = reports[0]?.created_at
        ? new Date(reports[0].created_at).toLocaleDateString()
        : "None";

    const rate = recycling.total ? Math.round((recycling.recyclable / recycling.total) * 100) : 0;
    document.getElementById("recycling-rate").textContent = `${rate}%`;

    renderMaterialsChart(materialCounts);
    renderActivityChart(reports);
    renderRecyclabilityChart(recycling);
}

function renderRecyclabilityChart({ total, recyclable, notRecyclable }) {
    const container = document.getElementById("recyclability-chart");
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

imageInput.addEventListener("change", () => {
    const file = imageInput.files[0];
    const previewContainer = document.getElementById("image-preview-container");
    const preview = document.getElementById("image-preview");
    const selectedFile = document.getElementById("selected-file");
    uploadMessage.textContent = "";
    delete uploadMessage.dataset.state;

    if (selectedImageUrl) {
        URL.revokeObjectURL(selectedImageUrl);
        selectedImageUrl = null;
    }
    document.getElementById("analysis-results").hidden = true;
    analyzeButton.disabled = true;

    if (!file) {
        uploadContent.classList.remove("has-image");
        previewContainer.hidden = true;
        analyzeButton.hidden = true;
        selectedFile.textContent = "No image selected";
        return;
    }

    const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
    if (!allowedTypes.includes(file.type)) {
        imageInput.value = "";
        uploadContent.classList.remove("has-image");
        previewContainer.hidden = true;
        analyzeButton.hidden = true;
        uploadMessage.textContent = "Please select a JPG, PNG or WEBP image.";
        return;
    }
    if (file.size > 5 * 1024 * 1024) {
        imageInput.value = "";
        uploadContent.classList.remove("has-image");
        previewContainer.hidden = true;
        analyzeButton.hidden = true;
        uploadMessage.textContent = "Image size must not exceed 5 MB.";
        return;
    }

    selectedFile.textContent = file.name;
    selectedImageUrl = URL.createObjectURL(file);
    preview.src = selectedImageUrl;
    previewContainer.hidden = false;
    analyzeButton.hidden = false;
    analyzeButton.disabled = false;
    uploadContent.classList.add("has-image");
});

["dragenter", "dragover"].forEach(type => uploadContent.addEventListener(type, event => {
    event.preventDefault();
    uploadContent.classList.add("is-dragging");
}));

["dragleave", "drop"].forEach(type => uploadContent.addEventListener(type, event => {
    event.preventDefault();
    uploadContent.classList.remove("is-dragging");
}));

uploadContent.addEventListener("drop", event => {
    const [file] = event.dataTransfer.files;
    if (!file) return;
    const transfer = new DataTransfer();
    transfer.items.add(file);
    imageInput.files = transfer.files;
    imageInput.dispatchEvent(new Event("change"));
});

async function analyzeWaste() {
    const file = imageInput.files[0];
    if (!file) {
        uploadMessage.textContent = "Please select an image first.";
        return;
    }
    if (!currentSession) {
        uploadMessage.textContent = "Your session has expired. Please log in again.";
        return;
    }

    analyzeButton.disabled = true;
    analyzeButton.textContent = "Analyzing...";
    uploadMessage.textContent = "AI is analyzing your image. Please wait.";
    uploadMessage.dataset.state = "loading";
    document.getElementById("analysis-results").hidden = true;

    try {
        const formData = new FormData();
        formData.append("file", file);
        const response = await fetch(`${API_BASE_URL}/reports/analyze`, {
            method: "POST",
            headers: { Authorization: `Bearer ${currentSession.access_token}` },
            body: formData
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.detail || "Waste analysis failed.");

        renderAnalysisResults(result);
        uploadMessage.textContent = "Analysis completed successfully.";
        uploadMessage.dataset.state = "success";
        await loadReports(currentSession.access_token);
    } catch (error) {
        console.error("Waste analysis error:", error);
        uploadMessage.textContent = error.message || "Something went wrong during analysis.";
        uploadMessage.dataset.state = "error";
    } finally {
        analyzeButton.disabled = false;
        analyzeButton.textContent = "Analyze image";
    }
}

function renderAnalysisResults(report) {
    const resultsContainer = document.getElementById("analysis-results");
    const detectedObjects = document.getElementById("detected-objects");
    const materialTypes = document.getElementById("material-types");
    const disposalGuidance = document.getElementById("disposal-guidance");
    const analysisProvider = document.getElementById("analysis-provider");

    detectedObjects.replaceChildren();
    materialTypes.replaceChildren();

    // DETECTED OBJECT CARDS
    if (
        Array.isArray(report.detected_objects) &&
        report.detected_objects.length
    ) {
        report.detected_objects.forEach((object, index) => {
            const card = document.createElement("article");
            card.className = "detected-object-card";

            // Card heading
            const cardHeader = document.createElement("div");
            cardHeader.className = "object-card-header";

            const number = document.createElement("span");
            number.className = "object-number";
            number.textContent = String(index + 1).padStart(2, "0");

            const heading = document.createElement("h4");
            heading.textContent = object.object_name || "Unknown object";

            cardHeader.append(number, heading);

            // Four information panels
            const details = document.createElement("div");
            details.className = "object-details-grid";

            // 1. Object name
            const namePanel = document.createElement("div");
            namePanel.className = "object-detail name-detail";

            const nameLabel = document.createElement("span");
            nameLabel.className = "detail-label";
            nameLabel.textContent = "01 / OBJECT";

            const nameValue = document.createElement("strong");
            nameValue.textContent = object.object_name || "Unknown";

            namePanel.append(nameLabel, nameValue);

            // 2. Material
            const materialPanel = document.createElement("div");
            materialPanel.className = "object-detail material-detail";

            const materialLabel = document.createElement("span");
            materialLabel.className = "detail-label";
            materialLabel.textContent = "02 / MATERIAL";

            const materialValue = document.createElement("strong");
            materialValue.textContent = object.material || "Unknown";

            materialPanel.append(materialLabel, materialValue);

            // 3. Recyclability
            const recyclingPanel = document.createElement("div");
            recyclingPanel.className = "object-detail recycling-detail";

            const recyclingLabel = document.createElement("span");
            recyclingLabel.className = "detail-label";
            recyclingLabel.textContent = "03 / RECYCLABILITY";

            const recyclingValue = document.createElement("span");
            recyclingValue.className = "recycling-status";

            if (object.recyclable === true) {
                recyclingValue.textContent = "Recyclable";
                recyclingValue.classList.add("is-recyclable");
            } else if (object.recyclable === false) {
                recyclingValue.textContent = "Not recyclable";
                recyclingValue.classList.add("not-recyclable");
            } else {
                recyclingValue.textContent = "Unknown";
                recyclingValue.classList.add("recycling-unknown");
            }

            recyclingPanel.append(recyclingLabel, recyclingValue);

            // 4. Description
            const descriptionPanel = document.createElement("div");
            descriptionPanel.className = "object-detail description-detail";

            const descriptionLabel = document.createElement("span");
            descriptionLabel.className = "detail-label";
            descriptionLabel.textContent = "04 / DESCRIPTION";

            const descriptionValue = document.createElement("p");
            descriptionValue.textContent =
                object.notes || "No additional description available.";

            descriptionPanel.append(descriptionLabel, descriptionValue);

            details.append(
                namePanel,
                materialPanel,
                recyclingPanel,
                descriptionPanel
            );

            card.append(cardHeader, details);
            detectedObjects.appendChild(card);
        });

    } else {
        const empty = document.createElement("p");
        empty.className = "result-empty";
        empty.textContent = "No objects were detected in this image.";

        detectedObjects.appendChild(empty);
    }

    // IDENTIFIED MATERIALS
    if (
        Array.isArray(report.material_types) &&
        report.material_types.length
    ) {
        report.material_types.forEach(material => {
            const tag = document.createElement("span");
            tag.className = "material-tag";
            tag.textContent = material;

            materialTypes.appendChild(tag);
        });
    } else {
        const empty = document.createElement("p");
        empty.className = "result-empty";
        empty.textContent = "No materials identified.";

        materialTypes.appendChild(empty);
    }

    // DISPOSAL GUIDANCE
    disposalGuidance.textContent =
        report.disposal_guidance ||
        "No disposal guidance is currently available.";

    // PROVIDER
    analysisProvider.textContent =
        report.provider_used
            ? `${report.provider_used.toUpperCase()} AI`
            : "AI ANALYSIS";

    // SHOW RESULTS
    resultsContainer.hidden = false;

    resultsContainer.scrollIntoView({
        behavior: "smooth",
        block: "start"
    });
}


analyzeButton.addEventListener("click", analyzeWaste);

logoutButton.addEventListener("click", async () => {
    logoutButton.disabled = true;
    const { error } = await supabase.auth.signOut();
    if (error) {
        console.error("Logout error:", error);
        logoutButton.disabled = false;
        alert("Could not sign out. Please try again.");
        return;
    }
    window.location.href = "login.html";
});

initializeDashboard();
