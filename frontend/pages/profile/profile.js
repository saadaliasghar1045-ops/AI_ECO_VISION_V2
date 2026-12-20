// Profile page fragment: pages/profile/profile.{html,css,js}
// The dashboard shell loads the markup and css, then calls mount(root, ctx) and unmount().

import { apiRequest, fetchProfile, fetchReports, fetchBucket } from "../../js/api.js";
import { supabase } from "../../js/supabase.js";

const PROFILE_RULES = {
    username: { min: 3, max: 30 },
    full_name: { max: 100 },
    bio: { max: 250 },
    diy_preferences: { max: 1000 },
    avatarBytes: 5 * 1024 * 1024,
    avatarTypes: ["image/jpeg", "image/png", "image/webp"]
};

let pageContext = null;
let cleanup = null;

// ---------- helpers ----------

async function getFreshToken() {
    const { data } = await supabase.auth.getSession();
    if (!data.session) {
        window.location.href = "login.html";
        throw new Error("Your session has expired. Please log in again.");
    }
    return data.session.access_token;
}

function currentEmail() {
    return pageContext?.getSession?.()?.user?.email || "";
}

// browsers send textarea line breaks as CRLF, so the server counts each one as 2 characters
const normalizeText = value => (value ?? "").replace(/\r\n?/g, "\n").trim();
const serverLength = value => value.replace(/\n/g, "\r\n").length;

function profileDisplayName(profile) {
    return profile.full_name || profile.username || currentEmail().split("@")[0] || "User";
}

function formatProfileDate(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "—";
    return date.toLocaleDateString("en", { day: "numeric", month: "short", year: "numeric" });
}

function paintAvatar(element, url) {
    if (!element) return;
    element.dataset.photo = url || "";

    if (!url) {
        element.style.backgroundImage = "";
        element.classList.remove("has-photo");
        return;
    }

    // only show the photo once it has loaded, otherwise the initial would vanish for nothing
    const image = new Image();
    image.onload = () => {
        if (element.dataset.photo !== url) return;
        element.style.backgroundImage = `url("${new URL(url, location.href).href}")`;
        element.classList.add("has-photo");
    };
    image.onerror = () => {
        if (element.dataset.photo !== url) return;
        element.style.backgroundImage = "";
        element.classList.remove("has-photo");
    };
    image.src = url;
}

// ---------- view ----------

