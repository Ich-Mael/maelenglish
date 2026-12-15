/**
 * Platform preloader: the logo « M » draws itself, fills in blue, then its red bar
 * slides in and the toggle switches on, and « MaelEnglish » rises below.
 *
 * Server-rendered as the body's first element with a small inline script (no React,
 * so it works before hydration and keeps working across client navigations):
 * - landing page `/` (full load): shown for 1.5 s (longer only while its HTML is
 *   still streaming, at most 3.5 s);
 * - any other full load: hidden, shown only if the page is still streaming after
 *   0.5 s, until it has arrived;
 * - in-app navigations (Next.js links): shown when the next page takes more than
 *   0.4 s, until the URL changes (at most 8 s). Plain links (downloads, exports,
 *   full page loads) are left to the browser: only clicks a Next.js Link handled
 *   (`defaultPrevented`) count.
 * Once shown it stays ≥ 0.4 s so it doesn't flicker. Without JavaScript a CSS
 * animation hides it after 4 s. Its styles are inline (`CSS` below), so they apply
 * before any stylesheet loads and never depend on the Tailwind build (a stale CSS build
 * once left the bare logo above the header). Static logo with reduced motion, hidden in print.
 * `data-js` = fades in when shown again; `data-state` = fade (hiding) / off
 * (display: none, so the animation replays next time).
 */

// Points of the logo's « M » (same as scripts/make-icons.mjs), 107 × 88.4.
const M = "M0,0L28.6,0L54.5,32.4L80,0L107,0L107,88.4L73.8,88.4L73.8,55.6L62.6,70.8L46.4,70.8L33.6,55.6L33.6,88.4L0,88.4Z";

const CSS = `.me-preloader {position:fixed;inset:0;z-index:9999;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;background:radial-gradient(circle at 50% 42%,#eef2fb 0%,#ffffff 60%);animation:me-pl-auto 0.4s ease 4s forwards;transition:opacity 0.4s ease,visibility 0s linear 0.4s;} .me-preloader[data-js] {animation:me-pl-in 0.2s ease-out;} .me-preloader[data-state="fade"] {opacity:0;visibility:hidden;pointer-events:none;} .me-preloader[data-state="off"] {display:none;} @keyframes me-pl-in {from {opacity:0;}} @keyframes me-pl-auto {to {opacity:0;visibility:hidden;pointer-events:none;}} .me-pl-logo {overflow:visible;animation:me-pl-breathe 1.8s ease-in-out 1.2s infinite;transform-origin:50% 50%;} .me-pl-m {fill:#364fab;fill-opacity:0;stroke:#364fab;stroke-width:3;stroke-linejoin:round;stroke-dasharray:1;stroke-dashoffset:1;animation:me-pl-draw 0.7s cubic-bezier(0.65,0,0.35,1) forwards,me-pl-fill 0.35s ease 0.55s forwards;} .me-pl-bar {fill:#ff5757;transform-box:fill-box;transform-origin:left center;transform:scaleX(0);animation:me-pl-grow 0.35s cubic-bezier(0.22,1,0.36,1) 0.7s forwards;} .me-pl-pill {fill:#d9def0;animation:me-pl-on 0.25s ease 1s forwards;} .me-pl-knob {fill:#ffffff;transform:translateX(-20.3px);animation:me-pl-slide 0.3s cubic-bezier(0.34,1.56,0.64,1) 0.95s forwards;} .me-pl-name {font-family:var(--font-archivo),sans-serif;font-weight:800;font-size:28px;letter-spacing:-0.02em;line-height:1;opacity:0;transform:translateY(8px);animation:me-pl-rise 0.4s ease-out 1s forwards;} @keyframes me-pl-draw {to {stroke-dashoffset:0;}} @keyframes me-pl-fill {to {fill-opacity:1;}} @keyframes me-pl-grow {to {transform:scaleX(1);}} @keyframes me-pl-on {to {fill:#ff5757;}} @keyframes me-pl-slide {to {transform:translateX(0);}} @keyframes me-pl-rise {to {opacity:1;transform:none;}} @keyframes me-pl-breathe {0%,100% {transform:scale(1);} 50% {transform:scale(1.04);}} @media (prefers-reduced-motion:reduce) {.me-pl-logo,.me-pl-m,.me-pl-bar,.me-pl-pill,.me-pl-knob,.me-pl-name {animation:none;} .me-pl-m {fill-opacity:1;stroke-dashoffset:0;} .me-pl-bar,.me-pl-knob,.me-pl-name {transform:none;opacity:1;} .me-pl-pill {fill:#ff5757;}} @media print {.me-preloader {display:none !important;}}`;

const SCRIPT = `(function(){var el=document.getElementById("me-preloader");if(!el)return;
el.setAttribute("data-js","");var on=true,since=performance.now(),tShow=0,tHide=0,tCap=0;
function state(v){if(v)el.setAttribute("data-state",v);else el.removeAttribute("data-state")}
function show(cap){if(on)return;on=true;since=performance.now();clearTimeout(tHide);state("");clearTimeout(tCap);tCap=setTimeout(function(){hide(0)},cap)}
function hide(min){clearTimeout(tShow);if(!on)return;clearTimeout(tHide);
tHide=setTimeout(function(){on=false;clearTimeout(tCap);state("fade");tHide=setTimeout(function(){state("off")},400)},Math.max(0,min-(performance.now()-since)))}
function off(){clearTimeout(tShow);clearTimeout(tHide);clearTimeout(tCap);on=false;state("off")}
function ready(f){if(document.readyState!=="loading")f();else addEventListener("DOMContentLoaded",f)}
if(location.pathname==="/"){ready(function(){hide(1500)});tCap=setTimeout(function(){hide(0)},3500)}
else{off();if(document.readyState==="loading"){tShow=setTimeout(function(){show(8000)},500);ready(function(){hide(400)})}}
var cur=location.pathname+location.search;
function moved(){var u=location.pathname+location.search;if(u!==cur){cur=u;hide(400)}}
["pushState","replaceState"].forEach(function(k){var o=history[k];history[k]=function(){var r=o.apply(this,arguments);moved();return r}});
addEventListener("popstate",moved);
addEventListener("pageshow",function(e){if(e.persisted)off()});
addEventListener("click",function(e){if(!e.defaultPrevented||e.button||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
var a=e.target&&e.target.closest&&e.target.closest("a[href]");if(!a||(a.target&&a.target!=="_self")||a.hasAttribute("download"))return;
var u=new URL(a.href,location.href);if(u.origin!==location.origin||u.pathname+u.search===cur)return;
clearTimeout(tShow);tShow=setTimeout(function(){show(8000)},400)})})();`;

export function Preloader() {
  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <div id="me-preloader" className="me-preloader" aria-hidden="true" suppressHydrationWarning>
        <svg className="me-pl-logo" viewBox="-4 -4 115 126" width="112" height="122">
          <path className="me-pl-m" d={M} pathLength={1} />
          <rect className="me-pl-bar" x="0" y="99.1" width="62.1" height="18.2" rx="9.1" />
          <rect className="me-pl-pill" x="68.5" y="99.1" width="38.5" height="18.2" rx="9.1" />
          <circle className="me-pl-knob" cx="97.9" cy="108.2" r="5.6" />
        </svg>
        <p className="me-pl-name">
          <span style={{ color: "#ff5757" }}>Mael</span>
          <span style={{ color: "#364fab" }}>English</span>
        </p>
      </div>
      <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />
    </>
  );
}
