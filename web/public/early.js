/* #538: installed home-screen app (standalone) only. Plain Safari tabs return at once and
   keep the pre-#539 look. Classic script in <head>, so it runs before first paint (the CSP
   allows script-src 'self', not inline). Does two things:
   1. marks <html class="is-standalone"> for the solid top cap and the blur strip in CSS;
   2. points the status bar at the effective theme. iOS gives `default` a white bar
      (black text) whatever the page looks like, so dark uses `black` (solid black, white
      text, never translucent) and light uses `default`. A single theme-color without a
      media attribute is written as well. */
(function () {
  var nav = navigator;
  var standalone = nav.standalone === true || window.matchMedia("(display-mode: standalone)").matches;
  if (!standalone) return;
  var root = document.documentElement;
  root.classList.add("is-standalone");
  var mq = window.matchMedia("(prefers-color-scheme: dark)");

  function apply() {
    var dark = mq.matches;
    var head = document.head;
    var style = head.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
    if (!style) {
      style = document.createElement("meta");
      style.setAttribute("name", "apple-mobile-web-app-status-bar-style");
    }
    style.setAttribute("content", dark ? "black" : "default");
    var metas = head.querySelectorAll('meta[name="theme-color"]');
    var theme = metas[0];
    for (var i = 1; i < metas.length; i++) head.removeChild(metas[i]);
    if (!theme) {
      theme = document.createElement("meta");
      theme.setAttribute("name", "theme-color");
    }
    theme.removeAttribute("media");
    theme.setAttribute("content", dark ? "#000000" : "#ffffff");
    // Re-insert so WebKit notices the change (mutating `content` alone is not always read).
    head.appendChild(style);
    head.appendChild(theme);
    root.classList.toggle("is-standalone-dark", dark);
  }

  apply();
  mq.addEventListener("change", apply);
})();
