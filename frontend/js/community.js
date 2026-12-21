import { supabase } from "./supabase.js";
import { apiRequest } from "./api.js";

const $ = id => document.getElementById(id);
const layout = $("app-layout"), stage = $("page-stage"), modal = $("modal");
const links = document.querySelectorAll(".nav-link[data-page]");
const root = new URL("../pages/community/", import.meta.url);
const isMobile = () => window.innerWidth <= 650;
let loadId = 0;

const esc = value => String(value ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

function avatar(person) {
    const name = person?.full_name || person?.username || "Eco member";
    const url = person?.avatar_url || (person?.avatar_path
        ? supabase.storage.from("profile-images").getPublicUrl(person.avatar_path).data.publicUrl : "");
    return `<span class="c-avatar">${esc(name.charAt(0).toUpperCase())}${url ? `<img src="${esc(url)}" alt="" onerror="this.remove()">` : ""}</span>`;
}

async function session() {
    const { data } = await supabase.auth.getSession();
    if (!data.session) {
        location.href = "login.html";
        throw new Error("Please log in again.");
    }
    return data.session;
}

const api = async (path, options = {}) =>
    apiRequest(path, { ...options, token: (await session()).access_token });

function openModal(html) {
    $("modal-body").innerHTML = html;
    if (!modal.open) modal.showModal();
    return $("modal-body");
}

async function show() {
    const link = [...links].find(l => l.dataset.page === location.hash.slice(1)) || links[0];
    const name = link.dataset.page;
    const id = ++loadId;
    links.forEach(l => l.classList.toggle("active", l === link));
    $("page-title").textContent = link.title;
    modal.close();
    if (isMobile()) layout.classList.add("sidebar-collapsed");
    stage.innerHTML = `<p class="empty-state">Loading...</p>`;
    try {
        const response = await fetch(new URL(`${name}/${name}.html`, root), { cache: "no-cache" });
        if (!response.ok) throw new Error("This page could not be loaded.");
        const markup = await response.text();
        const page = await import(new URL(`${name}/${name}.js?v=4`, root).href);
        if (id !== loadId) return;
        const view = document.createElement("div");
        view.className = "c-view";
        view.innerHTML = markup;
        await page.mount(view, { api, esc, avatar, openModal });
        if (id === loadId) stage.replaceChildren(view);
    } catch (error) {
        if (id === loadId) stage.innerHTML = `<p class="empty-state">${esc(error.message)}</p>`;
    }
}

const collapse = value => layout.classList.toggle("sidebar-collapsed", value);
collapse(isMobile() || localStorage.getItem("ecovision-sidebar-collapsed") === "true");
$("sidebar-toggle").addEventListener("click", () => {
    const value = !layout.classList.contains("sidebar-collapsed");
    collapse(value);
    if (!isMobile()) localStorage.setItem("ecovision-sidebar-collapsed", value);
});
$("menu-toggle").addEventListener("click", () => collapse(false));
$("theme-toggle").addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    localStorage.setItem("ecovision-theme", next);
});
$("logout-btn").addEventListener("click", async () => {
    await supabase.auth.signOut();
    location.href = "login.html";
});
modal.querySelector(".c-close").addEventListener("click", () => modal.close());
$("topbar-date").textContent = new Date().toLocaleDateString("en", { weekday: "long", day: "numeric", month: "long" });

session().then(async ({ user }) => {
    const profile = await api("/profile/me").catch(() => ({}));
    const name = profile.full_name || profile.username || user.email.split("@")[0];
    $("sidebar-name").textContent = name;
    $("sidebar-email").textContent = user.email;
    for (const el of [$("user-avatar"), $("top-avatar")]) {
        el.textContent = name.charAt(0).toUpperCase();
        if (profile.avatar_url) {
            el.style.backgroundImage = `url("${profile.avatar_url}")`;
            el.classList.add("has-photo");
        }
    }
});
document.querySelectorAll('a[href^="dashboard.html#"]').forEach(link => link.addEventListener("click", () => {
    sessionStorage.setItem("ecovision-page", link.getAttribute("href").split("#")[1]);
}));
window.addEventListener("hashchange", show);
show();
