/* ==========================================================================
   UI — loader, day/sunset toggle, reveal, copy-to-clipboard, contact form
   ========================================================================== */

const root = document.documentElement;
const body = document.body;
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/* --------------------------------- loader -------------------------------- */

const loader = document.getElementById("loader");
const loaderBar = document.getElementById("loader-bar");
const veil = document.getElementById("veil");

let progress = 0;
const progressTimer = setInterval(() => {
  progress = Math.min(progress + Math.random() * 14, 92);
  if (loaderBar) loaderBar.style.width = `${progress}%`;
}, 180);

function finishLoading() {
  clearInterval(progressTimer);
  if (loaderBar) loaderBar.style.width = "100%";

  window.setTimeout(() => {
    loader?.classList.add("is-done");
    veil?.classList.add("is-gone");
    body.classList.add("is-loaded");
    revealVisible();
    window.setTimeout(() => loader?.remove(), 900);
  }, 320);
}

window.addEventListener("scene:ready", finishLoading, { once: true });
window.setTimeout(finishLoading, 6000);

/* ------------------------------ scene module ----------------------------- */

import("./scene.js?v=11").catch((err) => {
  console.warn("3D scene failed to start:", err);
  finishLoading();
});

/* ------------------------------- day/sunset ------------------------------ */

const modeBtn = document.getElementById("mode");
const modeLabel = document.getElementById("mode-label");

function applyMode(isSunset, animate = true) {
  if (animate) root.classList.add("is-theming");
  root.dataset.mode = isSunset ? "sunset" : "gold";

  if (modeBtn) modeBtn.setAttribute("aria-pressed", String(isSunset));
  if (modeBtn) modeBtn.setAttribute("aria-label", isSunset ? "Switch to golden hour" : "Switch to sunset");
  if (modeLabel) modeLabel.textContent = isSunset ? "Sunset" : "Golden hour";

  window.__setSceneMode?.(isSunset);
  try {
    localStorage.setItem("yuvii-mode", isSunset ? "sunset" : "gold");
  } catch (_) {}

  window.setTimeout(() => root.classList.remove("is-theming"), 900);
}

let savedMode = "gold";
try {
  savedMode = localStorage.getItem("yuvii-mode") || "gold";
} catch (_) {}

applyMode(savedMode === "sunset", false);

modeBtn?.addEventListener("click", () => {
  applyMode(root.dataset.mode !== "sunset");
});

/* --------------------------------- reveal -------------------------------- */

const revealEls = [...document.querySelectorAll(".reveal")];
revealEls.forEach((el, i) => {
  el.style.setProperty("--d", `${Math.min(i % 6, 5) * 90}ms`);
});

const revealObserver = new IntersectionObserver(
  (entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add("is-in");
      revealObserver.unobserve(entry.target);
    });
  },
  { rootMargin: "0px 0px -12% 0px", threshold: 0.08 }
);

function revealVisible() {
  revealEls.forEach((el) => {
    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight * 0.92) el.classList.add("is-in");
    else revealObserver.observe(el);
  });
}

if (reduceMotion) {
  revealEls.forEach((el) => el.classList.add("is-in"));
} else {
  revealVisible();
}

/* ---------------------------------- nav ---------------------------------- */

const nav = document.getElementById("nav");
const navLinks = [...document.querySelectorAll(".nav__links a")];
let lastY = window.scrollY;

function onNavScroll() {
  const y = window.scrollY;
  nav?.classList.toggle("is-solid", y > 24);
  if (y > 240 && y > lastY + 4) nav?.classList.add("is-hidden");
  else if (y < lastY - 4 || y < 200) nav?.classList.remove("is-hidden");
  lastY = y;
}
window.addEventListener("scroll", onNavScroll, { passive: true });
onNavScroll();

const sections = navLinks
  .map((a) => document.querySelector(a.getAttribute("href")))
  .filter(Boolean);

if ("IntersectionObserver" in window && sections.length) {
  const sectionObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        navLinks.forEach((a) =>
          a.classList.toggle("is-active", a.getAttribute("href") === `#${entry.target.id}`)
        );
      });
    },
    { rootMargin: "-45% 0px -50% 0px" }
  );
  sections.forEach((s) => sectionObserver.observe(s));
}

/* -------------------------------- cursor --------------------------------- */

