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

export async function apiRequest(path, { method = "GET", token, body, headers } = {}) {
    const requestHeaders = new Headers(headers || {});
    if (token) requestHeaders.set("Authorization", `Bearer ${token}`);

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

export async function fetchProfile(token) {
    return apiRequest("/profile/me", { token });
}

export async function fetchReports(token, { refresh = false } = {}) {
    if (reportsCache && !refresh) return reportsCache;

    const data = await apiRequest("/reports/", { token });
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

