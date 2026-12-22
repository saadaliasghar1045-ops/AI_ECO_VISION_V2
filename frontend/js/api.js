import { supabase, checkSession } from "./supabase.js";

const API_BASE_URL = "https://aiecovision-production.up.railway.app";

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

async function sendRequest(path, { method = "GET", token, body, headers } = {}, retried = false) {
    const requestHeaders = new Headers(headers || {});
    if (token) requestHeaders.set("Authorization", `Bearer ${token}`);

    const response = await fetch(`${API_BASE_URL}${path}`, {
        method,
        headers: requestHeaders,
        body
    });

    const payload = await readBody(response);

    if (response.status === 401) {
        // the token may just be old: try once more with a fresh one
        if (!retried) {
            let { data } = await supabase.auth.getSession();
            if (data.session?.access_token === token) {
                ({ data } = await supabase.auth.refreshSession());
            }
            if (data.session) {
                const fresh = data.session.access_token;
                return sendRequest(path, { method, token: fresh, body, headers }, true);
            }
        }

        // go to login only when the session is really gone, otherwise we loop
        if (await checkSession() === "signed-out") {
            redirectToLogin();
            throw new Error("Your session has expired. Please log in again.");
        }
        throw new Error("The server could not verify your login. Please try again shortly.");
    }

    if (!response.ok) {
    if (response.status === 503) {
        throw new Error(
            "EcoVision currently uses a free AI API. Due to high demand, the AI service is experiencing peak-time traffic and cannot process your request right now. Please try again in a few moments. Thank you for your patience!"
        );
    }

    throw new Error(
        parseApiError(payload, `Request failed (${response.status})`)
    );
    }

    return payload;
}

const CACHE_MS = 2 * 60 * 1000;
const PREFIX = "eco-cache:";
const memory = new Map();
const pending = new Map();
let cacheVersion = 0;

function userOf(token) {
    try {
        return JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).sub;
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
        Object.keys(sessionStorage).filter(key => key.startsWith(PREFIX)).forEach(key => sessionStorage.removeItem(key));
    } catch { /* storage unavailable */ }
}

function readSaved(key) {
    try {
        const saved = memory.get(key) || JSON.parse(sessionStorage.getItem(key));
        return saved && Date.now() - saved.time < CACHE_MS ? saved : null;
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

    // challenge questions are always asked for again
    if (path.includes("questions")) return sendRequest(path, options);

    const key = `${PREFIX}${userOf(options.token || "")}:${path}`;
    const saved = !options.fresh && readSaved(key);
    if (saved) return JSON.parse(saved.body);

    if (!pending.has(key)) {
        const startedAt = cacheVersion;
        const request = sendRequest(path, options).then(data => {
            const body = JSON.stringify(data);
            if (startedAt === cacheVersion) {
                const entry = { time: Date.now(), body };
                memory.set(key, entry);
                try {
                    sessionStorage.setItem(key, JSON.stringify(entry));
                } catch { /* too large to store: memory still has it */ }
            }
            return body;
        }).finally(() => {
            if (pending.get(key) === request) pending.delete(key);
        });
        pending.set(key, request);
    }
    return JSON.parse(await pending.get(key));
}

export async function fetchProfile(token) {
    return apiRequest("/profile/me", { token });
}

export async function fetchReports(token, { refresh = false } = {}) {
    if (reportsCache && !refresh) return reportsCache;

    const data = await apiRequest("/reports/", { token, fresh: refresh });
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


// export async function addBucketItem(token, item) {
//     return apiRequest("/bucket/", {
//         method: "POST",
//         token,
//         headers: {
//             "Content-Type": "application/json"
//         },
//         body: JSON.stringify(item)
//     });
// }

// Bucket page content 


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

