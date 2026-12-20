
import {
    addBucketItem,
    deleteBucketItem,
    fetchBucket,
    fetchReports,
    updateBucketItem
} from "../../js/api.js";

import { supabase } from "../../js/supabase.js";

const UNITS = ["piece", "kg", "g"];

const VALUE_COLORS = [
    "var(--chart-yes)",
    "var(--blue)",
    "var(--leaf)",
    "var(--chart-unknown)"
];

let ctx = null;
let rootElement = null;
let listeners = [];

let bucketItems = [];
let reports = [];
let imageUrls = {};

let editingId = null;
let addingKey = null;
let addOpen = false;
let catalogQuery = "";

function on(element, event, handler) {
    if (!element) return;

    element.addEventListener(event, handler);

    listeners.push(() => {
        element.removeEventListener(event, handler);
    });
}

function $(selector) {
    return rootElement?.querySelector(selector) || null;
}

function token() {
    return ctx?.getSession()?.access_token;
}

function asNumber(value) {
    if (value === null || value === undefined || value === "") {
        return null;
    }

    const number = Number(value);

    return Number.isFinite(number) ? number : null;
}

function formatPrice(value) {
    const number = asNumber(value);

    if (number === null) return "Not priced";

    return `Rs ${number.toLocaleString("en-PK", {
        maximumFractionDigits: 2
    })}`;
}

function formatQuantity(value) {
    const number = asNumber(value);

    if (number === null) return "0";

    return number.toLocaleString("en-PK", {
        maximumFractionDigits: 3
    });
}

function getItemTotal(item) {
    const total = asNumber(item.estimated_total);

    if (total !== null) return total;

    const price = asNumber(item.estimated_unit_price);
    const quantity = asNumber(item.quantity);

    if (price === null || quantity === null) return null;

    return price * quantity;
}

function uniqueMaterials(items) {
    return new Set(
        items
            .map(item => (item.material || "").trim().toLowerCase())
            .filter(Boolean)
    );
}

function itemKey(reportId, objectIndex) {
    return `${reportId}:${objectIndex}`;
}

function setStatus(message, isError = false) {
    const element = $("#bucket-status");

    if (!element) return;

    element.textContent = message || "";
    element.classList.toggle("is-error", isError);
}

function empty(container, message) {
    if (!container) return;

    container.replaceChildren();

    const paragraph = document.createElement("p");
    paragraph.className = "empty-state";
    paragraph.textContent = message;

    container.appendChild(paragraph);
}

function field(labelText, control) {
    const wrapper = document.createElement("label");
    wrapper.className = "bucket-field";

    const label = document.createElement("span");
    label.textContent = labelText;

    wrapper.append(label, control);

    return wrapper;
}

function quantityInput(value = "1", unit = "piece") {
    const input = document.createElement("input");

    input.type = "number";
    input.name = "quantity";
    input.min = unit === "piece" ? "1" : "0.01";
    input.step = unit === "piece" ? "1" : "any";
    input.value = value;
    input.required = true;

    return input;
}

function unitSelect(value = "piece") {
    const select = document.createElement("select");

    select.name = "unit";

    UNITS.forEach(unit => {
        const option = document.createElement("option");

        option.value = unit;
        option.textContent = unit;
        option.selected = unit === value;

        select.appendChild(option);
    });

    return select;
}

function priceInput(value = "") {
    const input = document.createElement("input");

    input.type = "number";
    input.name = "estimated_unit_price";
    input.min = "0";
    input.step = "any";
    input.value = value ?? "";
    input.placeholder = "Enter price manually";

    return input;
}

function readForm(form) {
    const quantityInputElement = form.querySelector(
        '[name="quantity"]'
    );

    const unit = form.querySelector('[name="unit"]')?.value || "piece";

    const quantity = asNumber(quantityInputElement?.value);

    const priceRaw = form.querySelector(
        '[name="estimated_unit_price"]'
    )?.value;

    const price = priceRaw === "" ? null : asNumber(priceRaw);

    if (!UNITS.includes(unit)) {
        throw new Error("Select a valid unit.");
    }

    if (quantity === null || quantity <= 0) {
        throw new Error("Enter a quantity greater than zero.");
    }

    if (unit === "piece" && !Number.isInteger(quantity)) {
        throw new Error("Quantity for pieces must be a whole number.");
    }

    if (
        priceRaw !== "" &&
        (price === null || price < 0)
    ) {
        throw new Error("Enter a valid unit price or leave it blank.");
    }

    return {
        quantity,
        unit,
        estimated_unit_price: price
    };
}

