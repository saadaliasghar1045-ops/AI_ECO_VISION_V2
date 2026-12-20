import {
    analyzeImage,
    fetchReports,
    addBucketItem
} from "../../js/api.js";

const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_SIZE = 5 * 1024 * 1024;

let selectedImageUrl = null;
let listeners = [];

function on(element, type, handler) {
    if (!element) return;

    element.addEventListener(type, handler);

    listeners.push(() => {
        element.removeEventListener(type, handler);
    });
}

function asList(value) {
    if (Array.isArray(value)) {
        return value.filter(Boolean);
    }

    if (value == null || value === "") {
        return [];
    }

    return [value];
}

function joinText(value) {
    if (Array.isArray(value)) {
        return value.filter(Boolean).join(" ");
    }

    return value || "";
}

function createElement(tag, className = "", textContent = "") {
    const element = document.createElement(tag);

    if (className) {
        element.className = className;
    }

    if (textContent !== undefined && textContent !== null) {
        element.textContent = String(textContent);
    }

    return element;
}

function formatHazard(hazard) {
    if (!hazard || typeof hazard !== "object") {
        return "";
    }

    const parts = [];

    if (hazard.is_potentially_hazardous === true) {
        parts.push("Potentially hazardous");
    } else if (hazard.is_potentially_hazardous === false) {
        parts.push("Not flagged as hazardous");
    }

    if (hazard.hazard_level && hazard.hazard_level !== "unknown") {
        parts.push(`Level: ${hazard.hazard_level}`);
    }

    const notes =
        hazard.hazard_notes ||
        hazard.assessment ||
        hazard.description;

    if (notes) {
        parts.push(notes);
    }

    return parts.join(". ");
}

function formatComponent(component) {
    if (!component || typeof component !== "object") {
        return "";
    }

    const name = component.name || "Unknown substance";

    const formula =
        component.formula ||
        component.chemical_formula;

    const details = [];

    if (component.estimated_percentage != null) {
        details.push(`${component.estimated_percentage}%`);
    }

    if (component.source) {
        details.push(component.source);
    }

    if (component.description) {
        details.push(component.description);
    }

    return [
        formula ? `${name} (${formula})` : name,
        ...details
    ].join(" — ");
}

/* =========================================
   IMAGE UPLOAD
========================================= */

function resetUploadUi() {
    const imageInput = document.getElementById("waste-image");
    const preview = document.getElementById("image-preview");
    const previewContainer = document.getElementById("image-preview-container");
    const selectedFile = document.getElementById("selected-file");
    const analyzeButton = document.getElementById("analyze-btn");
    const removeButton = document.getElementById("remove-image-btn");
    const uploadContent = document.getElementById("upload-content");
    const results = document.getElementById("analysis-results");

    if (selectedImageUrl) {
        URL.revokeObjectURL(selectedImageUrl);
        selectedImageUrl = null;
    }

    if (imageInput) imageInput.value = "";

    if (preview) {
        preview.removeAttribute("src");
    }

    if (previewContainer) {
        previewContainer.hidden = true;
    }

    if (analyzeButton) {
        analyzeButton.hidden = true;
        analyzeButton.disabled = true;
        analyzeButton.textContent = "Analyze image";
    }

    if (removeButton) {
        removeButton.hidden = true;
    }

    if (selectedFile) {
        selectedFile.textContent = "No image selected";
    }

    uploadContent?.classList.remove("has-image");
    uploadContent?.classList.remove("is-dragging");

    if (results) {
        results.hidden = true;
    }
}

