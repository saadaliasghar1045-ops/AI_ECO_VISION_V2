import { analyzeImage, fetchReports } from "../../js/api.js";

const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_SIZE = 5 * 1024 * 1024;

let selectedImageUrl = null;
let listeners = [];

function on(el, type, handler) {
    if (!el) return;
    el.addEventListener(type, handler);
    listeners.push(() => el.removeEventListener(type, handler));
}

function asList(value) {
    if (Array.isArray(value)) return value.filter(Boolean);
    if (value == null || value === "") return [];
    return [value];
}

function joinText(value) {
    if (Array.isArray(value)) return value.filter(Boolean).join(" ");
    return value || "";
}

function formatHazard(hazard) {
    if (!hazard || typeof hazard !== "object") return "";

    const parts = [];
    if (hazard.is_potentially_hazardous === true) parts.push("Potentially hazardous");
    else if (hazard.is_potentially_hazardous === false) parts.push("Not flagged as hazardous");

    if (hazard.hazard_level && hazard.hazard_level !== "unknown") {
        parts.push(`Level: ${hazard.hazard_level}`);
    }

    const notes = hazard.hazard_notes || hazard.assessment || hazard.description;
    if (notes) parts.push(notes);

    return parts.join(". ");
}

function formatComponent(component) {
    if (!component || typeof component !== "object") return "";

    const bits = [component.name || "Unknown substance"];
    const formula = component.formula || component.chemical_formula;
    if (formula) bits.push(`(${formula})`);

    const extras = [];
    if (component.estimated_percentage != null) extras.push(`${component.estimated_percentage}%`);
    if (component.source) extras.push(component.source);
    if (component.description) extras.push(component.description);

    return extras.length ? `${bits.join(" ")} — ${extras.join(" — ")}` : bits.join(" ");
}

function resetUploadUi() {
    const previewContainer = document.getElementById("image-preview-container");
    const selectedFile = document.getElementById("selected-file");
    const analyzeButton = document.getElementById("analyze-btn");
    const uploadContent = document.getElementById("upload-content");
    const results = document.getElementById("analysis-results");

    if (previewContainer) previewContainer.hidden = true;
    if (analyzeButton) {
        analyzeButton.hidden = true;
        analyzeButton.disabled = true;
    }
    if (selectedFile) selectedFile.textContent = "No image selected";
    uploadContent?.classList.remove("has-image");
    if (results) results.hidden = true;
}

function handleFileChange() {
    const imageInput = document.getElementById("waste-image");
    const uploadMessage = document.getElementById("upload-message");
    const previewContainer = document.getElementById("image-preview-container");
    const preview = document.getElementById("image-preview");
    const selectedFile = document.getElementById("selected-file");
    const analyzeButton = document.getElementById("analyze-btn");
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
    if (results) results.hidden = true;
    if (analyzeButton) analyzeButton.disabled = true;

    if (!file) {
        resetUploadUi();
        return;
    }

    if (!ALLOWED_TYPES.includes(file.type)) {
        imageInput.value = "";
        resetUploadUi();
        if (uploadMessage) uploadMessage.textContent = "Please select a JPG, PNG or WEBP image.";
        return;
    }

    if (file.size > MAX_SIZE) {
        imageInput.value = "";
        resetUploadUi();
        if (uploadMessage) uploadMessage.textContent = "Image size must not exceed 5 MB.";
        return;
    }

    if (selectedFile) selectedFile.textContent = file.name;
    selectedImageUrl = URL.createObjectURL(file);
    if (preview) preview.src = selectedImageUrl;
    if (previewContainer) previewContainer.hidden = false;
    if (analyzeButton) {
        analyzeButton.hidden = false;
        analyzeButton.disabled = false;
    }
    uploadContent?.classList.add("has-image");
}

