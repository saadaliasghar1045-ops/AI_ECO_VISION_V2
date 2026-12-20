import { supabase } from "./supabase.js";
import { fetchProfile } from "./api.js";

const logoutButton = document.getElementById("logout-btn");
const appLayout = document.getElementById("app-layout");
const sidebarToggle = document.getElementById("sidebar-toggle");
const sidebar = document.querySelector(".sidebar");
const pageStage = document.getElementById("page-stage");
const pageTitle = document.getElementById("page-title");
const navLinks = document.querySelectorAll(".nav-link[data-page]");

const PAGE_ROOT = new URL("../pages/", import.meta.url);

let currentSession = null;
let currentPage = null;
let currentModule = null;
let loadToken = 0;
const loadedCss = new Map();

function setSidebarState(collapsed, persist = true) {
    appLayout.classList.toggle("sidebar-collapsed", collapsed);
    sidebarToggle.setAttribute("aria-expanded", String(!collapsed));
    sidebarToggle.setAttribute("aria-label", collapsed ? "Expand sidebar" : "Collapse sidebar");
    sidebarToggle.title = collapsed ? "Expand sidebar" : "Collapse sidebar";
    if (persist) localStorage.setItem("ecovision-sidebar-collapsed", String(collapsed));
}

const isMobile = () => window.innerWidth <= 650;

if (appLayout && sidebar && sidebarToggle) {
    const savedState = localStorage.getItem("ecovision-sidebar-collapsed");
    setSidebarState(isMobile() ? true : savedState === "true", !isMobile());

    document.addEventListener("click", event => {
        if (isMobile() && !appLayout.classList.contains("sidebar-collapsed") && !sidebar.contains(event.target)) {
            setSidebarState(true, false);
        }
    });

    document.getElementById("menu-toggle")?.addEventListener("click", event => {
        event.stopPropagation();
        setSidebarState(false, false);
    });

    sidebarToggle.addEventListener("click", event => {
        event.stopPropagation();
        setSidebarState(!appLayout.classList.contains("sidebar-collapsed"), !isMobile());
    });

    window.addEventListener("resize", () => {
        const collapsed = isMobile()
            || localStorage.getItem("ecovision-sidebar-collapsed") === "true";
        setSidebarState(collapsed, false);
    });
}

const themeToggle = document.getElementById("theme-toggle");
themeToggle?.addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    localStorage.setItem("ecovision-theme", next);
});

const pageTitles = {};
navLinks.forEach(link => {
    pageTitles[link.dataset.page] = link.querySelector("span")?.textContent?.trim()
        || link.dataset.page;
});

function knownPages() {
    return [...navLinks].map(link => link.dataset.page).filter(Boolean);
}

function pageAssets(pageName) {
    return {
        html: new URL(`${pageName}/${pageName}.html`, PAGE_ROOT).href,
        css: new URL(`${pageName}/${pageName}.css`, PAGE_ROOT).href,
        js: new URL(`${pageName}/${pageName}.js`, PAGE_ROOT).href
    };
}

function attachPageCss(pageName, href) {
    if (loadedCss.has(pageName)) return;

    const existing = [...document.querySelectorAll("link[rel='stylesheet']")].find(link => {
        return link.href === href || link.getAttribute("href")?.includes(`/${pageName}/${pageName}.css`);
    });
    if (existing) {
        loadedCss.set(pageName, existing);
        return;
    }

    const dashLink = document.querySelector('link[href*="dashboard.css"]');
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = href;
    link.dataset.pageCss = pageName;

    // page sheets go in before the shell theme so the refresh rules still win
    if (dashLink) dashLink.parentNode.insertBefore(link, dashLink);
    else document.head.appendChild(link);

    loadedCss.set(pageName, link);
}

function getPageContext() {
    return {
        session: currentSession,
        getSession: () => currentSession,
        navigate: name => showPage(name),
        isMobile
    };
}

async function unmountCurrent() {
    if (currentModule && typeof currentModule.unmount === "function") {
        try {
            await currentModule.unmount();
        } catch (error) {
            console.error("Page cleanup error:", error);
        }
    }
    currentModule = null;
}