function buildView(root, profile) {
    const state = {
        profile,
        avatarFile: null,
        previewUrl: null,
        saving: false,
        active: true,
        statusTimer: null
    };

    const $ = name => root.querySelector(`[data-pf="${name}"]`);
    const fieldNames = ["full_name", "username", "bio", "diy_preferences"];
    const inputs = {
        full_name: root.querySelector("#pf-full-name"),
        username: root.querySelector("#pf-username"),
        bio: root.querySelector("#pf-bio"),
        diy_preferences: root.querySelector("#pf-diy")
    };
    const saveButton = $("save");
    const resetButton = $("reset");
    const statusBox = $("status");

    function showStatus(type, message) {
        clearTimeout(state.statusTimer);
        statusBox.textContent = message;
        statusBox.className = `pf-status is-${type}`;
        statusBox.hidden = false;
        if (type === "success") {
            state.statusTimer = setTimeout(() => { statusBox.hidden = true; }, 4500);
        }
    }

    function hideStatus() {
        clearTimeout(state.statusTimer);
        statusBox.hidden = true;
    }

    function renderIdentity() {
        const saved = state.profile;
        const name = profileDisplayName(saved);

        $("name").textContent = name;
        $("handle").textContent = saved.username ? `@${saved.username}` : "No username yet";

        const bioBox = $("bio-preview");
        const bio = normalizeText(saved.bio);
        bioBox.textContent = bio || "Add a short bio so people know who you are.";
        bioBox.classList.toggle("is-placeholder", !bio);

        $("email").textContent = currentEmail() || "No email";
        $("joined").textContent = `Joined ${formatProfileDate(saved.created_at)}`;
        $("stat-updated").textContent = formatProfileDate(saved.updated_at);

        const avatar = $("avatar");
        avatar.textContent = name.charAt(0).toUpperCase() || "U";
        paintAvatar(avatar, state.previewUrl || saved.avatar_url);
        $("photo-note").hidden = !state.avatarFile;
    }

    function fillInputs() {
        fieldNames.forEach(field => {
            inputs[field].value = state.profile[field] ? normalizeText(state.profile[field]) : "";
        });
    }

    function changedFields() {
        const changed = {};
        fieldNames.forEach(field => {
            const value = normalizeText(inputs[field].value);
            if (value !== normalizeText(state.profile[field])) changed[field] = value;
        });
        return changed;
    }

    function validate(changed) {
        const errors = {};
        const rules = PROFILE_RULES;

        if ("username" in changed) {
            const length = changed.username.length;
            if (length < rules.username.min) errors.username = `Username must be at least ${rules.username.min} characters.`;
            else if (length > rules.username.max) errors.username = `Username can be at most ${rules.username.max} characters.`;
        }
        ["full_name", "bio", "diy_preferences"].forEach(field => {
            if (field in changed && serverLength(changed[field]) > rules[field].max) {
                errors[field] = `Please keep this under ${rules[field].max} characters.`;
            }
        });
        return errors;
    }

    function refreshControls() {
        const changed = changedFields();
        const errors = validate(changed);
        const dirty = Object.keys(changed).length > 0 || Boolean(state.avatarFile);

        fieldNames.forEach(field => {
            const length = serverLength(normalizeText(inputs[field].value));
            const counter = root.querySelector(`[data-count="${field}"]`);
            const max = PROFILE_RULES[field].max;
            counter.textContent = `${length}/${max}`;
            counter.classList.toggle("is-over", length > max);

            const errorBox = root.querySelector(`[data-error="${field}"]`);
            errorBox.textContent = errors[field] || "";
            errorBox.hidden = !errors[field];
            root.querySelector(`[data-field="${field}"]`).classList.toggle("is-invalid", Boolean(errors[field]));
        });

        saveButton.disabled = state.saving || !dirty || Object.keys(errors).length > 0;
        resetButton.disabled = state.saving || !dirty;
        $("save-label").textContent = state.saving ? "Saving..." : "Save changes";
    }

    function dropAvatarSelection() {
        if (state.previewUrl) URL.revokeObjectURL(state.previewUrl);
        state.previewUrl = null;
        state.avatarFile = null;
    }

    function chooseAvatar(file) {
        if (!file) return;

        if (!PROFILE_RULES.avatarTypes.includes(file.type)) {
            showStatus("error", "Only JPEG, PNG and WEBP images are allowed.");
            return;
        }
        if (file.size > PROFILE_RULES.avatarBytes) {
            showStatus("error", "Image must be 5MB or smaller.");
            return;
        }

        hideStatus();
        dropAvatarSelection();
        state.avatarFile = file;
        state.previewUrl = URL.createObjectURL(file);
        renderIdentity();
        refreshControls();
    }

    async function submit(event) {
        event.preventDefault();
        if (state.saving) return;

        const changed = changedFields();
        if (Object.keys(validate(changed)).length) return;
        if (!Object.keys(changed).length && !state.avatarFile) return;

        state.saving = true;
        hideStatus();
        refreshControls();

        const body = new FormData();
        Object.entries(changed).forEach(([field, value]) => body.append(field, value));
        if (state.avatarFile) body.append("avatar", state.avatarFile);

        try {
            const token = await getFreshToken();
            const updated = await apiRequest("/profile/me", { method: "PATCH", token, body });

            window.dispatchEvent(new CustomEvent("ecovision:profile-updated", { detail: { profile: updated } }));
            if (!state.active) return;

            state.profile = updated;
            dropAvatarSelection();
            fillInputs();
            renderIdentity();
            showStatus("success", "Your profile has been updated.");
        } catch (error) {
            if (state.active) showStatus("error", String(error.message || "Could not update profile.").split("\n")[0]);
        } finally {
            state.saving = false;
            if (state.active) refreshControls();
        }
    }

    async function loadStats() {
        try {
            const token = await getFreshToken();
            const [reports, bucket] = await Promise.allSettled([fetchReports(token), fetchBucket(token)]);
            if (!state.active) return;

            $("stat-reports").textContent = reports.status === "fulfilled" && Array.isArray(reports.value)
                ? reports.value.length : "—";
            $("stat-bucket").textContent = bucket.status === "fulfilled" && Array.isArray(bucket.value?.items)
                ? bucket.value.items.length : "—";
        } catch (error) {
            console.error("Profile stats error:", error);
        }
    }

    fieldNames.forEach(field => inputs[field].addEventListener("input", () => {
        if (!state.saving) hideStatus();
        refreshControls();
    }));

    $("form").addEventListener("submit", submit);
    $("avatar-btn").addEventListener("click", () => $("avatar-input").click());
    $("avatar-input").addEventListener("change", event => {
        chooseAvatar(event.target.files[0]);
        event.target.value = "";
    });
    $("photo-undo").addEventListener("click", () => {
        dropAvatarSelection();
        renderIdentity();
        refreshControls();
    });
    resetButton.addEventListener("click", () => {
        dropAvatarSelection();
        fillInputs();
        hideStatus();
        renderIdentity();
        refreshControls();
    });

    fillInputs();
    renderIdentity();
    refreshControls();
    loadStats();

    return () => {
        state.active = false;
        clearTimeout(state.statusTimer);
        if (state.previewUrl) URL.revokeObjectURL(state.previewUrl);
    };
}

// ---------- page lifecycle (called by the dashboard shell) ----------

export async function mount(root, ctx) {
    pageContext = ctx;
    const profile = await fetchProfile(await getFreshToken());
    cleanup = buildView(root, profile);
}

export function unmount() {
    if (cleanup) cleanup();
    cleanup = null;
    pageContext = null;
}