function createQuantityFields(quantity, unit) {
    const quantityControl = quantityInput(quantity, unit);
    const unitControl = unitSelect(unit);

    unitControl.addEventListener("change", () => {
        const selectedUnit = unitControl.value;

        quantityControl.step =
            selectedUnit === "piece" ? "1" : "any";

        quantityControl.min =
            selectedUnit === "piece" ? "1" : "0.01";

        if (
            selectedUnit === "piece" &&
            !Number.isInteger(Number(quantityControl.value))
        ) {
            quantityControl.value = "1";
        }
    });

    return [quantityControl, unitControl];
}

function thumbnail(path) {
    const frame = document.createElement("div");
    frame.className = "bucket-thumb";

    const url = path ? imageUrls[path] : null;

    if (!url) {
        frame.classList.add("is-empty");
        frame.textContent = "No image";
        return frame;
    }

    const image = document.createElement("img");

    image.src = url;
    image.alt = "Analyzed waste image";
    image.loading = "lazy";

    frame.appendChild(image);

    return frame;
}

async function resolveImages() {
    const paths = new Set();

    reports.forEach(report => {
        if (report.image_path) {
            paths.add(report.image_path);
        }
    });

    const missing = [...paths].filter(
        path => !(path in imageUrls)
    );

    const results = await Promise.all(
        missing.map(async path => {
            try {
                const { data, error } = await supabase.storage
                    .from("waste-images")
                    .createSignedUrl(path, 60 * 60);

                if (error) throw error;

                return [path, data?.signedUrl || null];

            } catch (error) {
                console.error("Image loading error:", error);
                return [path, null];
            }
        })
    );

    results.forEach(([path, url]) => {
        imageUrls[path] = url;
    });
}

function reportById(id) {
    return reports.find(report => report.id === id);
}

function inBucket(reportId, objectIndex) {
    return bucketItems.some(item => (
        item.waste_report_id === reportId &&
        Number(item.object_index) === Number(objectIndex)
    ));
}

function catalogEntries() {
    const query = catalogQuery.trim().toLowerCase();
    const entries = [];

    reports.forEach(report => {
        const objects = Array.isArray(report.detected_objects)
            ? report.detected_objects
            : [];

        objects.forEach((object, objectIndex) => {
            const name = object.object_name || "Unknown object";
            const material = object.material || "Unknown";

            const searchable = `${name} ${material}`.toLowerCase();

            if (query && !searchable.includes(query)) return;

            entries.push({
                report,
                object,
                objectIndex,
                key: itemKey(report.id, objectIndex)
            });
        });
    });

    return entries;
}

function renderStats() {
    const count = $("#bucket-item-count");
    const total = $("#bucket-total-price");
    const materials = $("#bucket-material-count");
    const pricedCount = $("#bucket-priced-count");

    const pricedItems = bucketItems.filter(
        item => asNumber(item.estimated_unit_price) !== null
    );

    const estimatedTotal = bucketItems.reduce((sum, item) => {
        return sum + (getItemTotal(item) ?? 0);
    }, 0);

    if (count) {
        count.textContent = String(bucketItems.length);
    }

    if (total) {
        total.textContent = formatPrice(estimatedTotal);
    }

    if (materials) {
        materials.textContent = String(
            uniqueMaterials(bucketItems).size
        );
    }

    if (pricedCount) {
        pricedCount.textContent =
            `${pricedItems.length} of ${bucketItems.length} items priced`;
    }
}

function renderMaterialsChart() {
    const container = $("#bucket-materials-chart");

    if (!container) return;

    container.replaceChildren();

    const counts = new Map();

    bucketItems.forEach(item => {
        const name = item.material || "Unknown";

        counts.set(name, (counts.get(name) || 0) + 1);
    });

    const entries = [...counts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 7);

    if (!entries.length) {
        empty(container, "Add items to see material mix.");
        return;
    }

    const max = Math.max(...entries.map(entry => entry[1]));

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

        fill.style.width = `${(count / max) * 100}%`;

        const value = document.createElement("strong");
        value.className = "bar-value";
        value.textContent = String(count);

        track.appendChild(fill);
        row.append(label, track, value);

        container.appendChild(row);
    });
}