function handleFileChange() {
    const imageInput = document.getElementById("waste-image");
    const uploadMessage = document.getElementById("upload-message");
    const previewContainer = document.getElementById("image-preview-container");
    const preview = document.getElementById("image-preview");
    const selectedFile = document.getElementById("selected-file");
    const analyzeButton = document.getElementById("analyze-btn");
    const removeButton = document.getElementById("remove-image-btn");
    const uploadContent = document.getElementById("upload-content");

    const file = imageInput?.files?.[0];

    if (uploadMessage) {
        uploadMessage.textContent = "";
        delete uploadMessage.dataset.state;
    }

    if (selectedImageUrl) {
        URL.revokeObjectURL(selectedImageUrl);
        selectedImageUrl = null;
    }

    const results = document.getElementById("analysis-results");

    if (results) {
        results.hidden = true;
    }

    if (analyzeButton) {
        analyzeButton.disabled = true;
    }

    if (!file) {
        resetUploadUi();
        return;
    }

    if (!ALLOWED_TYPES.includes(file.type)) {
        imageInput.value = "";
        resetUploadUi();

        if (uploadMessage) {
            uploadMessage.textContent =
                "Please select a JPG, PNG or WEBP image.";

            uploadMessage.dataset.state = "error";
        }

        return;
    }

    if (file.size > MAX_SIZE) {
        imageInput.value = "";
        resetUploadUi();

        if (uploadMessage) {
            uploadMessage.textContent =
                "Image size must not exceed 5 MB.";

            uploadMessage.dataset.state = "error";
        }

        return;
    }

    if (selectedFile) {
        selectedFile.textContent = file.name;
    }

    selectedImageUrl = URL.createObjectURL(file);

    if (preview) {
        preview.src = selectedImageUrl;
    }

    if (previewContainer) {
        previewContainer.hidden = false;
    }

    if (analyzeButton) {
        analyzeButton.hidden = false;
        analyzeButton.disabled = false;
        analyzeButton.textContent = "Analyze image";
    }

    if (removeButton) {
        removeButton.hidden = false;
    }

    uploadContent?.classList.add("has-image");
}

/* =========================================
   OBJECT INFORMATION
========================================= */

function renderObjectHeader(object) {
    const header = createElement("div", "object-profile-header");

    const title = createElement(
        "h4",
        "object-profile-name",
        object.object_name || "Unknown object"
    );

    header.appendChild(title);

    return header;
}

function renderObjectMeta(object) {
    const meta = createElement("div", "object-profile-meta");

    const material = createElement(
        "span",
        "object-meta-item",
        object.material || "Material unknown"
    );

    const recyclableText =
        object.recyclable === true
            ? "Recyclable"
            : object.recyclable === false
                ? "Not recyclable"
                : "Recyclability unknown";

    const recycling = createElement(
        "span",
        `object-meta-item recycling-status ${
            object.recyclable === true
                ? "is-recyclable"
                : object.recyclable === false
                    ? "not-recyclable"
                    : "recycling-unknown"
        }`,
        recyclableText
    );

    meta.append(material, recycling);

    return meta;
}

function renderObjectNotes(object, container) {
    if (!object.notes) return;

    const notes = createElement(
        "p",
        "object-profile-notes",
        object.notes
    );

    container.appendChild(notes);
}

/* =========================================
   ENVIRONMENTAL INFORMATION
========================================= */

function renderHazardInformation(object, container) {
    const hazardText = formatHazard(object.hazard_assessment);

    if (!hazardText) return;

    const section = createElement(
        "div",
        "object-information-section"
    );

    section.append(
        createElement("h5", "", "Hazard assessment"),
        createElement("p", "", hazardText)
    );

    container.appendChild(section);
}

function renderChemicalComposition(object, container) {
    const composition = object.chemical_composition;

    if (!composition || typeof composition !== "object") {
        return;
    }

    const components = Array.isArray(composition.components)
        ? composition.components
        : [];

    if (!components.length && !composition.assessment_basis) {
        return;
    }

    const section = createElement(
        "div",
        "object-information-section"
    );

    section.appendChild(
        createElement("h5", "", "Chemical composition")
    );

    components.forEach(component => {
        section.appendChild(
            createElement(
                "p",
                "",
                formatComponent(component)
            )
        );
    });

    if (
        composition.assessment_basis &&
        composition.assessment_basis !== "not_assessed"
    ) {
        section.appendChild(
            createElement(
                "p",
                "assessment-basis",
                `Assessment basis: ${composition.assessment_basis}`
            )
        );
    }

    container.appendChild(section);
}

