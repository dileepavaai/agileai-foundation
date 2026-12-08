// ======================================================
// Agile AI Foundation — Institutional Header System
// Version: v1.11
// ======================================================
//
// Responsibilities
// ------------------------------------------------------
// 1. Load shared header HTML
// 2. Initialize navigation behavior
// 3. Apply active navigation highlighting
// 4. Initialize theme toggle
// 5. Use the shared Google Analytics configuration
// 6. Track PDF downloads
// 7. Track specification section reading
// 8. Track concept progression automatically
// 9. Measure section engagement time
// 10. Apply scroll-based header styling
//
// UX Enhancements (v1.11)
// ------------------------------------------------------
// • Premium mobile navigation behaviour
// • Background scroll lock when menu open
// • Auto-close navigation on link click
// • ESC key support for accessibility
// • ARIA state consistency
//
// Design Principles
// ------------------------------------------------------
// • Deterministic initialization order
// • No duplicate initialization
// • Centralized analytics loading
// • Non-invasive behavior tracking
// • Governance-safe architecture
// ======================================================


// ======================================================
// Initialization Guard
// ======================================================

if (!window.__AAF_HEADER_INITIALIZED__) {

window.__AAF_HEADER_INITIALIZED__ = true;

const themeReady = window.setAgileAITheme ? Promise.resolve(true) :
  import("/theme.js").then(() => true, () => Boolean(window.setAgileAITheme));

// ======================================================
// Header Loader
// ======================================================

fetch("/shared/header.html")

.then(response => {
if (!response.ok) {
throw new Error("Header fetch failed with status " + response.status);
}
return response.text();
})

.then(data => {

const headerContainer = document.getElementById("site-header");

if (!headerContainer) return;

headerContainer.innerHTML = data;

requestAnimationFrame(() => {

initializeNavigation();
applyActiveNavigation();
initializeThemeToggle();
initializePDFTracking();
initializeConceptTracking();
initializeSectionTracking();

});

})

.catch(error => {
console.error("Header load failed:", error);
});



// ======================================================
// Mobile Navigation Toggle
// Premium UX + Accessibility
// ======================================================

function initializeNavigation() {
  const toggle = document.querySelector(".nav-toggle");
  const nav = document.querySelector(".site-nav");
  if (!toggle || !nav) return;

  function setMenuOpen(open) {
    nav.classList.toggle("open", open);
    toggle.classList.toggle("active", open);
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "Close navigation" : "Open navigation");
    document.body.classList.toggle("menu-open", open);
  }

  toggle.addEventListener("click", () => {
    const open = !nav.classList.contains("open");
    setMenuOpen(open);
    if (open) nav.querySelector("a")?.focus();
  });

  nav.addEventListener("click", event => {
    if (!nav.classList.contains("open") || !event.target.closest("a")) return;
    setMenuOpen(false);
    toggle.focus();
  });

  document.addEventListener("focusin", event => {
    if (nav.classList.contains("open") && !nav.contains(event.target) && !toggle.contains(event.target)) {
      setMenuOpen(false);
    }
  });

  document.addEventListener("click", event => {
    if (nav.classList.contains("open") && !nav.contains(event.target) && !toggle.contains(event.target)) {
      setMenuOpen(false);
      if (nav.contains(document.activeElement)) toggle.focus();
    }
  });

  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && nav.classList.contains("open")) {
      setMenuOpen(false);
      toggle.focus();
    }
  });

  const header = toggle.closest(".site-header");
  function syncLayout() {
    const compact = toggle.offsetWidth > 0;
    header.classList.toggle("compact-navigation", compact);
    if (!compact && nav.classList.contains("open")) setMenuOpen(false);
  }

  syncLayout();
  if (window.ResizeObserver) {
    new ResizeObserver(syncLayout).observe(toggle);
  } else {
    window.addEventListener("resize", syncLayout);
  }
}

// ======================================================
// Active Navigation Highlight
// ======================================================

