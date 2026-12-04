// Theme controls shared by the current header and legacy Light / Dark / System links.
(function () {
  if (window.setAgileAITheme) return;

  const keys = ["aaf-theme", "agileai-theme"];
  const darkMode = window.matchMedia?.("(prefers-color-scheme: dark)");
  let preference = savedPreference();

  function savedPreference() {
    try {
      for (const key of keys) {
        const saved = localStorage.getItem(key);
        if (saved === "light" || saved === "dark") return saved;
      }
    } catch { /* Storage can be disabled in this browser. */ }
    return "system";
  }

  function render() {
    const theme = preference === "system" ? (darkMode?.matches ? "dark" : "light") : preference;
    document.documentElement.setAttribute("data-theme", theme);
  }

  window.setAgileAITheme = function (theme) {
    if (!["light", "dark", "system"].includes(theme)) return;
    preference = theme;
    render();
    try {
      for (const key of keys) {
        if (theme === "system") localStorage.removeItem(key);
        else localStorage.setItem(key, theme);
      }
    } catch { /* The selection still applies for this page. */ }
  };

  if (darkMode?.addEventListener) darkMode.addEventListener("change", render);
  else darkMode?.addListener(render);
  window.addEventListener("storage", event => {
    if (event.key === null || keys.includes(event.key)) {
      preference = savedPreference();
      render();
    }
  });
  render();

  // Some older documents only include this script. Let the shared header own
  // its markup and controls; both script tags are present on other documents.
  function ensureHeader() {
    if (!document.getElementById("site-header") || window.__AAF_HEADER_INITIALIZED__ ||
        document.querySelector('script[src$="shared/header.js"], script[src*="shared/header.js?"]')) return;
    const script = document.createElement("script");
    script.src = "/shared/header.js";
    document.head.append(script);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", ensureHeader, { once: true });
  else ensureHeader();
})();