const glow = document.getElementById("cursor-glow");
if (glow && window.matchMedia("(pointer: fine)").matches && !reduceMotion) {
  let gx = window.innerWidth / 2;
  let gy = window.innerHeight / 2;
  let tx = gx;
  let ty = gy;

  window.addEventListener(
    "pointermove",
    (e) => {
      tx = e.clientX;
      ty = e.clientY;
    },
    { passive: true }
  );

  const animateGlow = () => {
    gx += (tx - gx) * 0.09;
    gy += (ty - gy) * 0.09;
    glow.style.transform = `translate3d(${gx}px, ${gy}px, 0)`;
    requestAnimationFrame(animateGlow);
  };
  animateGlow();
}

/* --------------------------------- toast --------------------------------- */

const toast = document.getElementById("toast");
const toastMsg = document.getElementById("toast-msg");
let toastTimer;

function showToast(message) {
  if (!toast || !toastMsg) return;
  toastMsg.textContent = message;
  toast.classList.add("is-visible");
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove("is-visible"), 2600);
}

/* ------------------------------ copy email ------------------------------- */

async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (_) {}

  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0";
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch (_) {}
  ta.remove();
  return ok;
}

document.querySelectorAll(".copy-btn").forEach((btn) => {
  btn.addEventListener("click", async () => {
    const value = btn.dataset.copy || "yuvii@yuvii.dev";
    const ok = await copyText(value);

    const original = btn.dataset.original || btn.innerHTML;
    btn.dataset.original = original;

    if (ok) {
      showToast("Email copied — yuvii@yuvii.dev");
      const labelSpan = btn.querySelector("span");
      if (labelSpan) labelSpan.textContent = "Copied!";
      else btn.lastChild.textContent = " Copied!";
      btn.classList.add("is-copied");
      window.setTimeout(() => {
        btn.innerHTML = original;
        btn.classList.remove("is-copied");
      }, 2200);
    } else {
      showToast("Couldn't copy — email is yuvii@yuvii.dev");
    }
  });
});

/* ------------------------------ contact form ----------------------------- */

const form = document.getElementById("contact-form");

if (form) {
  const fields = [...form.querySelectorAll("input, textarea")];

  const setError = (input, message) => {
    const field = input.closest(".field");
    const errorEl = field?.querySelector(".field__error");
    field?.classList.toggle("has-error", Boolean(message));
    if (errorEl) errorEl.textContent = message || "";
    input.setAttribute("aria-invalid", message ? "true" : "false");
  };

  fields.forEach((input) => {
    input.addEventListener("input", () => {
      if (input.closest(".field")?.classList.contains("has-error")) setError(input, "");
    });
  });

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const name = form.elements.name;
    const email = form.elements.email;
    const message = form.elements.message;
    let valid = true;

    if (!name.value.trim()) {
      setError(name, "Please tell me your name.");
      valid = false;
    }
    const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.value.trim());
    if (!emailOk) {
      setError(email, "That email doesn't look right.");
      valid = false;
    }
    if (message.value.trim().length < 10) {
      setError(message, "A few more words would help (10+ characters).");
      valid = false;
    }

    if (!valid) {
      form.querySelector(".has-error input, .has-error textarea")?.focus();
      return;
    }

    const subject = encodeURIComponent(`Website enquiry from ${name.value.trim()}`);
    const bodyText = encodeURIComponent(
      `Name: ${name.value.trim()}\nEmail: ${email.value.trim()}\n\n${message.value.trim()}`
    );

    showToast("Opening your mail app…");
    window.location.href = `mailto:yuvii@yuvii.dev?subject=${subject}&body=${bodyText}`;

    window.setTimeout(() => {
      form.reset();
      fields.forEach((f) => setError(f, ""));
    }, 900);
  });
}

/* ------------------------------ year in footer --------------------------- */

const yearEl = document.querySelector("[data-year]");
if (yearEl) yearEl.textContent = String(new Date().getFullYear());

/* ------------------------------- smooth anchors --------------------------- */

document.querySelectorAll('a[href^="#"]').forEach((link) => {
  link.addEventListener("click", (e) => {
    const id = link.getAttribute("href");
    if (!id || id === "#") return;
    const targetEl = document.querySelector(id);
    if (!targetEl) return;
    e.preventDefault();
    const top = targetEl.getBoundingClientRect().top + window.scrollY - 84;
    window.scrollTo({ top, behavior: reduceMotion ? "auto" : "smooth" });
    history.replaceState(null, "", id);
  });
});
