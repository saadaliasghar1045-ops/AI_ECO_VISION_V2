
import { supabase, checkSession } from "./supabase.js";

const loginForm = document.getElementById("login-form");
const signupForm = document.getElementById("signup-form");

// auto redirecting 
if (loginForm || signupForm) {
    // only leave this page if the server accepts the saved session
    if (await checkSession() === "valid") {
        window.location.replace("dashboard.html#home");
    }
}

const message = document.getElementById("auth-message");
const submitButton = document.getElementById("submit-btn");
const originalButtonText = submitButton ? submitButton.textContent.trim() : "";

document.getElementById("theme-toggle")?.addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    localStorage.setItem("ecovision-theme", next);
});

function showMessage(text, type) {
    if (!message) return;
    message.textContent = text;
    message.className = `auth-message ${type}`;
}

function setLoading(loading) {
    if (!submitButton) return;
    submitButton.disabled = loading;
    submitButton.textContent = loading ? "Please wait..." : originalButtonText;
}

document.querySelectorAll(".toggle-password").forEach(button => {
    button.addEventListener("click", () => {
        const input = document.getElementById(button.dataset.target);
        const icon = button.querySelector(".eye-icon");
        if (!input) return;

        const showPassword = input.type === "password";
        input.type = showPassword ? "text" : "password";

        if (icon) {
            icon.src = showPassword
                ? "../assets/icons/eye-off.svg"
                : "../assets/icons/eye.svg";
        }

        button.setAttribute("aria-label", showPassword ? "Hide password" : "Show password");
        button.setAttribute("aria-pressed", String(showPassword));
    });
});

// LOGIN
if (loginForm) {
    loginForm.addEventListener("submit", async event => {
        event.preventDefault();

        const email = document.getElementById("email").value.trim();
        const password = document.getElementById("password").value;

        setLoading(true);
        if (message) message.className = "auth-message";

        try {
            const { error } = await supabase.auth.signInWithPassword({
                email,
                password
            });

            if (error) throw error;

            showMessage("Login successful! Redirecting...", "success");
            window.location.href = "dashboard.html#home";

        } catch (error) {
            const errorMessage = error.message || "Login failed.";

            if (errorMessage.toLowerCase().includes("email not confirmed")) {
                showMessage(
                    "Please confirm your email address before logging in.",
                    "error"
                );
            } else {
                showMessage(errorMessage, "error");
            }
        } finally {
            setLoading(false);
        }
    });
}

// SIGNUP
if (signupForm) {
    signupForm.addEventListener("submit", async event => {
        event.preventDefault();

        const fullName = document.getElementById("full-name").value.trim();
        const email = document.getElementById("email").value.trim();
        const password = document.getElementById("password").value;

        if (!fullName) {
            showMessage("Please enter your full name.", "error");
            return;
        }

        setLoading(true);
        if (message) message.className = "auth-message";

        try {
            const { data, error } = await supabase.auth.signUp({
                email,
                password,
                options: {
                    data: { full_name: fullName },
                    emailRedirectTo: new URL("login.html", window.location.href).href
                }
            });

            if (error) throw error;

            if (data.user && data.user.identities?.length === 0) {
                showMessage(
                    "You already have an account. Please sign in instead.",
                    "error"
                );
                return;
            }

            if (data.session) {
                showMessage("Account created! Redirecting...", "success");
                window.location.href = "dashboard.html#home";
            } else {
                showMessage(
                    "Account created! Please check your email to confirm your account before signing in.",
                    "success"
                );
                signupForm.reset();
            }

        } catch (error) {
            showMessage(error.message || "Signup failed.", "error");
        } finally {
            setLoading(false);
        }
    });
}


// API CONFIGURATION
const API_BASE_URL = "http://127.0.0.1:8000";

let reportsCache = null;

export function getApiBase() {
    return API_BASE_URL;
}

function redirectToLogin() {
    window.location.href = "login.html";
}

export function parseApiError(payload, fallback) {
    if (!payload) return fallback;

    const detail = payload.detail;

    if (typeof detail === "string" && detail.trim()) return detail;

    if (Array.isArray(detail) && detail.length) {
        const first = detail[0];
        if (typeof first === "string") return first;
        if (first && (first.msg || first.message)) return first.msg || first.message;
    }

    if (typeof payload.message === "string") return payload.message;

    return fallback;
}