function applyActiveNavigation() {

let section = document.body.getAttribute("data-section");

if (!section) {
section = document.body.getAttribute("data-page");
}

if (!section && document.body.classList.contains("updates-page")) {
section = "publications";
}

if (!section) return;

const activeLink = document.querySelector(`[data-nav="${section}"]`);

if (!activeLink) return;

activeLink.classList.add("nav-active");
const currentPath = window.location.pathname.replace(/\/index\.html$/, "/");
activeLink.setAttribute("aria-current", currentPath === activeLink.pathname ? "page" : "location");

}



// ======================================================
// Theme Toggle
// ======================================================

function initializeThemeToggle() {
  const toggle = document.getElementById("theme-toggle");
  if (!toggle) return;

  const root = document.documentElement;
  function updateLabel() {
    const current = root.getAttribute("data-theme") || (window.matchMedia?.("(prefers-color-scheme: dark)")?.matches ? "dark" : "light");
    const label = current === "dark" ? "Switch to light theme" : "Switch to dark theme";
    toggle.setAttribute("aria-label", label);
    toggle.title = label;
  }
  new MutationObserver(updateLabel).observe(root, { attributes: true, attributeFilter: ["data-theme"] });
  updateLabel();
  themeReady.then(loaded => { toggle.disabled = !loaded; });
  toggle.addEventListener("click", async () => {
    if (await themeReady) {
      window.setAgileAITheme(root.getAttribute("data-theme") === "dark" ? "light" : "dark");
    }
  });
}



// ======================================================
// Google Analytics Loader
// ======================================================

// GA4 now initializes from the shared Foundation usage script.



// ======================================================
// Concept Progression Tracking
// ======================================================

function initializeConceptTracking() {

if (typeof gtag !== "function") return;

const path = window.location.pathname.toLowerCase();

let conceptLayer = null;

if (path.includes("/definition")) {
conceptLayer = "definition";
}

else if (path.includes("/guide")) {
conceptLayer = "guide";
}

else if (path.includes("/standards")) {
conceptLayer = "standards";
}

else if (path.includes("/governance")) {
conceptLayer = "governance";
}

if (!conceptLayer) return;

gtag("event", "concept_layer_view", {
concept_layer: conceptLayer,
page_path: path
});

}



// ======================================================
// PDF Download Tracking
// ======================================================

function initializePDFTracking() {

document.addEventListener("click", function (event) {

const link = event.target.closest("a");

if (!link) return;

const href = link.getAttribute("href");

if (!href) return;

if (href.toLowerCase().endsWith(".pdf")) {

if (typeof gtag === "function") {

gtag("event", "pdf_download", {
file_name: href.split("/").pop(),
file_path: href
});

}

}

});

}



// ======================================================
// Specification Section Tracking + Engagement Time
// ======================================================

function initializeSectionTracking() {

const sections = document.querySelectorAll("section[id]");

if (!sections.length) return;

let activeSection = null;
let sectionStartTime = null;

const observer = new IntersectionObserver((entries) => {

entries.forEach(entry => {

if (entry.isIntersecting) {

const newSection = entry.target.id;

/* Send engagement time */

if (activeSection && sectionStartTime && typeof gtag === "function") {

const duration = Math.round(
(Date.now() - sectionStartTime) / 1000
);

gtag("event", "spec_section_engagement", {
section: activeSection,
duration_seconds: duration,
page: window.location.pathname
});

}

/* Start new section */

activeSection = newSection;
sectionStartTime = Date.now();

/* Track view */

if (typeof gtag === "function") {

gtag("event", "spec_section_view", {
section: newSection,
page: window.location.pathname
});

}

}

});

}, {
threshold: 0.6
});

sections.forEach(section => observer.observe(section));

}



// ======================================================
// Scroll-Based Header Styling
// ======================================================

window.addEventListener("scroll", () => {

const header = document.getElementById("site-header");

if (!header) return;

if (window.scrollY > 10) {
header.classList.add("is-scrolled");
}
else {
header.classList.remove("is-scrolled");
}

});


// ======================================================
// End Initialization Guard
// ======================================================

}