function renderEnvironmentalSubstances(profile, container) {
    if (!profile || typeof profile !== "object") {
        return;
    }

    const substances = Array.isArray(profile.identified_substances)
        ? profile.identified_substances
        : [];

    const concerns = asList(profile.overall_environmental_concerns);

    if (
        !substances.length &&
        !concerns.length &&
        !profile.assessment_notes
    ) {
        return;
    }

    const section = createElement(
        "div",
        "object-information-section"
    );

    if (substances.length) {
        section.appendChild(
            createElement("h5", "", "Identified substances")
        );

        substances.forEach(substance => {
            const item = createElement(
                "div",
                "environment-substance"
            );

            const formula =
                substance.formula ||
                substance.chemical_formula;

            const name = [
                substance.name || "Unknown substance",
                formula ? `(${formula})` : ""
            ].filter(Boolean).join(" ");

            item.appendChild(
                createElement("strong", "", name)
            );

            if (substance.category) {
                item.appendChild(
                    createElement(
                        "p",
                        "substance-category",
                        substance.category
                    )
                );
            }

            if (substance.environmental_effects) {
                item.appendChild(
                    createElement(
                        "p",
                        "",
                        joinText(substance.environmental_effects)
                    )
                );
            }

            if (substance.release_conditions) {
                item.appendChild(
                    createElement(
                        "p",
                        "",
                        `Release conditions: ${substance.release_conditions}`
                    )
                );
            }

            if (substance.confidence) {
                item.appendChild(
                    createElement(
                        "p",
                        "",
                        `Confidence: ${substance.confidence}`
                    )
                );
            }

            if (substance.evidence_basis) {
                item.appendChild(
                    createElement(
                        "p",
                        "",
                        `Evidence basis: ${substance.evidence_basis}`
                    )
                );
            }

            section.appendChild(item);
        });
    }

    if (concerns.length) {
        const concernsContainer = createElement(
            "div",
            "environment-concerns"
        );

        concernsContainer.appendChild(
            createElement(
                "h5",
                "",
                "Environmental concerns"
            )
        );

        concerns.forEach(concern => {
            concernsContainer.appendChild(
                createElement("p", "", concern)
            );
        });

        section.appendChild(concernsContainer);
    }

    if (profile.assessment_notes) {
        section.appendChild(
            createElement(
                "p",
                "assessment-basis",
                profile.assessment_notes
            )
        );
    }

    container.appendChild(section);
}

/* =========================================
   KABARIA BUCKET
========================================= */

function renderBucketButton(object, index, reportId, ctx) {
    const canAdd = Boolean(
        reportId &&
        typeof object.object_name === "string" &&
        object.object_name.trim() &&
        typeof object.material === "string" &&
        object.material.trim()
    );

    if (!canAdd) {
        return null;
    }

    const button = createElement(
        "button",
        "bucket-add-btn",
        "Add to Kabaria Bucket"
    );

    button.type = "button";

    on(button, "click", async () => {
        if (button.disabled) return;

        const session = ctx.getSession();

        if (!session?.access_token) {
            button.textContent = "Session expired";
            button.disabled = true;
            return;
        }

        button.disabled = true;
        button.textContent = "Adding...";

        try {
            await addBucketItem(session.access_token, {
                waste_report_id: reportId,
                object_index: index,
                quantity: 1,
                unit: "piece"
            });

            button.textContent = "Added to Bucket";
            button.classList.add("is-added");

        } catch (error) {
            console.error("Kabaria Bucket error:", error);

            button.disabled = false;
            button.textContent = "Try again";

            button.title =
                error.message || "Could not add this object.";
        }
    });

    return button;
}

/* =========================================
   COMPLETE OBJECT PROFILE
========================================= */

