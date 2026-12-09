/* #538: installed home-screen app (standalone) only. Plain Safari tabs return at once (except
   the ?sb=1 diagnostic) and keep the pre-#539 look. Classic script in <head>, so it runs before
   first paint (the CSP allows script-src 'self', not inline).
   Marks <html class="is-standalone"> for the anti-blur element and the opaque strip in early.css.
   It deliberately does NOT touch the status-bar metas: iOS reads
   apple-mobile-web-app-status-bar-style from the HTML when the app is launched and ignores
   later JS changes, so index.html carries a static `black-translucent` and the page paints
   its own opaque strip in the theme colour under the status bar. */
(function () {
  var nav = navigator;
  var standalone = nav.standalone === true || window.matchMedia("(display-mode: standalone)").matches;
  if (standalone) document.documentElement.classList.add("is-standalone");

  // ?sb=1: small fixed overlay with the facts needed to debug the status bar from a screenshot.
  if (!/[?&]sb=1(&|$)/.test(location.search)) return;
  function show() {
    var box = document.createElement("pre");
    box.className = "sb-diag";
    document.body.appendChild(box);
    var probe = document.createElement("div");
    probe.className = "sb-diag__probe";
    document.body.appendChild(probe);
    function update() {
      var meta = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
      var blur = document.querySelector(".remove-blur");
      var dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
      box.textContent = [
        "standalone: " + standalone + " (nav " + String(nav.standalone) + ")",
        "prefers-color-scheme: " + (dark ? "dark" : "light"),
        "app theme: " + (dark ? "dark" : "light"),
        "status-bar-style: " + (meta ? meta.getAttribute("content") : "none"),
        "anti-blur: " + (blur ? getComputedStyle(blur).webkitBackgroundClip || getComputedStyle(blur).backgroundClip : "none") + " (mode B)",
        "safe-area-top: " + probe.getBoundingClientRect().height + "px",
        "innerHeight/screen.height: " + window.innerHeight + "/" + window.screen.height,
      ].join("\n");
    }
    update();
    window.addEventListener("resize", update);
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", update);
    setTimeout(update, 500);
  }
  if (document.body) show();
  else document.addEventListener("DOMContentLoaded", show);
})();
