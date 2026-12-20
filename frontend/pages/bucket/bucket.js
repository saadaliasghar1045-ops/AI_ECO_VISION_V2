import {
    addBucketItem,
    deleteBucketItem,
    fetchBucket,
    fetchReports,
    updateBucketItem
} from "../../js/api.js";
import { supabase } from "../../js/supabase.js";

const UNITS = ["piece", "kg", "g"];
const VALUE_COLORS = ["var(--chart-yes)", "var(--blue)", "var(--leaf)", "var(--chart-unknown)"];

let ctx = null;
let listeners = [];
let bucketItems = [];
let reports = [];
let imageUrls = {};
let editingId = null;
let addingKey = null;
let addOpen = false;
let catalogQuery = "";

function on(el, type, handler) {
    if (!el) return;
    el.addEventListener(type, handler);
    listeners.push(() => el.removeEventListener(type, handler));
}

function token() {
    return ctx?.getSession()?.access_token;
}

function asNumber(value) {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
}

function formatPrice(value) {
    const n = asNumber(value);
    if (n == null) return "—";
    return `Rs ${n.toLocaleString("en-PK", { maximumFractionDigits: 2 })}`;
}

function uniqueMaterials(items) {
    return new Set(items.map(item => (item.material || "").trim()).filter(Boolean));
}

function itemKey(reportId, objectIndex) {
    return `${reportId}:${objectIndex}`;
}

function setStatus(text) {
    const el = document.getElementById("bucket-status");
    if (el) el.textContent = text || "";
}

function empty(container, text) {
    if (!container) return;
    container.replaceChildren();
    const p = document.createElement("p");
    p.className = "empty-state";
    p.textContent = text;
    container.appendChild(p);
}

function field(labelText, control) {
    const wrap = document.createElement("label");
    wrap.className = "bucket-field";
    const label = document.createElement("span");
    label.textContent = labelText;
    wrap.append(label, control);
    return wrap;
}

function quantityInput(value = "1") {
    const input = document.createElement("input");
    input.type = "number";
    input.min = "0.01";
    input.step = "0.01";
    input.name = "quantity";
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
        if (unit === value) option.selected = true;
        select.appendChild(option);
    });
    return select;
}

function priceInput(value = "") {
    const input = document.createElement("input");
    input.type = "number";
    input.min = "0";
    input.step = "0.01";
    input.name = "estimated_unit_price";
    input.value = value;
    input.placeholder = "Optional";
    return input;
}

function readForm(root) {
    const quantity = asNumber(root.querySelector('[name="quantity"]')?.value);
    const unit = root.querySelector('[name="unit"]')?.value || "piece";
    const priceRaw = root.querySelector('[name="estimated_unit_price"]')?.value;
    const price = priceRaw === "" || priceRaw == null ? null : asNumber(priceRaw);

    if (quantity == null || quantity <= 0) {
        throw new Error("Enter a quantity greater than 0.");
    }
    if (!UNITS.includes(unit)) {
        throw new Error("Choose a valid unit.");
    }
    if (priceRaw && (price == null || price < 0)) {
        throw new Error("Enter a valid unit price, or leave it blank.");
    }

    return {
        quantity,
        unit,
        estimated_unit_price: price
    };
}

function thumbnail(path) {
    const frame = document.createElement("div");
    const url = path ? imageUrls[path] : null;
    if (url) {
        frame.className = "bucket-thumb";
        const img = document.createElement("img");
        img.src = url;
        img.alt = "Analyzed waste image";
        frame.appendChild(img);
        return frame;
    }
    frame.className = "bucket-thumb is-empty";
    frame.textContent = "No image";
    return frame;
}

async function resolveImages() {
    const paths = new Set();
    reports.forEach(report => {
        if (report.image_path) paths.add(report.image_path);
    });

    const missing = [...paths].filter(path => !(path in imageUrls));
    if (!missing.length) return;

    const results = await Promise.all(missing.map(async path => {
        const { data, error } = await supabase.storage
            .from("waste-images")
            .createSignedUrl(path, 60 * 60);
        return [path, error ? null : data?.signedUrl || null];
    }));

    results.forEach(([path, url]) => {
        imageUrls[path] = url;
    });
}