function renderObjectProfile(object, index, reportId, ctx) {
    const card = createElement(
        "article",
        "object-profile-card"
    );

    // Object name
    card.appendChild(
        renderObjectHeader(object)
    );

    // Material and recyclability
    card.appendChild(
        renderObjectMeta(object)
    );

    // Object notes
    renderObjectNotes(object, card);

    // Hazard assessment
    renderHazardInformation(object, card);

    // Chemical composition
    renderChemicalComposition(object, card);

    // Environmental substances
    renderEnvironmentalSubstances(
        object.environmental_profile,
        card
    );

    // Consistent action area at the bottom
    const actionArea = createElement(
        "div",
        "object-profile-actions"
    );

    const bucketButton = renderBucketButton(
        object,
        index,
        reportId,
        ctx
    );

    if (bucketButton) {
        actionArea.appendChild(bucketButton);
    }

    if (actionArea.children.length) {
        card.appendChild(actionArea);
    }

    return card;
}

/* =========================================
   MATERIALS
========================================= */

function renderMaterials(report, container) {
    container.replaceChildren();

    const materials = Array.isArray(report.material_types)
        ? report.material_types
        : [];

    if (!materials.length) {
        container.appendChild(
            createElement(
                "p",
                "result-empty",
                "No materials identified."
            )
        );

        return;
    }

    materials.forEach(material => {
        container.appendChild(
            createElement(
                "span",
                "material-tag",
                material
            )
        );
    });
}

/* =========================================
   WASTE ADVICE
========================================= */

function renderWasteAdvice(report, container) {
    container.replaceChildren();

    const guidance = asList(report.disposal_guidance);

    if (!guidance.length) {
        container.appendChild(
            createElement(
                "p",
                "",
                "No disposal guidance is currently available."
            )
        );

        return;
    }

    guidance.forEach(item => {
        const text = typeof item === "string"
            ? item
            : JSON.stringify(item);

        container.appendChild(
            createElement("p", "", text)
        );
    });
}

/* =========================================
   DIY ADVICE
========================================= */

function renderDiySuggestion(suggestion, container) {
    container.replaceChildren();

    if (!suggestion) {
        container.appendChild(
            createElement(
                "p",
                "result-empty",
                "No suitable DIY suggestion is available for this material."
            )
        );

        return;
    }

    container.appendChild(
        createElement(
            "h4",
            "",
            suggestion.title || "DIY suggestion"
        )
    );

    container.appendChild(
        createElement(
            "p",
            "",
            suggestion.description || "No description provided."
        )
    );

    if (suggestion.difficulty) {
        container.appendChild(
            createElement(
                "span",
                "difficulty-tag",
                suggestion.difficulty
            )
        );
    }

    const sections = [
        ["Materials needed", suggestion.materials_needed],
        ["Tools needed", suggestion.tools_needed],
        ["Steps", suggestion.steps]
    ];

    sections.forEach(([heading, values]) => {
        if (!Array.isArray(values) || !values.length) {
            return;
        }

        const section = createElement(
            "div",
            "diy-detail-section"
        );

        section.appendChild(
            createElement("h5", "", heading)
        );

        const list = document.createElement("ul");

        values.forEach(value => {
            list.appendChild(
                createElement("li", "", value)
            );
        });

        section.appendChild(list);
        container.appendChild(section);
    });
}

/* =========================================
   RENDER RESULTS
========================================= */