async function readBody(response) {
    const text = await response.text();

    if (!text) return null;

    try {
        return JSON.parse(text);
    } catch {
        return { detail: text };
    }
}

async function sendRequest(path, { method = "GET", token, body, headers } = {}) {
    const requestHeaders = new Headers(headers || {});

    if (token) {
        requestHeaders.set("Authorization", `Bearer ${token}`);
    }

    const response = await fetch(`${API_BASE_URL}${path}`, {
        method,
        headers: requestHeaders,
        body
    });

    const payload = await readBody(response);

    if (response.status === 401) {
        redirectToLogin();
        throw new Error("Your session has expired. Please log in again.");
    }

    if (!response.ok) {
        throw new Error(parseApiError(payload, `Request failed (${response.status})`));
    }

    return payload;
}


// API CACHE
const CACHE_MS = 2 * 60 * 1000;
const PREFIX = "eco-cache:";
const memory = new Map();
const pending = new Map();
let cacheVersion = 0;

function userOf(token) {
    try {
        return JSON.parse(
            atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))
        ).sub;
    } catch {
        return token;
    }
}

export function clearApiCache() {
    cacheVersion++;
    reportsCache = null;
    memory.clear();
    pending.clear();

    try {
        Object.keys(sessionStorage)
            .filter(key => key.startsWith(PREFIX))
            .forEach(key => sessionStorage.removeItem(key));
    } catch { /* storage unavailable */ }
}

function readSaved(key) {
    try {
        const saved = memory.get(key) || JSON.parse(sessionStorage.getItem(key));

        return saved && Date.now() - saved.time < CACHE_MS
            ? saved
            : null;
    } catch {
        return null;
    }
}

export async function apiRequest(path, options = {}) {
    if (options.method && options.method !== "GET") {
        clearApiCache();

        try {
            return await sendRequest(path, options);
        } finally {
            clearApiCache();
        }
    }

    // Challenge questions are always fetched again.
    if (path.includes("questions")) {
        return sendRequest(path, options);
    }

    const key = `${PREFIX}${userOf(options.token || "")}:${path}`;
    const saved = !options.fresh && readSaved(key);

    if (saved) {
        return JSON.parse(saved.body);
    }

    if (!pending.has(key)) {
        const startedAt = cacheVersion;

        const request = sendRequest(path, options)
            .then(data => {
                const body = JSON.stringify(data);

                if (startedAt === cacheVersion) {
                    const entry = { time: Date.now(), body };

                    memory.set(key, entry);

                    try {
                        sessionStorage.setItem(key, JSON.stringify(entry));
                    } catch { /* too large to store: memory still has it */ }
                }

                return body;
            })
            .finally(() => {
                if (pending.get(key) === request) {
                    pending.delete(key);
                }
            });

        pending.set(key, request);
    }

    return JSON.parse(await pending.get(key));
}


// PROFILE
export async function fetchProfile(token) {
    return apiRequest("/profile/me", { token });
}


// REPORTS
export async function fetchReports(token, { refresh = false } = {}) {
    if (reportsCache && !refresh) {
        return reportsCache;
    }

    const data = await apiRequest("/reports/", {
        token,
        fresh: refresh
    });

    reportsCache = Array.isArray(data) ? data : [];

    return reportsCache;
}

export function peekReports() {
    return reportsCache;
}

export function clearReportsCache() {
    reportsCache = null;
}

export async function analyzeImage(token, file) {
    const formData = new FormData();
    formData.append("file", file);

    const result = await apiRequest("/reports/analyze", {
        method: "POST",
        token,
        body: formData
    });

    reportsCache = null;

    return result;
}


// KABARIA BUCKET
export async function fetchBucket(token) {
    return apiRequest("/bucket/", { token });
}

export async function addBucketItem(token, payload) {
    return apiRequest("/bucket/", {
        method: "POST",
        token,
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify(payload)
    });
}

export async function updateBucketItem(token, itemId, payload) {
    return apiRequest(`/bucket/${itemId}`, {
        method: "PATCH",
        token,
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify(payload)
    });
}

export async function deleteBucketItem(token, itemId) {
    return apiRequest(`/bucket/${itemId}`, {
        method: "DELETE",
        token
    });
}