function bindInPageLinks(root) {
    root.querySelectorAll("[data-page-link]").forEach(link => {
        link.addEventListener("click", event => {
            event.preventDefault();
            showPage(link.dataset.pageLink);
            if (isMobile()) setSidebarState(true, false);
        });
    });
}

async function showPage(pageName, updateHash = true) {
    const pages = knownPages();
    if (!pages.includes(pageName)) pageName = pages[0] || "overview";

    navLinks.forEach(link => link.classList.toggle("active", link.dataset.page === pageName));
    if (pageTitle) pageTitle.textContent = pageTitles[pageName] || pageName;

    if (updateHash && location.hash !== `#${pageName}`) {
        history.replaceState(null, "", `#${pageName}`);
    }

    if (pageName === currentPage && pageStage.children.length) return;

    const token = ++loadToken;
    const assets = pageAssets(pageName);

    attachPageCss(pageName, assets.css);
    await unmountCurrent();

    pageStage.innerHTML = `<p class="empty-state">Loading ${pageTitles[pageName] || pageName}...</p>`;

    try {
        const response = await fetch(assets.html, { cache: "no-cache" });
        if (!response.ok) throw new Error(`Could not load ${pageName} view`);
        const markup = await response.text();
        if (token !== loadToken) return;

        pageStage.innerHTML = markup;
        bindInPageLinks(pageStage);

        currentModule = await import(assets.js);
        if (token !== loadToken) return;

        if (typeof currentModule.mount === "function") {
            await currentModule.mount(pageStage, getPageContext());
        }

        currentPage = pageName;
        window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (error) {
        console.error("Page load error:", error);
        if (token !== loadToken) return;
        currentPage = null;
        pageStage.innerHTML = "";
        const p = document.createElement("p");
        p.className = "empty-state";
        p.textContent = error.message || "This page could not be loaded.";
        pageStage.appendChild(p);
    }
}

navLinks.forEach(link => link.addEventListener("click", event => {
    event.preventDefault();
    showPage(link.dataset.page);
    if (isMobile()) setSidebarState(true, false);
}));

window.addEventListener("hashchange", () => showPage(location.hash.slice(1), false));

const topbarDate = document.getElementById("topbar-date");
if (topbarDate) {
    topbarDate.textContent = new Date().toLocaleDateString("en", {
        weekday: "long",
        day: "numeric",
        month: "long"
    });
}

function updateUserDetails(fullName, email) {
    const initial = (fullName || "U").trim().charAt(0).toUpperCase() || "U";
    const sidebarName = document.getElementById("sidebar-name");
    const sidebarEmail = document.getElementById("sidebar-email");
    const userAvatar = document.getElementById("user-avatar");
    const topAvatar = document.getElementById("top-avatar");
    if (sidebarName) sidebarName.textContent = fullName;
    if (sidebarEmail) sidebarEmail.textContent = email;
    if (userAvatar) userAvatar.textContent = initial;
    if (topAvatar) topAvatar.textContent = initial;
}

async function initializeDashboard() {
    try {
        const { data, error } = await supabase.auth.getSession();
        if (error || !data.session) {
            window.location.href = "login.html";
            return;
        }

        currentSession = data.session;
        const user = currentSession.user;
        const fullName = user.user_metadata?.full_name || user.email?.split("@")[0] || "User";
        updateUserDetails(fullName, user.email || "");

        try {
            const profile = await fetchProfile(currentSession.access_token);
            const name = profile.full_name || profile.username;
            if (name) {
                const email = document.getElementById("sidebar-email")?.textContent || "";
                updateUserDetails(name, email);
            }
        } catch (profileError) {
            console.error("Profile loading error:", profileError);
        }

        await showPage(location.hash.slice(1) || "overview", false);
    } catch (error) {
        console.error("Dashboard initialization error:", error);
    }
}

logoutButton?.addEventListener("click", async () => {
    logoutButton.disabled = true;
    const { error } = await supabase.auth.signOut();
    if (error) {
        console.error("Logout error:", error);
        logoutButton.disabled = false;
        alert("Could not sign out. Please try again.");
        return;
    }
    window.location.href = "login.html";
});

initializeDashboard();
