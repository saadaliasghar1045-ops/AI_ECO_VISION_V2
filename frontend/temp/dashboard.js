
import { supabase } from "./supabase.js";

const API_BASE_URL = "http://127.0.0.1:8000";

// DOM elements
const logoutButton = document.getElementById("logout-btn");
const reportsContainer = document.getElementById("reports-container");
const imageInput = document.getElementById("waste-image");
const analyzeButton = document.getElementById("analyze-btn");

const appLayout = document.getElementById("app-layout");
const sidebarToggle = document.getElementById("sidebar-toggle");
const sidebar = document.querySelector(".sidebar");

const uploadMessage = document.getElementById("upload-message");

let selectedImageUrl = null;
let currentSession = null;


// --------------------------------------------------
// SIDEBAR COLLAPSE
// --------------------------------------------------

function setSidebarState(collapsed) {
    if (!appLayout || !sidebarToggle) return;

    appLayout.classList.toggle("sidebar-collapsed", collapsed);

    sidebarToggle.setAttribute(
        "aria-expanded",
        String(!collapsed)
    );

    sidebarToggle.setAttribute(
        "aria-label",
        collapsed ? "Expand sidebar" : "Collapse sidebar"
    );

    sidebarToggle.title = collapsed
        ? "Expand sidebar"
        : "Collapse sidebar";

    localStorage.setItem(
        "ecovision-sidebar-collapsed",
        String(collapsed)
    );
}

if (appLayout && sidebar && sidebarToggle) {

    const savedState = localStorage.getItem(
        "ecovision-sidebar-collapsed"
    );

    setSidebarState(
        window.innerWidth <= 650
            ? true
            : savedState === "true"
    );

    sidebarToggle.addEventListener("click", event => {
        event.stopPropagation();

        const collapsed = appLayout.classList.contains(
            "sidebar-collapsed"
        );

        setSidebarState(!collapsed);
    });

    // Clicking anywhere else in the expanded sidebar collapses it.
    sidebar.addEventListener("click", event => {

        if (
            window.innerWidth > 650 &&
            !event.target.closest("#sidebar-toggle") &&
            !appLayout.classList.contains("sidebar-collapsed")
        ) {
            setSidebarState(true);
        }

    });
}


// --------------------------------------------------
// SIDEBAR NAVIGATION
// --------------------------------------------------

const navLinks = document.querySelectorAll(
    ".nav-link[data-section]"
);

const navSections = ["dashboard", "analyze", "reports"]
    .map(id => document.getElementById(id))
    .filter(Boolean);

function setActiveNavigation(sectionId) {

    navLinks.forEach(link => {

        link.classList.toggle(
            "active",
            link.dataset.section === sectionId
        );

    });
}

navLinks.forEach(link => {

    link.addEventListener("click", () => {
        setActiveNavigation(link.dataset.section);
    });

});

if ("IntersectionObserver" in window) {

    const sectionObserver = new IntersectionObserver(
        entries => {

            const visibleSections = entries
                .filter(entry => entry.isIntersecting)
                .sort(
                    (a, b) =>
                        b.intersectionRatio - a.intersectionRatio
                );

            if (visibleSections.length) {

                setActiveNavigation(
                    visibleSections[0].target.id
                );

            }

        },
        {
            threshold: [0.25, 0.5, 0.75],
            rootMargin: "-10% 0px -60% 0px"
        }
    );

    navSections.forEach(section => {
        sectionObserver.observe(section);
    });

}

window.addEventListener("hashchange", () => {

    const sectionId = location.hash.slice(1) || "dashboard";

    if (
        navSections.some(section => section.id === sectionId)
    ) {
        setActiveNavigation(sectionId);
    }

});

setActiveNavigation(location.hash.slice(1) || "dashboard");


// --------------------------------------------------
// USER DETAILS
// --------------------------------------------------

