// Keep the upstream editor's own panels, persistence, imports and shortcuts.
const home = document.createElement("a");
home.dataset.dasbUi='';
home.href = "/";
home.title = "返回大聪明办公站";
home.setAttribute("aria-label", home.title);
home.style.cssText = "position:fixed;right:14px;bottom:42px;z-index:9999;display:flex;align-items:center;justify-content:center;width:32px;height:32px;border:1px solid #dbe2eb;border-radius:7px;background:#fff;color:#475569;box-shadow:0 2px 8px #0001";
home.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="m3 10 9-7 9 7v10H3Z"/><path d="M9 20v-8h6v8"/></svg>';
document.body.append(home);
const style = document.createElement("style");
// Server account features are unavailable in this standalone browser build.
style.textContent = '.flex-1 a[href*="/admin"],a[href*="github.com/login"]{display:none!important}';
document.head.append(style);
