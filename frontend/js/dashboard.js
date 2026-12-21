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
const pageMarkup = new Map();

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
        let markup = pageMarkup.get(pageName);
        if (!markup) {
            const response = await fetch(assets.html, { cache: "no-cache" });
            if (!response.ok) throw new Error(`Could not load ${pageName} view`);
            markup = await response.text();
            pageMarkup.set(pageName, markup);
        }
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

        // open the requested page first so the profile request never delays it
        // the community page saves the clicked link, in case the #page part is lost on the way
        const wanted = sessionStorage.getItem("ecovision-page");
        sessionStorage.removeItem("ecovision-page");
        const pageReady = showPage(wanted || location.hash.slice(1) || "overview", Boolean(wanted));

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


        await pageReady;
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



/* =========================================
   PROFILE: shell hooks
   (paste at the very end of dashboard.js)
   The page itself lives in pages/profile/.
========================================= */

function paintShellAvatar(element, url) {
    if (!element) return;
    element.dataset.photo = url || "";

    if (!url) {
        element.style.backgroundImage = "";
        element.classList.remove("has-photo");
        return;
    }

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

function applyProfileIdentity(profile, updateName = false) {
    paintShellAvatar(document.getElementById("user-avatar"), profile.avatar_url);
    paintShellAvatar(document.getElementById("top-avatar"), profile.avatar_url);

    if (updateName) {
        const email = currentSession?.user?.email || "";
        updateUserDetails(profile.full_name || profile.username || email.split("@")[0] || "User", email);
    }
}

// the profile page announces a saved profile so the sidebar and topbar stay in sync
window.addEventListener("ecovision:profile-updated", event => {
    if (event.detail?.profile) applyProfileIdentity(event.detail.profile, true);
});

// clicking either avatar opens the profile page
[document.getElementById("user-avatar"), document.getElementById("top-avatar")].forEach(avatar => {
    if (!avatar) return;
    avatar.classList.add("is-clickable");
    avatar.setAttribute("role", "link");
    avatar.tabIndex = 0;
    avatar.title = "Open profile";

    const open = () => {
        showPage("profile");
        if (isMobile()) setSidebarState(true, false);
    };
    avatar.addEventListener("click", open);
    avatar.addEventListener("keydown", event => {
        if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            open();
        }
    });
});

// show the saved photo in the shell as soon as the dashboard loads
supabase.auth.getSession()
    .then(({ data }) => data.session ? fetchProfile(data.session.access_token) : null)
    .then(profile => { if (profile) applyProfileIdentity(profile); })
    .catch(error => console.error("Profile avatar error:", error));


    
initializeDashboard();