function renderValueChart() {
    const container = $("#bucket-value-chart");

    if (!container) return;

    container.replaceChildren();

    const totals = new Map();

    bucketItems.forEach(item => {
        const value = getItemTotal(item);

        if (value === null || value <= 0) return;

        const name = item.material || "Unknown";

        totals.set(name, (totals.get(name) || 0) + value);
    });

    const ranked = [...totals.entries()]
        .sort((a, b) => b[1] - a[1]);

    if (!ranked.length) {
        empty(
            container,
            "No priced items yet. Enter unit prices to see value share."
        );
        return;
    }

    const top = ranked.slice(0, 3);

    const rest = ranked.slice(3).reduce(
        (sum, entry) => sum + entry[1],
        0
    );

    if (rest > 0) {
        top.push(["Other", rest]);
    }

    const grandTotal = top.reduce(
        (sum, entry) => sum + entry[1],
        0
    );

    let cursor = 0;

    const segments = top.map((entry, index) => {
        const start = cursor;
        cursor += (entry[1] / grandTotal) * 100;

        return `${VALUE_COLORS[index]} ${start}% ${cursor}%`;
    });

    const layout = document.createElement("div");
    layout.className = "donut-layout";

    const donut = document.createElement("div");
    donut.className = "donut";

    donut.style.background = `conic-gradient(${segments.join(", ")})`;

    donut.setAttribute("role", "img");
    donut.setAttribute(
        "aria-label",
        `Estimated bucket value: ${formatPrice(grandTotal)}`
    );

    const center = document.createElement("div");
    center.className = "donut-center";

    const amount = document.createElement("strong");
    amount.textContent = formatPrice(grandTotal);

    const caption = document.createElement("span");
    caption.textContent = "priced value";

    center.append(amount, caption);
    donut.appendChild(center);

    const legend = document.createElement("ul");
    legend.className = "donut-legend";

    top.forEach(([name, value], index) => {
        const item = document.createElement("li");

        const dot = document.createElement("span");
        dot.className = "dot";
        dot.style.background = VALUE_COLORS[index];

        const label = document.createElement("span");
        label.className = "legend-name";
        label.textContent = name;

        const amount = document.createElement("strong");
        amount.textContent = formatPrice(value);

        item.append(dot, label, amount);
        legend.appendChild(item);
    });

    layout.append(donut, legend);
    container.appendChild(layout);
}

function renderCatalog() {
    const container = $("#bucket-catalog");

    if (!container) return;

    container.replaceChildren();

    if (!reports.length) {
        empty(
            container,
            "No analyses yet. Analyze waste first, then add individual objects here."
        );
        return;
    }

    const entries = catalogEntries();

    if (!entries.length) {
        empty(container, "No matching objects found.");
        return;
    }

    entries.forEach(entry => {
        const card = document.createElement("article");
        card.className = "bucket-catalog-card";

        const body = document.createElement("div");
        body.className = "bucket-item-body";

        const heading = document.createElement("h3");
        heading.className = "bucket-item-title";
        heading.textContent =
            entry.object.object_name || "Unknown object";

        const meta = document.createElement("div");
        meta.className = "bucket-item-meta";

        const material = document.createElement("span");
        material.className = "bucket-chip";
        material.textContent = entry.object.material || "Unknown";

        meta.appendChild(material);

        const alreadyAdded = inBucket(
            entry.report.id,
            entry.objectIndex
        );

        if (alreadyAdded) {
            const badge = document.createElement("span");
            badge.className = "bucket-chip is-added";
            badge.textContent = "Already added";
            meta.appendChild(badge);
        }

        body.append(heading, meta);

        if (addingKey === entry.key && !alreadyAdded) {
            const form = document.createElement("div");
            form.className = "bucket-form";
            form.dataset.role = "add-form";
            form.dataset.reportId = entry.report.id;
            form.dataset.objectIndex = String(entry.objectIndex);

            const [quantity, unit] = createQuantityFields("1", "piece");

            form.append(
                field("Quantity", quantity),
                field("Unit", unit),
                field("Unit price (Rs)", priceInput())
            );

            const actions = document.createElement("div");
            actions.className = "bucket-item-actions";

            const save = document.createElement("button");
            save.type = "button";
            save.className = "bucket-btn";
            save.dataset.action = "save-add";
            save.textContent = "Add to bucket";

            const cancel = document.createElement("button");
            cancel.type = "button";
            cancel.className = "bucket-btn-ghost";
            cancel.dataset.action = "cancel-add";
            cancel.textContent = "Cancel";

            actions.append(save, cancel);
            body.append(form, actions);

        } else {
            const actions = document.createElement("div");
            actions.className = "bucket-item-actions";

            const add = document.createElement("button");
            add.type = "button";
            add.className = alreadyAdded
                ? "bucket-btn-ghost"
                : "bucket-btn";

            add.dataset.action = "start-add";
            add.dataset.key = entry.key;
            add.textContent = alreadyAdded ? "Added" : "Add";
            add.disabled = alreadyAdded;

            actions.appendChild(add);
            body.appendChild(actions);
        }

        card.append(
            thumbnail(entry.report.image_path),
            body
        );

        container.appendChild(card);
    });
}