function updateUserDetails(fullName, email) {

    const initial = fullName.charAt(0).toUpperCase() || "U";

    const sidebarName = document.getElementById("sidebar-name");
    const sidebarEmail = document.getElementById("sidebar-email");
    const userAvatar = document.getElementById("user-avatar");
    const topAvatar = document.getElementById("top-avatar");

    if (sidebarName) sidebarName.textContent = fullName;
    if (sidebarEmail) sidebarEmail.textContent = email;

    if (userAvatar) userAvatar.textContent = initial;
    if (topAvatar) topAvatar.textContent = initial;
}


// --------------------------------------------------
// DASHBOARD INITIALIZATION
// --------------------------------------------------

async function initializeDashboard() {

    try {

        const { data, error } = await supabase.auth.getSession();

        if (error || !data.session) {
            window.location.href = "login.html";
            return;
        }

        currentSession = data.session;

        const user = currentSession.user;

        const fullName =
            user.user_metadata?.full_name ||
            user.email?.split("@")[0] ||
            "User";

        updateUserDetails(
            fullName,
            user.email || ""
        );

        await Promise.all([
            loadProfile(currentSession.access_token),
            loadReports(currentSession.access_token)
        ]);

    } catch (error) {

        console.error(
            "Dashboard initialization error:",
            error
        );

    }
}


// --------------------------------------------------
// LOAD PROFILE
// --------------------------------------------------

async function loadProfile(accessToken) {

    try {

        const response = await fetch(
            `${API_BASE_URL}/profile/me`,
            {
                headers: {
                    Authorization: `Bearer ${accessToken}`
                }
            }
        );

        if (!response.ok) {
            throw new Error("Could not load profile");
        }

        const profile = await response.json();

        const fullName =
            profile.full_name ||
            profile.username;

        if (fullName) {

            const currentEmail =
                document.getElementById("sidebar-email")?.textContent || "";

            updateUserDetails(fullName, currentEmail);

        }

    } catch (error) {

        console.error(
            "Profile loading error:",
            error
        );

    }
}


// --------------------------------------------------
// LOAD REPORTS
// --------------------------------------------------

async function loadReports(accessToken) {

    try {

        const response = await fetch(
            `${API_BASE_URL}/reports/`,
            {
                headers: {
                    Authorization: `Bearer ${accessToken}`
                }
            }
        );

        if (!response.ok) {
            throw new Error("Could not load reports");
        }

        const reports = await response.json();

        renderReports(reports);

    } catch (error) {

        console.error(
            "Reports loading error:",
            error
        );

        reportsContainer.replaceChildren();

        const message = document.createElement("p");

        message.className = "empty-state";

        message.textContent =
            "Unable to load reports. Make sure your backend is running.";

        reportsContainer.appendChild(message);

    }
}


// --------------------------------------------------
// RENDER REPORTS
// --------------------------------------------------

function renderReports(reports) {

    reportsContainer.replaceChildren();

    if (!Array.isArray(reports) || reports.length === 0) {

        const emptyMessage = document.createElement("p");

        emptyMessage.className = "empty-state";

        emptyMessage.textContent =
            "No reports yet. Your waste analysis reports will appear here.";

        reportsContainer.appendChild(emptyMessage);

        document.getElementById("total-analyses").textContent = "0";
        document.getElementById("materials-count").textContent = "0";
        document.getElementById("recent-activity").textContent = "None";

        return;
    }

    document.getElementById("total-analyses").textContent =
        reports.length;

    const materials = new Set();

    reports.forEach(report => {

        (report.material_types || []).forEach(material => {
            materials.add(material);
        });

    });

    document.getElementById("materials-count").textContent =
        materials.size;

    const latestDate = reports[0].created_at
        ? new Date(reports[0].created_at).toLocaleDateString()
        : "Available";

    document.getElementById("recent-activity").textContent =
        latestDate;

    reports.slice(0, 5).forEach(report => {

        const card = document.createElement("article");
        card.className = "report-card";

        const info = document.createElement("div");
        info.className = "report-info";

        const heading = document.createElement("h3");

        heading.textContent =
            report.material_types?.length
                ? report.material_types.join(", ")
                : "Waste analysis";

        const description = document.createElement("p");

        description.textContent =
            `${report.detected_objects?.length || 0} objects detected`;

        const date = document.createElement("span");

        date.className = "report-date";

        date.textContent = report.created_at
            ? new Date(report.created_at).toLocaleDateString()
            : "Date unavailable";

        info.append(heading, description);

        card.append(info, date);

        reportsContainer.appendChild(card);

    });

}