function renderAnalysisResults(report, ctx) {
    const resultsContainer = document.getElementById("analysis-results");
    const detectedObjects = document.getElementById("detected-objects");
    const materialTypes = document.getElementById("material-types");
    const disposalGuidance = document.getElementById("disposal-guidance");
    const analysisProvider = document.getElementById("analysis-provider");
    const diyContainer = document.getElementById("diy-suggestion");

    if (
        !resultsContainer ||
        !detectedObjects ||
        !materialTypes ||
        !disposalGuidance ||
        !analysisProvider ||
        !diyContainer
    ) {
        console.error("Analysis results markup is missing required elements.");
        return;
    }

    detectedObjects.replaceChildren();

    const objects = Array.isArray(report.detected_objects)
        ? report.detected_objects
        : [];

    const reportId = report.id || null;

    if (!objects.length) {
        detectedObjects.appendChild(
            createElement(
                "p",
                "result-empty",
                "No objects were detected in this image."
            )
        );
    }

    objects.forEach((object, index) => {
        detectedObjects.appendChild(
            renderObjectProfile(
                object,
                index,
                reportId,
                ctx
            )
        );
    });

    renderMaterials(report, materialTypes);

    renderWasteAdvice(report, disposalGuidance);

    renderDiySuggestion(
        report.diy_suggestion,
        diyContainer
    );

    analysisProvider.textContent =
        report.provider_used || "AI analysis";

    resultsContainer.hidden = false;

    resultsContainer.scrollIntoView({
        behavior: "smooth",
        block: "start"
    });
}

/* =========================================
   ANALYZE IMAGE
========================================= */

async function analyzeWaste(ctx) {
    const imageInput = document.getElementById("waste-image");
    const analyzeButton = document.getElementById("analyze-btn");
    const uploadMessage = document.getElementById("upload-message");

    const file = imageInput?.files?.[0];
    const session = ctx.getSession();

    if (!file) {
        if (uploadMessage) {
            uploadMessage.textContent =
                "Please select an image first.";
        }

        return;
    }

    if (!session?.access_token) {
        if (uploadMessage) {
            uploadMessage.textContent =
                "Your session has expired. Please log in again.";

            uploadMessage.dataset.state = "error";
        }

        return;
    }

    analyzeButton.disabled = true;
    analyzeButton.textContent = "Analyzing...";

    uploadMessage.textContent =
        "AI is analyzing your image. Please wait.";

    uploadMessage.dataset.state = "loading";

    document.getElementById("analysis-results").hidden = true;

    try {
        const result = await analyzeImage(
            session.access_token,
            file
        );

        renderAnalysisResults(result, ctx);

        uploadMessage.textContent =
            "Analysis completed successfully.";

        uploadMessage.dataset.state = "success";

        await fetchReports(
            session.access_token,
            { refresh: true }
        );

    } catch (error) {
        console.error("Waste analysis error:", error);

        uploadMessage.textContent =
            error.message ||
            "Something went wrong during analysis.";

        uploadMessage.dataset.state = "error";

    } finally {
        analyzeButton.disabled = false;
        analyzeButton.textContent = "Analyze image";
    }
}

/* =========================================
   PAGE MOUNT
========================================= */

export function mount(_root, ctx) {
    const imageInput = document.getElementById("waste-image");
    const analyzeButton = document.getElementById("analyze-btn");
    const removeButton = document.getElementById("remove-image-btn");
    const uploadContent = document.getElementById("upload-content");

    on(imageInput, "change", handleFileChange);

    ["dragenter", "dragover"].forEach(type => {
        on(uploadContent, type, event => {
            event.preventDefault();
            uploadContent.classList.add("is-dragging");
        });
    });

    ["dragleave", "drop"].forEach(type => {
        on(uploadContent, type, event => {
            event.preventDefault();
            uploadContent.classList.remove("is-dragging");
        });
    });

    on(uploadContent, "drop", event => {
        const [file] = event.dataTransfer.files;

        if (!file || !imageInput) return;

        const transfer = new DataTransfer();
        transfer.items.add(file);

        imageInput.files = transfer.files;

        imageInput.dispatchEvent(
            new Event("change")
        );
    });

    on(analyzeButton, "click", () => {
        analyzeWaste(ctx);
    });

    on(removeButton, "click", () => {
        resetUploadUi();

        const uploadMessage = document.getElementById("upload-message");

        if (uploadMessage) {
            uploadMessage.textContent = "";
            delete uploadMessage.dataset.state;
        }
    });
}

export function unmount() {
    listeners.forEach(removeListener => removeListener());
    listeners = [];

    if (selectedImageUrl) {
        URL.revokeObjectURL(selectedImageUrl);
        selectedImageUrl = null;
    }
}