function renderItems() {
    const container = $("#bucket-items");

    if (!container) return;

    container.replaceChildren();

    if (!bucketItems.length) {
        empty(
            container,
            "Your Kabaria bucket is empty. Add individual objects from your analyses."
        );
        return;
    }

    bucketItems.forEach(item => {
        const report = reportById(item.waste_report_id);

        const card = document.createElement("article");
        card.className = "bucket-item";
        card.dataset.id = item.id;

        const body = document.createElement("div");
        body.className = "bucket-item-body";

        const heading = document.createElement("h3");
        heading.className = "bucket-item-title";
        heading.textContent = item.object_name || "Unknown object";

        const meta = document.createElement("div");
        meta.className = "bucket-item-meta";

        const chips = [
            item.material || "Unknown material",
            `${formatQuantity(item.quantity)} ${item.unit}`
        ];

        if (item.estimated_unit_price !== null &&
            item.estimated_unit_price !== undefined) {
            chips.push(
                `${formatPrice(item.estimated_unit_price)} / ${item.unit}`
            );
        } else {
            chips.push("Price not entered");
        }

        chips.forEach(text => {
            const chip = document.createElement("span");
            chip.className = "bucket-chip";
            chip.textContent = text;
            meta.appendChild(chip);
        });

        const total = document.createElement("p");
        total.className = "bucket-item-total";

        const totalValue = getItemTotal(item);

        total.textContent = "Estimated line value: ";

        const strong = document.createElement("strong");
        strong.textContent = formatPrice(totalValue);

        total.appendChild(strong);

        body.append(heading, meta, total);

        if (editingId === item.id) {
            const form = document.createElement("div");
            form.className = "bucket-form";
            form.dataset.role = "edit-form";

            const [quantity, unit] = createQuantityFields(
                String(item.quantity),
                item.unit
            );

            form.append(
                field("Quantity", quantity),
                field("Unit", unit),
                field(
                    "Unit price (Rs)",
                    priceInput(item.estimated_unit_price)
                )
            );

            body.appendChild(form);
        }

        const actions = document.createElement("div");
        actions.className = "bucket-item-actions";

        if (editingId === item.id) {
            const save = document.createElement("button");
            save.type = "button";
            save.className = "bucket-btn";
            save.dataset.action = "save-edit";
            save.textContent = "Save changes";

            const cancel = document.createElement("button");
            cancel.type = "button";
            cancel.className = "bucket-btn-ghost";
            cancel.dataset.action = "cancel-edit";
            cancel.textContent = "Cancel";

            actions.append(save, cancel);

        } else {
            const edit = document.createElement("button");
            edit.type = "button";
            edit.className = "bucket-btn-ghost";
            edit.dataset.action = "start-edit";
            edit.textContent = "Update";

            const remove = document.createElement("button");
            remove.type = "button";
            remove.className = "bucket-btn-danger";
            remove.dataset.action = "delete";
            remove.textContent = "Delete";

            actions.append(edit, remove);
        }

        body.appendChild(actions);

        card.append(
            thumbnail(report?.image_path),
            body
        );

        container.appendChild(card);
    });
}

function render() {
    renderStats();
    renderMaterialsChart();
    renderValueChart();
    renderItems();

    if (addOpen) {
        renderCatalog();
    }
}

async function loadBucket() {
    const accessToken = token();

    if (!accessToken) {
        throw new Error("Your session has expired. Please log in again.");
    }

    const [bucket, reportList] = await Promise.all([
        fetchBucket(accessToken),
        fetchReports(accessToken)
    ]);

    bucketItems = Array.isArray(bucket?.items)
        ? bucket.items
        : [];

    reports = Array.isArray(reportList)
        ? reportList
        : [];

    await resolveImages();

    render();
}

