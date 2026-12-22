
import {
    analyzeImage,
    fetchReports,
    addBucketItem
} from "../../js/api.js";

const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_SIZE = 5 * 1024 * 1024;

let selectedImageUrl = null;
let listeners = [];
let pageRoot = null;
let pageContext = null;
let currentReport = null;
let selectedBucketObject = null;
let addedBucketObjects = new Set();

const $ = (selector) => pageRoot?.querySelector(selector) || null;

function on(element, eventName, handler) {
    if (!element) return;

    element.addEventListener(eventName, handler);

    listeners.push(() => {
        element.removeEventListener(eventName, handler);
    });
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

function makeElement(tag, className, text) {
    const element = document.createElement(tag);

    if (className) element.className = className;

    if (text !== undefined && text !== null) {
        element.textContent = String(text);
    }

    return element;
}

/* =========================================
   FILE UPLOAD
========================================= */

function resetUploadUi() {
    const previewContainer = $("#image-preview-container");
    const preview = $("#image-preview");
    const selectedFile = $("#selected-file");
    const analyzeButton = $("#analyze-btn");
    const removeButton = $("#remove-image-btn");
    const uploadContent = $("#upload-content");
    const results = $("#analysis-results");
    const uploadMessage = $("#upload-message");

    if (selectedImageUrl) {
        URL.revokeObjectURL(selectedImageUrl);
        selectedImageUrl = null;
    }

    if (preview) preview.removeAttribute("src");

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

    if (uploadContent) {
        uploadContent.classList.remove("has-image", "is-dragging");
    }

    if (results) {
        results.hidden = true;
    }

    if (uploadMessage) {
        uploadMessage.textContent = "";
        delete uploadMessage.dataset.state;
    }

    currentReport = null;
    selectedBucketObject = null;
    addedBucketObjects.clear();
}

function removeSelectedImage() {
    const imageInput = $("#waste-image");

    if (imageInput) {
        imageInput.value = "";
    }

    const dialog = $("#bucket-price-dialog");

    if (dialog?.open) {
        dialog.close();
    }

    resetUploadUi();
}

function handleFileChange() {
    const imageInput = $("#waste-image");
    const uploadMessage = $("#upload-message");
    const previewContainer = $("#image-preview-container");
    const preview = $("#image-preview");
    const selectedFile = $("#selected-file");
    const analyzeButton = $("#analyze-btn");
    const removeButton = $("#remove-image-btn");
    const uploadContent = $("#upload-content");
    const results = $("#analysis-results");

    const file = imageInput?.files?.[0];

    if (uploadMessage) {
        uploadMessage.textContent = "";
        delete uploadMessage.dataset.state;
    }

    if (selectedImageUrl) {
        URL.revokeObjectURL(selectedImageUrl);
        selectedImageUrl = null;
    }

    if (results) results.hidden = true;

    currentReport = null;
    selectedBucketObject = null;
    addedBucketObjects.clear();

    if (analyzeButton) {
        analyzeButton.disabled = true;
        analyzeButton.hidden = true;
    }

    if (removeButton) {
        removeButton.hidden = true;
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
    }

    if (removeButton) {
        removeButton.hidden = false;
    }

    uploadContent?.classList.add("has-image");
}

/* =========================================
   ENVIRONMENTAL INFORMATION
========================================= */

function formatHazard(hazard) {
    if (!hazard || typeof hazard !== "object") return "";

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

    if (notes) parts.push(notes);

    return parts.join(". ");
}

function formatComponent(component) {
    if (!component || typeof component !== "object") return "";

    const bits = [component.name || "Unknown substance"];
    const formula = component.formula || component.chemical_formula;

    if (formula) bits.push(`(${formula})`);

    const extras = [];

    if (component.estimated_percentage != null) {
        extras.push(`${component.estimated_percentage}%`);
    }

    if (component.source) extras.push(component.source);
    if (component.description) extras.push(component.description);

    return extras.length
        ? `${bits.join(" ")} — ${extras.join(" — ")}`
        : bits.join(" ");
}

function appendInformationSection(card, titleText, content) {
    if (!content) return;

    const section = makeElement("section", "object-information-section");
    section.appendChild(makeElement("h5", "", titleText));

    if (Array.isArray(content)) {
        content.forEach(value => {
            const text = typeof value === "string"
                ? value
                : JSON.stringify(value);

            section.appendChild(makeElement("p", "", text));
        });
    } else {
        section.appendChild(makeElement("p", "", content));
    }

    card.appendChild(section);
}

function renderHazardInformation(card, object) {
    const hazardText = formatHazard(object.hazard_assessment);

    if (hazardText) {
        appendInformationSection(card, "Hazard assessment", hazardText);
    }

    const composition = object.chemical_composition;
    const components = Array.isArray(composition?.components)
        ? composition.components
        : [];

    if (composition && (components.length || composition.assessment_basis)) {
        const section = makeElement(
            "section",
            "object-information-section"
        );

        section.appendChild(makeElement("h5", "", "Chemical composition"));

        components.forEach(component => {
            section.appendChild(
                makeElement("p", "", formatComponent(component))
            );
        });

        if (
            composition.assessment_basis &&
            composition.assessment_basis !== "not_assessed"
        ) {
            section.appendChild(
                makeElement(
                    "p",
                    "assessment-basis",
                    `Assessment basis: ${composition.assessment_basis}`
                )
            );
        }

        card.appendChild(section);
    }

    const profile = object.environmental_profile;
    const substances = Array.isArray(profile?.identified_substances)
        ? profile.identified_substances
        : [];

    const concerns = asList(profile?.overall_environmental_concerns);

    if (
        profile &&
        (substances.length || concerns.length || profile.assessment_notes)
    ) {
        const section = makeElement(
            "section",
            "object-information-section environment-concerns"
        );

        section.appendChild(makeElement("h5", "", "Environmental profile"));

        substances.forEach(substance => {
            const item = makeElement("div", "environment-substance");

            const formula =
                substance.formula || substance.chemical_formula;

            const name = [
                substance.name || "Unknown substance",
                formula ? `(${formula})` : ""
            ].filter(Boolean).join(" ");

            item.appendChild(makeElement("strong", "", name));

            item.appendChild(
                makeElement(
                    "p",
                    "substance-category",
                    substance.category || "Category not specified"
                )
            );

            item.appendChild(
                makeElement(
                    "p",
                    "",
                    joinText(substance.environmental_effects) ||
                    "No effects specified."
                )
            );

            if (substance.release_conditions) {
                item.appendChild(
                    makeElement(
                        "p",
                        "",
                        `Release conditions: ${substance.release_conditions}`
                    )
                );
            }

            section.appendChild(item);
        });

        concerns.forEach(concern => {
            section.appendChild(makeElement("p", "", concern));
        });

        if (profile.assessment_notes) {
            section.appendChild(
                makeElement("p", "", profile.assessment_notes)
            );
        }

        card.appendChild(section);
    }
}

/* =========================================
   KABARIA BUCKET PRICE POPUP
========================================= */

function openBucketPriceDialog(object, objectIndex, button) {
    const dialog = $("#bucket-price-dialog");
    const priceInput = $("#bucket-expected-price");
    const error = $("#bucket-dialog-error");

    if (!dialog || !currentReport?.id) {
        console.error("Cannot add item: the saved report ID is missing.");
        return;
    }

    selectedBucketObject = {
        object,
        objectIndex,
        button
    };

    $("#bucket-dialog-item-name").textContent =
        object.object_name || "Unknown object";

    $("#bucket-dialog-item-material").textContent =
        object.material || "Material not identified";

    if (priceInput) priceInput.value = "";

    if (error) {
        error.hidden = true;
        error.textContent = "";
    }

    dialog.showModal();
    priceInput?.focus();
}

function closeBucketPriceDialog() {
    const dialog = $("#bucket-price-dialog");

    if (dialog?.open) {
        dialog.close();
    }

    selectedBucketObject = null;
}

async function submitBucketItem(event) {
    event.preventDefault();

    const session = pageContext?.getSession?.();
    const priceInput = $("#bucket-expected-price");
    const submitButton = $("#bucket-dialog-submit");
    const error = $("#bucket-dialog-error");

    if (!session?.access_token) {
        if (error) {
            error.textContent =
                "Your session has expired. Please log in again.";
            error.hidden = false;
        }
        return;
    }

    if (!currentReport?.id || !selectedBucketObject) {
        if (error) {
            error.textContent =
                "The analysis report could not be identified. Please analyze the image again.";
            error.hidden = false;
        }
        return;
    }

    const rawPrice = priceInput?.value.trim() ?? "";

    let estimatedUnitPrice = null;

    if (rawPrice !== "") {
        estimatedUnitPrice = Number(rawPrice);

        if (
            !Number.isFinite(estimatedUnitPrice) ||
            estimatedUnitPrice < 0
        ) {
            if (error) {
                error.textContent =
                    "Enter a valid price or leave the field empty.";
                error.hidden = false;
            }
            return;
        }
    }

    const { objectIndex, button } = selectedBucketObject;

    submitButton.disabled = true;
    submitButton.textContent = "Adding...";

    if (error) {
        error.hidden = true;
        error.textContent = "";
    }

    try {
        await addBucketItem(session.access_token, {
            waste_report_id: currentReport.id,
            object_index: objectIndex,
            quantity: 1,
            unit: "piece",
            estimated_unit_price: estimatedUnitPrice
        });

        addedBucketObjects.add(objectIndex);

        if (button) {
            button.disabled = true;
            button.classList.add("is-added");
            button.textContent = "Added to bucket";
        }

        closeBucketPriceDialog();
    } catch (requestError) {
        console.error("Add to bucket error:", requestError);

        if (error) {
            error.textContent =
                requestError.message ||
                "Could not add this item to your bucket.";
            error.hidden = false;
        }
    } finally {
        submitButton.disabled = false;
        submitButton.textContent = "Add item";
    }
}

/* =========================================
   DETECTED OBJECT CARD
========================================= */

function createObjectCard(object, index) {
    const card = makeElement("article", "object-profile-card");

    const header = makeElement("div", "object-profile-header");

    const heading = makeElement(
        "h4",
        "object-profile-name",
        object.object_name || "Unknown object"
    );

    const meta = makeElement("div", "object-profile-meta");

    const material = makeElement(
        "span",
        "object-meta-item",
        object.material || "Unknown material"
    );

    const recyclableText = object.recyclable === true
        ? "Recyclable"
        : object.recyclable === false
            ? "Not recyclable"
            : "Unknown";

    const recyclableClass = object.recyclable === true
        ? "is-recyclable"
        : object.recyclable === false
            ? "not-recyclable"
            : "recycling-unknown";

    const recyclable = makeElement(
        "span",
        `object-meta-item ${recyclableClass}`,
        recyclableText
    );

    meta.append(material, recyclable);
    header.append(heading, meta);

    card.appendChild(header);

    if (object.notes) {
        card.appendChild(
            makeElement("p", "object-profile-notes", object.notes)
        );
    }

    renderHazardInformation(card, object);

    const actions = makeElement("div", "object-profile-actions");

    const addButton = makeElement(
        "button",
        "bucket-add-btn",
        addedBucketObjects.has(index)
            ? "Added to bucket"
            : "Add to bucket"
    );

    addButton.type = "button";
    addButton.dataset.bucketObjectIndex = String(index);
    addButton.disabled = addedBucketObjects.has(index);

    if (addedBucketObjects.has(index)) {
        addButton.classList.add("is-added");
    }

    actions.appendChild(addButton);
    card.appendChild(actions);

    return card;
}

/* =========================================
   ANALYSIS RESULTS
========================================= */

function renderAnalysisResults(report) {
    const resultsContainer = $("#analysis-results");
    const detectedObjects = $("#detected-objects");
    const materialTypes = $("#material-types");
    const disposalGuidance = $("#disposal-guidance");
    const analysisProvider = $("#analysis-provider");
    const diyContainer = $("#diy-suggestion");

    if (
        !resultsContainer ||
        !detectedObjects ||
        !materialTypes ||
        !disposalGuidance ||
        !analysisProvider
    ) {
        console.error("Analysis results markup is missing required elements.");
        return;
    }

    currentReport = report;
    addedBucketObjects.clear();

    detectedObjects.replaceChildren();
    materialTypes.replaceChildren();

    const objects = Array.isArray(report.detected_objects)
        ? report.detected_objects
        : [];

    if (!objects.length) {
        detectedObjects.appendChild(
            makeElement(
                "p",
                "result-empty",
                "No objects were detected in this image."
            )
        );
    }

    objects.forEach((object, index) => {
        detectedObjects.appendChild(createObjectCard(object, index));
    });

    const materials = Array.isArray(report.material_types)
        ? report.material_types
        : [];

    if (materials.length) {
        materials.forEach(material => {
            materialTypes.appendChild(
                makeElement("span", "material-tag", material)
            );
        });
    } else {
        materialTypes.appendChild(
            makeElement("p", "result-empty", "No materials identified.")
        );
    }

    disposalGuidance.replaceChildren();

    const guidance = asList(report.disposal_guidance);

    if (guidance.length) {
        guidance.forEach(value => {
            const text = typeof value === "string"
                ? value
                : JSON.stringify(value);

            disposalGuidance.appendChild(
                makeElement("p", "", text)
            );
        });
    } else {
        disposalGuidance.appendChild(
            makeElement(
                "p",
                "",
                "No disposal guidance is currently available."
            )
        );
    }

    analysisProvider.textContent = report.provider_used || "AI analysis";

    renderDiySuggestion(diyContainer, report.diy_suggestion);

    resultsContainer.hidden = false;

    resultsContainer.scrollIntoView({
        behavior: "smooth",
        block: "start"
    });
}

function renderDiySuggestion(container, diy) {
    if (!container) return;

    container.replaceChildren();

    if (!diy) {
        container.hidden = true;
        return;
    }

    container.appendChild(
        makeElement("h4", "", diy.title || "DIY suggestion")
    );

    container.appendChild(
        makeElement("p", "", diy.description || "")
    );

    if (diy.difficulty) {
        container.appendChild(
            makeElement("span", "difficulty-tag", diy.difficulty)
        );
    }

    [
        ["Materials needed", diy.materials_needed],
        ["Tools needed", diy.tools_needed],
        ["Steps", diy.steps]
    ].forEach(([headingText, values]) => {
        if (!Array.isArray(values) || !values.length) return;

        const section = makeElement("div");

        section.appendChild(makeElement("h5", "", headingText));

        const list = makeElement("ul");

        values.forEach(value => {
            list.appendChild(makeElement("li", "", value));
        });

        section.appendChild(list);
        container.appendChild(section);
    });

    container.hidden = false;
}

/* =========================================
   IMAGE ANALYSIS REQUEST
========================================= */

async function analyzeWaste() {
    const imageInput = $("#waste-image");
    const analyzeButton = $("#analyze-btn");
    const uploadMessage = $("#upload-message");

    const file = imageInput?.files?.[0];
    const session = pageContext?.getSession?.();

    if (!file) {
        if (uploadMessage) {
            uploadMessage.textContent = "Please select an image first.";
            uploadMessage.dataset.state = "error";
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

    $("#analysis-results").hidden = true;

    currentReport = null;
    selectedBucketObject = null;
    addedBucketObjects.clear();

    // Start image scanning animation
    setImageAnalyzing(true);

    try {
        const result = await analyzeImage(session.access_token, file);

        renderAnalysisResults(result);

        uploadMessage.textContent = "Analysis completed successfully.";
        uploadMessage.dataset.state = "success";

        await fetchReports(session.access_token, { refresh: true });

    } catch (error) {
        console.error("Waste analysis error:", error);

        uploadMessage.textContent =
            error.message || "Something went wrong during analysis.";

        uploadMessage.dataset.state = "error";

    } finally {
        // Stop image scanning animation
        setImageAnalyzing(false);

        analyzeButton.disabled = false;
        analyzeButton.textContent = "Analyze image";
    }
}
/* =========================================
   PAGE LIFECYCLE
========================================= */

// camera: the captured photo goes through the same path as a chosen file
let cameraStream = null;
let cameraRequest = 0;

function useImage(file) {
    const input = $("#waste-image");
    if (!file || !input) return;
    const transfer = new DataTransfer();
    transfer.items.add(file);
    input.files = transfer.files;
    input.dispatchEvent(new Event("change"));
}

function stopCamera() {
    cameraRequest++;
    cameraStream?.getTracks().forEach(track => track.stop());
    cameraStream = null;
    const dialog = $("#camera-dialog");
    if (dialog?.open) dialog.close();
}

// shrink big photos so they stay under the 5 MB limit
function toJpeg(source, width, height) {
    const scale = Math.min(1, 1600 / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    canvas.getContext("2d").drawImage(source, 0, 0, canvas.width, canvas.height);
    return new Promise(done => canvas.toBlob(blob => done(
        blob && new File([blob], "camera-photo.jpg", { type: "image/jpeg" })
    ), "image/jpeg", 0.9));
}

async function openCamera() {
    if (!navigator.mediaDevices?.getUserMedia) return $("#camera-fallback").click();

    const request = ++cameraRequest;
    const dialog = $("#camera-dialog");
    const capture = $("#camera-capture");
    capture.disabled = true;

    try {
        const stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: "environment" } }, audio: false
        });
        // the user may have left the page while the permission prompt was open
        if (request !== cameraRequest || !pageRoot) {
            stream.getTracks().forEach(track => track.stop());
            return;
        }
        cameraStream = stream;
        const video = $("#camera-video");
        video.onloadedmetadata = () => capture.disabled = false;
        video.srcObject = stream;
        dialog.showModal();
    } catch (error) {
        console.error("Camera error:", error);
        const message = $("#upload-message");
        if (message) {
            message.textContent = "Camera could not be opened. Allow camera access or choose an image.";
            message.dataset.state = "error";
        }
    }
}