function renderAnalysisResults(report) {
    const resultsContainer = document.getElementById("analysis-results");
    const detectedObjects = document.getElementById("detected-objects");
    const materialTypes = document.getElementById("material-types");
    const disposalGuidance = document.getElementById("disposal-guidance");
    const analysisProvider = document.getElementById("analysis-provider");
    const diyContainer = document.getElementById("diy-suggestion");

    if (!resultsContainer || !detectedObjects || !materialTypes || !disposalGuidance || !analysisProvider) {
        console.error("Analysis results markup is missing required elements.");
        return;
    }

    detectedObjects.replaceChildren();
    materialTypes.replaceChildren();

    const objects = Array.isArray(report.detected_objects) ? report.detected_objects : [];

    if (!objects.length) {
        const empty = document.createElement("p");
        empty.className = "result-empty";
        empty.textContent = "No objects were detected in this image.";
        detectedObjects.appendChild(empty);
    }

    objects.forEach((object, index) => {
        const card = document.createElement("article");
        card.className = "detected-object-card";

        const header = document.createElement("div");
        header.className = "object-card-header";
        const number = document.createElement("span");
        number.className = "object-number";
        number.textContent = String(index + 1).padStart(2, "0");
        const heading = document.createElement("h4");
        heading.textContent = object.object_name || "Unknown object";
        header.append(number, heading);

        const details = document.createElement("div");
        details.className = "object-details-grid";

        const recyclableText = object.recyclable === true
            ? "Recyclable"
            : object.recyclable === false
                ? "Not recyclable"
                : "Unknown";

        const fields = [
            ["01 / OBJECT", object.object_name || "Unknown"],
            ["02 / MATERIAL", object.material || "Unknown"],
            ["03 / RECYCLABILITY", recyclableText],
            ["04 / NOTES", object.notes || "No additional notes."]
        ];

        fields.forEach(([labelText, valueText], fieldIndex) => {
            const panel = document.createElement("div");
            panel.className = `object-detail ${["name-detail", "material-detail", "recycling-detail", "description-detail"][fieldIndex]}`;
            const label = document.createElement("span");
            label.className = "detail-label";
            label.textContent = labelText;
            const value = fieldIndex === 3 ? document.createElement("p") : document.createElement("strong");
            value.textContent = valueText;
            panel.append(label, value);
            details.appendChild(panel);
        });

        card.append(header, details);

        const hazardText = formatHazard(object.hazard_assessment);
        if (hazardText) {
            const section = document.createElement("section");
            section.className = "environment-section";
            const title = document.createElement("h5");
            title.textContent = "Hazard assessment";
            const description = document.createElement("p");
            description.textContent = hazardText;
            section.append(title, description);
            card.appendChild(section);
        }

        const composition = object.chemical_composition;
        const components = Array.isArray(composition?.components) ? composition.components : [];
        if (composition && (components.length || composition.assessment_basis)) {
            const section = document.createElement("section");
            section.className = "environment-section";
            const title = document.createElement("h5");
            title.textContent = "Chemical composition";
            section.appendChild(title);

            components.forEach(component => {
                const item = document.createElement("p");
                item.textContent = formatComponent(component);
                section.appendChild(item);
            });

            if (composition.assessment_basis && composition.assessment_basis !== "not_assessed") {
                const basis = document.createElement("p");
                basis.textContent = `Assessment basis: ${composition.assessment_basis}`;
                section.appendChild(basis);
            }
            card.appendChild(section);
        }

        const profile = object.environmental_profile;
        const substances = Array.isArray(profile?.identified_substances) ? profile.identified_substances : [];
        const concerns = asList(profile?.overall_environmental_concerns);
        if (profile && (substances.length || concerns.length || profile.assessment_notes)) {
            const section = document.createElement("section");
            section.className = "environment-section";
            const title = document.createElement("h5");
            title.textContent = "Environmental profile";
            section.appendChild(title);

            substances.forEach(substance => {
                const item = document.createElement("div");
                item.className = "environment-substance";
                const name = document.createElement("strong");
                const formula = substance.formula || substance.chemical_formula;
                name.textContent = [substance.name || "Unknown substance", formula ? `(${formula})` : ""]
                    .filter(Boolean)
                    .join(" ");
                const category = document.createElement("p");
                category.textContent = substance.category || "Category not specified";
                const effects = document.createElement("p");
                effects.textContent = joinText(substance.environmental_effects) || "No effects specified.";
                item.append(name, category, effects);

                if (substance.release_conditions) {
                    const conditions = document.createElement("p");
                    conditions.textContent = `Release conditions: ${substance.release_conditions}`;
                    item.appendChild(conditions);
                }
                section.appendChild(item);
            });

            concerns.forEach(text => {
                const line = document.createElement("p");
                line.textContent = text;
                section.appendChild(line);
            });

            if (profile.assessment_notes) {
                const notes = document.createElement("p");
                notes.textContent = profile.assessment_notes;
                section.appendChild(notes);
            }
            card.appendChild(section);
        }

        detectedObjects.appendChild(card);
    });

    const materials = Array.isArray(report.material_types) ? report.material_types : [];
    if (materials.length) {
        materials.forEach(material => {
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

    disposalGuidance.replaceChildren();
    const guidance = asList(report.disposal_guidance);
    if (guidance.length) {
        guidance.forEach(text => {
            const item = document.createElement("p");
            item.textContent = typeof text === "string" ? text : JSON.stringify(text);
            disposalGuidance.appendChild(item);
        });
    } else {
        const empty = document.createElement("p");
        empty.textContent = "No disposal guidance is currently available.";
        disposalGuidance.appendChild(empty);
    }

    analysisProvider.textContent = report.provider_used || "AI analysis";

    if (diyContainer) {
        diyContainer.replaceChildren();
        if (report.diy_suggestion) {
            const diy = report.diy_suggestion;
            const title = document.createElement("h4");
            title.textContent = diy.title || "DIY suggestion";
            const description = document.createElement("p");
            description.textContent = diy.description || "";
            diyContainer.append(title, description);

            if (diy.difficulty) {
                const difficulty = document.createElement("span");
                difficulty.className = "difficulty-tag";
                difficulty.textContent = diy.difficulty;
                diyContainer.appendChild(difficulty);
            }

            [["Materials needed", diy.materials_needed], ["Tools needed", diy.tools_needed], ["Steps", diy.steps]].forEach(([headingText, values]) => {
                if (!Array.isArray(values) || !values.length) return;
                const section = document.createElement("div");
                const subheading = document.createElement("h5");
                subheading.textContent = headingText;
                const list = document.createElement("ul");
                values.forEach(value => {
                    const item = document.createElement("li");
                    item.textContent = value;
                    list.appendChild(item);
                });
                section.append(subheading, list);
                diyContainer.appendChild(section);
            });
            diyContainer.hidden = false;
        } else {
            diyContainer.hidden = true;
        }
    }

    resultsContainer.hidden = false;
    resultsContainer.scrollIntoView({ behavior: "smooth", block: "start" });
}

async function analyzeWaste(ctx) {
    const imageInput = document.getElementById("waste-image");
    const analyzeButton = document.getElementById("analyze-btn");
    const uploadMessage = document.getElementById("upload-message");
    const file = imageInput?.files?.[0];
    const session = ctx.getSession();

    if (!file) {
        if (uploadMessage) uploadMessage.textContent = "Please select an image first.";
        return;
    }
    if (!session) {
        if (uploadMessage) uploadMessage.textContent = "Your session has expired. Please log in again.";
        return;
    }

    analyzeButton.disabled = true;
    analyzeButton.textContent = "Analyzing...";
    uploadMessage.textContent = "AI is analyzing your image. Please wait.";
    uploadMessage.dataset.state = "loading";
    document.getElementById("analysis-results").hidden = true;

    try {
        const result = await analyzeImage(session.access_token, file);
        renderAnalysisResults(result);
        uploadMessage.textContent = "Analysis completed successfully.";
        uploadMessage.dataset.state = "success";
        await fetchReports(session.access_token, { refresh: true });
    } catch (error) {
        console.error("Waste analysis error:", error);
        uploadMessage.textContent = error.message || "Something went wrong during analysis.";
        uploadMessage.dataset.state = "error";
    } finally {
        analyzeButton.disabled = false;
        analyzeButton.textContent = "Analyze image";
    }
}

export function mount(_root, ctx) {
    const imageInput = document.getElementById("waste-image");
    const analyzeButton = document.getElementById("analyze-btn");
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
        imageInput.dispatchEvent(new Event("change"));
    });

    on(analyzeButton, "click", () => analyzeWaste(ctx));
}

export function unmount() {
    listeners.forEach(off => off());
    listeners = [];
    if (selectedImageUrl) {
        URL.revokeObjectURL(selectedImageUrl);
        selectedImageUrl = null;
    }
}