function setBusy(button, busy, label) {
    if (!button) return;

    button.disabled = busy;

    if (label) {
        button.textContent = label;
    }
}

async function handleClick(event) {
    const target = event.target;

    if (!(target instanceof Element)) return;

    const button = target.closest("button[data-action]");

    if (!button || !rootElement.contains(button)) return;

    const action = button.dataset.action;
    const card = button.closest("[data-id]");
    const itemId = card?.dataset.id;

    try {
        if (action === "start-add") {
            addingKey = button.dataset.key;
            renderCatalog();
            return;
        }

        if (action === "cancel-add") {
            addingKey = null;
            renderCatalog();
            return;
        }

        if (action === "save-add") {
            const form = button.closest(".bucket-catalog-card")
                ?.querySelector('[data-role="add-form"]');

            if (!form) {
                throw new Error("Could not find the item form.");
            }

            const reportId = form.dataset.reportId;
            const objectIndex = Number(form.dataset.objectIndex);

            if (!reportId || !Number.isInteger(objectIndex)) {
                throw new Error("Invalid report object information.");
            }

            if (inBucket(reportId, objectIndex)) {
                throw new Error("This object is already in your bucket.");
            }

            const payload = {
                waste_report_id: reportId,
                object_index: objectIndex,
                ...readForm(form)
            };

            setBusy(button, true, "Adding...");

            await addBucketItem(token(), payload);

            addingKey = null;

            setStatus("Item added successfully.");

            await loadBucket();

            return;
        }

        if (action === "start-edit") {
            editingId = itemId;
            renderItems();
            return;
        }

        if (action === "cancel-edit") {
            editingId = null;
            renderItems();
            return;
        }

        if (action === "save-edit") {
            const form = card?.querySelector('[data-role="edit-form"]');

            if (!form || !itemId) {
                throw new Error("Could not find the item to update.");
            }

            const payload = readForm(form);

            setBusy(button, true, "Saving...");

            await updateBucketItem(
                token(),
                itemId,
                payload
            );

            editingId = null;

            setStatus("Item updated successfully.");

            await loadBucket();

            return;
        }

        if (action === "delete") {
            if (!itemId) return;

            if (!window.confirm("Remove this item from your bucket?")) {
                return;
            }

            setBusy(button, true, "Deleting...");

            await deleteBucketItem(token(), itemId);

            if (editingId === itemId) {
                editingId = null;
            }

            setStatus("Item removed successfully.");

            await loadBucket();
        }

    } catch (error) {
        console.error("Bucket action error:", error);

        setBusy(button, false);

        setStatus(
            error.message || "Could not update the bucket.",
            true
        );
    }
}

function toggleAddPanel() {
    addOpen = !addOpen;

    const panel = $("#bucket-add-panel");
    const toggle = $("#bucket-toggle-add");

    if (panel) {
        panel.hidden = !addOpen;
    }

    if (toggle) {
        toggle.textContent = addOpen ? "Close" : "Add item";
    }

    if (addOpen) {
        renderCatalog();
    }
}

export async function mount(root, pageCtx) {
    rootElement = root;
    ctx = pageCtx;

    bucketItems = [];
    reports = [];
    editingId = null;
    addingKey = null;
    addOpen = false;
    catalogQuery = "";

    setStatus("");

    const panel = $("#bucket-add-panel");
    const toggle = $("#bucket-toggle-add");
    const search = $("#bucket-add-search");

    if (panel) panel.hidden = true;
    if (toggle) toggle.textContent = "Add item";
    if (search) search.value = "";

    on(rootElement, "click", handleClick);

    on(toggle, "click", toggleAddPanel);

    on(search, "input", event => {
        catalogQuery = event.target.value || "";
        renderCatalog();
    });

    try {
        await loadBucket();

    } catch (error) {
        console.error("Bucket loading error:", error);

        empty(
            $("#bucket-items"),
            "Unable to load your bucket. Check your connection and backend."
        );

        empty(
            $("#bucket-catalog"),
            "Unable to load objects from your reports."
        );

        setStatus(error.message || "Bucket loading failed.", true);
    }
}

export function unmount() {
    listeners.forEach(removeListener => removeListener());

    listeners = [];

    ctx = null;
    rootElement = null;

    bucketItems = [];
    reports = [];
    imageUrls = {};

    editingId = null;
    addingKey = null;
    addOpen = false;
    catalogQuery = "";
}