// --------------------------------------------------
// IMAGE PREVIEW
// --------------------------------------------------

imageInput.addEventListener("change", () => {

    const file = imageInput.files[0];

    const selectedFile = document.getElementById("selected-file");
    const previewContainer = document.getElementById(
        "image-preview-container"
    );

    const preview = document.getElementById("image-preview");

    uploadMessage.textContent = "";

    // Clear previous preview URL
    if (selectedImageUrl) {

        URL.revokeObjectURL(selectedImageUrl);

        selectedImageUrl = null;

    }

    // Reset previous results
    document.getElementById("analysis-results").hidden = true;

    analyzeButton.disabled = true;

    if (!file) {

        selectedFile.textContent = "No image selected";

        previewContainer.style.display = "none";

        return;

    }

    const allowedTypes = [
        "image/jpeg",
        "image/png",
        "image/webp"
    ];

    if (!allowedTypes.includes(file.type)) {

        imageInput.value = "";

        selectedFile.textContent = "No image selected";

        previewContainer.style.display = "none";

        uploadMessage.textContent =
            "Please select a JPG, PNG or WEBP image.";

        return;

    }

    if (file.size > 5 * 1024 * 1024) {

        imageInput.value = "";

        selectedFile.textContent = "No image selected";

        previewContainer.style.display = "none";

        uploadMessage.textContent =
            "Image size must not exceed 5 MB.";

        return;

    }

    selectedFile.textContent = file.name;

    selectedImageUrl = URL.createObjectURL(file);

    preview.src = selectedImageUrl;

    previewContainer.style.display = "block";

    analyzeButton.disabled = false;

});


// --------------------------------------------------
// ANALYZE WASTE IMAGE
// --------------------------------------------------

async function analyzeWaste() {

    const file = imageInput.files[0];

    if (!file) {

        uploadMessage.textContent =
            "Please select an image first.";

        return;

    }

    if (!currentSession) {

        uploadMessage.textContent =
            "Your session has expired. Please log in again.";

        return;

    }

    analyzeButton.disabled = true;

    analyzeButton.textContent = "Analyzing...";

    uploadMessage.textContent =
        "AI is analyzing your image. Please wait.";

    uploadMessage.style.color = "#718076";

    document.getElementById("analysis-results").hidden = true;

    try {

        const formData = new FormData();

        // Must match the FastAPI parameter name: file
        formData.append("file", file);

        const response = await fetch(
            `${API_BASE_URL}/reports/analyze`,
            {
                method: "POST",

                headers: {
                    Authorization: `Bearer ${currentSession.access_token}`
                },

                body: formData
            }
        );

        const result = await response.json();

        if (!response.ok) {

            throw new Error(
                result.detail || "Waste analysis failed."
            );

        }

        renderAnalysisResults(result);

        uploadMessage.textContent =
            "Analysis completed successfully.";

        uploadMessage.style.color = "#2d6a4f";

        // Refresh report list and dashboard statistics
        await loadReports(currentSession.access_token);

    } catch (error) {

        console.error("Waste analysis error:", error);

        uploadMessage.textContent =
            error.message || "Something went wrong during analysis.";

        uploadMessage.style.color = "#b63d3d";

    } finally {

        analyzeButton.disabled = false;

        analyzeButton.textContent = "Analyze image";

    }

}


// --------------------------------------------------
// DISPLAY ANALYSIS RESULTS
// --------------------------------------------------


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


// --------------------------------------------------
// ANALYZE BUTTON
// --------------------------------------------------

analyzeButton.addEventListener(
    "click",
    analyzeWaste
);


// --------------------------------------------------
// LOGOUT
// --------------------------------------------------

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


// --------------------------------------------------
// START DASHBOARD
// --------------------------------------------------

initializeDashboard();