function reportById(id) {
    return reports.find(report => report.id === id);
}

function inBucket(reportId, objectIndex) {
    return bucketItems.some(item => (
        item.waste_report_id === reportId && item.object_index === objectIndex
    ));
}

function catalogEntries() {
    const query = catalogQuery.trim().toLowerCase();
    const entries = [];

    reports.forEach(report => {
        const objects = Array.isArray(report.detected_objects) ? report.detected_objects : [];
        objects.forEach((object, objectIndex) => {
            const name = object.object_name || "Unknown object";
            const material = object.material || "Unknown";
            const haystack = `${name} ${material}`.toLowerCase();
            if (query && !haystack.includes(query)) return;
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
    const count = document.getElementById("bucket-item-count");
    const total = document.getElementById("bucket-total-price");
    const materials = document.getElementById("bucket-material-count");
    if (count) count.textContent = String(bucketItems.length);
    if (total) total.textContent = formatPrice(bucketItems.reduce((sum, item) => sum + (asNumber(item.estimated_total) || 0), 0));
    if (materials) materials.textContent = String(uniqueMaterials(bucketItems).size);
}

function renderMaterialsChart() {
    const container = document.getElementById("bucket-materials-chart");
    if (!container) return;
    container.replaceChildren();

    const counts = new Map();
    bucketItems.forEach(item => {
        const name = item.material || "Unknown";
        counts.set(name, (counts.get(name) || 0) + 1);
    });

    const entries = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 7);
    if (!entries.length) {
        const p = document.createElement("p");
        p.className = "chart-empty";
        p.textContent = "Add items to see material mix.";
        container.appendChild(p);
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
        fill.style.width = `${Math.max(8, (count / max) * 100)}%`;
        track.appendChild(fill);
        const value = document.createElement("strong");
        value.className = "bar-value";
        value.textContent = count;
        row.append(label, track, value);
        container.appendChild(row);
    });
}

function renderValueChart() {
    const container = document.getElementById("bucket-value-chart");
    if (!container) return;
    container.replaceChildren();

    const totals = new Map();
    bucketItems.forEach(item => {
        const value = asNumber(item.estimated_total);
        if (value == null || value <= 0) return;
        const name = item.material || "Unknown";
        totals.set(name, (totals.get(name) || 0) + value);
    });

    const ranked = [...totals.entries()].sort((a, b) => b[1] - a[1]);
    const top = ranked.slice(0, 3);
    const rest = ranked.slice(3).reduce((sum, entry) => sum + entry[1], 0);
    if (rest > 0) top.push(["Other", rest]);

    const grand = top.reduce((sum, entry) => sum + entry[1], 0);
    if (!grand) {
        const p = document.createElement("p");
        p.className = "chart-empty";
        p.textContent = "Add priced items to see value share.";
        container.appendChild(p);
        return;
    }

    let cursor = 0;
    const stops = [];
    top.forEach((entry, index) => {
        cursor += (entry[1] / grand) * 100;
        stops.push(`${VALUE_COLORS[index]} ${cursor}%`);
    });

    const layout = document.createElement("div");
    layout.className = "donut-layout";

    const donut = document.createElement("div");
    donut.className = "donut";
    donut.style.background = `conic-gradient(${VALUE_COLORS[0]} 0%, ${stops.join(", ")})`;
    donut.setAttribute("role", "img");
    donut.setAttribute("aria-label", "Bucket value by material");

    const center = document.createElement("div");
    center.className = "donut-center";
    const percent = document.createElement("strong");
    percent.textContent = formatPrice(grand);
    const caption = document.createElement("span");
    caption.textContent = "priced value";
    center.append(percent, caption);
    donut.appendChild(center);

    const legend = document.createElement("ul");
    legend.className = "donut-legend";
    top.forEach((entry, index) => {
        const item = document.createElement("li");
        const dot = document.createElement("span");
        dot.className = "dot";
        dot.style.background = VALUE_COLORS[index];
        const name = document.createElement("span");
        name.textContent = entry[0];
        const count = document.createElement("b");
        count.textContent = formatPrice(entry[1]);
        item.append(dot, name, count);
        legend.appendChild(item);
    });

    layout.append(donut, legend);
    container.appendChild(layout);
}

function renderCatalog() {
    const container = document.getElementById("bucket-catalog");
    if (!container) return;
    container.replaceChildren();

    const entries = catalogEntries();
    if (!reports.length) {
        empty(container, "No analyses yet. Analyze waste first, then add individual objects here.");
        return;
    }
    if (!entries.length) {
        empty(container, "No matching objects found.");
        return;
    }

    entries.forEach(entry => {
        const card = document.createElement("article");
        card.className = "bucket-catalog-card";

        const body = document.createElement("div");
        body.className = "bucket-item-body";

        const top = document.createElement("div");
        top.className = "bucket-item-top";
        const heading = document.createElement("h3");
        heading.textContent = entry.object.object_name || "Unknown object";
        top.appendChild(heading);

        const meta = document.createElement("div");
        meta.className = "bucket-item-meta";
        const material = document.createElement("span");
        material.className = "bucket-chip";
        material.textContent = entry.object.material || "Unknown";
        meta.appendChild(material);

        if (inBucket(entry.report.id, entry.objectIndex)) {
            const badge = document.createElement("span");
            badge.className = "bucket-chip";
            badge.textContent = "In bucket";
            meta.appendChild(badge);
        }

        body.append(top, meta);

        if (addingKey === entry.key) {
            const form = document.createElement("div");
            form.className = "bucket-form";
            form.dataset.role = "add-form";
            form.dataset.reportId = entry.report.id;
            form.dataset.objectIndex = String(entry.objectIndex);
            form.append(
                field("Quantity", quantityInput("1")),
                field("Unit", unitSelect("piece")),
                field("Unit price", priceInput(""))
            );
            body.appendChild(form);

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
            body.appendChild(actions);
        } else {
            const actions = document.createElement("div");
            actions.className = "bucket-item-actions";
            const add = document.createElement("button");
            add.type = "button";
            add.className = "bucket-btn";
            add.dataset.action = "start-add";
            add.dataset.key = entry.key;
            add.textContent = "Add";
            actions.appendChild(add);
            body.appendChild(actions);
        }

        card.append(thumbnail(entry.report.image_path), body);
        container.appendChild(card);
    });
}

function renderItems() {
    const container = document.getElementById("bucket-items");
    if (!container) return;
    container.replaceChildren();

    if (!bucketItems.length) {
        empty(container, "Your kabaria bucket is empty. Add individual objects from your analyses.");
        return;
    }

    bucketItems.forEach(item => {
        const report = reportById(item.waste_report_id);
        const card = document.createElement("article");
        card.className = "bucket-item";
        card.dataset.id = item.id;

        const body = document.createElement("div");
        body.className = "bucket-item-body";

        const top = document.createElement("div");
        top.className = "bucket-item-top";
        const heading = document.createElement("h3");
        heading.textContent = item.object_name || "Unknown object";
        top.appendChild(heading);

        const meta = document.createElement("div");
        meta.className = "bucket-item-meta";
        [
            item.material || "Unknown",
            `${item.quantity} ${item.unit}`,
            item.estimated_unit_price != null ? `${formatPrice(item.estimated_unit_price)} / ${item.unit}` : "Unpriced"
        ].forEach(text => {
            const chip = document.createElement("span");
            chip.className = "bucket-chip";
            chip.textContent = text;
            meta.appendChild(chip);
        });

        const total = document.createElement("p");
        total.className = "bucket-item-total";
        total.append("Line total: ");
        const strong = document.createElement("strong");
        strong.textContent = formatPrice(item.estimated_total);
        total.appendChild(strong);

        body.append(top, meta, total);

        if (editingId === item.id) {
            const form = document.createElement("div");
            form.className = "bucket-form";
            form.dataset.role = "edit-form";
            form.append(
                field("Quantity", quantityInput(String(item.quantity))),
                field("Unit", unitSelect(item.unit)),
                field("Unit price", priceInput(item.estimated_unit_price ?? ""))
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
            save.textContent = "Save";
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
        card.append(thumbnail(report?.image_path), body);
        container.appendChild(card);
    });
}

function render() {
    renderStats();
    renderMaterialsChart();
    renderValueChart();
    renderItems();
    if (addOpen) renderCatalog();
}

async function loadBucket() {
    const access = token();
    if (!access) return;

    const [bucket, reportList] = await Promise.all([
        fetchBucket(access),
        fetchReports(access)
    ]);

    bucketItems = Array.isArray(bucket?.items) ? bucket.items : [];
    reports = Array.isArray(reportList) ? reportList : [];
    await resolveImages();
    render();
}

function setBusy(button, busy, label) {
    if (!button) return;
    button.disabled = busy;
    if (label) button.textContent = label;
}

async function handleClick(event) {
    const button = event.target.closest("button[data-action]");
    if (!button) return;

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
            const form = button.closest(".bucket-catalog-card")?.querySelector('[data-role="add-form"]');
            if (!form) return;
            const payload = {
                waste_report_id: form.dataset.reportId,
                object_index: Number(form.dataset.objectIndex),
                ...readForm(form)
            };
            setBusy(button, true, "Adding...");
            await addBucketItem(token(), payload);
            addingKey = null;
            setStatus("Item added");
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
            if (!form || !itemId) return;
            setBusy(button, true, "Saving...");
            await updateBucketItem(token(), itemId, readForm(form));
            editingId = null;
            setStatus("Item updated");
            await loadBucket();
            return;
        }

        if (action === "delete") {
            if (!itemId) return;
            if (!window.confirm("Remove this item from the bucket?")) return;
            setBusy(button, true, "Deleting...");
            await deleteBucketItem(token(), itemId);
            if (editingId === itemId) editingId = null;
            setStatus("Item deleted");
            await loadBucket();
        }
    } catch (error) {
        console.error("Bucket action error:", error);
        setBusy(button, false, button.dataset.action === "save-add" ? "Add to bucket" : button.dataset.action === "save-edit" ? "Save" : "Delete");
        setStatus(error.message || "Could not update the bucket.");
    }
}

function toggleAddPanel() {
    addOpen = !addOpen;
    const panel = document.getElementById("bucket-add-panel");
    const toggle = document.getElementById("bucket-toggle-add");
    if (panel) panel.hidden = !addOpen;
    if (toggle) toggle.textContent = addOpen ? "Close" : "Add item";
    if (addOpen) renderCatalog();
}

export async function mount(root, pageCtx) {
    ctx = pageCtx;
    addOpen = false;
    addingKey = null;
    editingId = null;
    catalogQuery = "";
    setStatus("");

    on(root, "click", handleClick);
    on(document.getElementById("bucket-toggle-add"), "click", toggleAddPanel);
    on(document.getElementById("bucket-add-search"), "input", event => {
        catalogQuery = event.target.value || "";
        renderCatalog();
    });

    try {
        await loadBucket();
    } catch (error) {
        console.error("Bucket loading error:", error);
        empty(
            document.getElementById("bucket-items"),
            "Unable to load the bucket. Make sure your backend is running."
        );
        empty(
            document.getElementById("bucket-catalog"),
            "Unable to load objects from reports."
        );
    }
}

export function unmount() {
    listeners.forEach(off => off());
    listeners = [];
    ctx = null;
    bucketItems = [];
    reports = [];
    imageUrls = {};
    editingId = null;
    addingKey = null;
    addOpen = false;
    catalogQuery = "";
}