export function mount(root, ctx) {
    pageRoot = root;
    pageContext = ctx;

    const imageInput = $("#waste-image");
    const analyzeButton = $("#analyze-btn");
    const removeButton = $("#remove-image-btn");
    const uploadContent = $("#upload-content");
    const detectedObjects = $("#detected-objects");

    on(imageInput, "change", handleFileChange);

    on(removeButton, "click", removeSelectedImage);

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

    on($("#camera-btn"), "click", openCamera);
    on($("#camera-cancel"), "click", stopCamera);
    on($("#camera-dialog"), "cancel", stopCamera);
    on($("#camera-capture"), "click", async () => {
        const video = $("#camera-video");
        const file = await toJpeg(video, video.videoWidth, video.videoHeight);
        stopCamera();
        useImage(file);
    });
    on($("#camera-fallback"), "change", async event => {
        const [photo] = event.target.files;
        event.target.value = "";
        if (!photo) return;
        const image = await createImageBitmap(photo);
        useImage(await toJpeg(image, image.width, image.height));
    });

    on(analyzeButton, "click", analyzeWaste);

    on(detectedObjects, "click", event => {
        const button = event.target.closest("[data-bucket-object-index]");

        if (!button || button.disabled) return;

        const objectIndex = Number(button.dataset.bucketObjectIndex);
        const object = currentReport?.detected_objects?.[objectIndex];

        if (!object) return;

        openBucketPriceDialog(object, objectIndex, button);
    });

    on($("#bucket-price-form"), "submit", submitBucketItem);

    on($("#bucket-dialog-close"), "click", closeBucketPriceDialog);
    on($("#bucket-dialog-cancel"), "click", closeBucketPriceDialog);

    on($("#bucket-price-dialog"), "click", event => {
        if (event.target === $("#bucket-price-dialog")) {
            closeBucketPriceDialog();
        }
    });

    on($("#bucket-price-dialog"), "cancel", () => {
        selectedBucketObject = null;
    });
}

export function unmount() {
    stopCamera();
    listeners.forEach(removeListener => removeListener());
    listeners = [];

    if (selectedImageUrl) {
        URL.revokeObjectURL(selectedImageUrl);
        selectedImageUrl = null;
    }

    const dialog = $("#bucket-price-dialog");

    if (dialog?.open) {
        dialog.close();
    }

    currentReport = null;
    selectedBucketObject = null;
    addedBucketObjects.clear();

    pageRoot = null;
    pageContext = null;
}


// animation 

function setImageAnalyzing(isAnalyzing) {
    const previewContainer = $("#image-preview-container");

    if (!previewContainer) return;

    previewContainer.classList.toggle("is-analyzing", isAnalyzing);
}
