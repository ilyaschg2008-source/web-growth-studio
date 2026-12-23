/* =========================================================
   RESTAURANT GARDÉNIA (HF GARDÉNIA) — SHARED UI & ENGINE
   Navbar, Trilingual RTL Switcher, Live Clock Status,
   WhatsApp + Landline Order Builder, Table-Side Butler,
   Dish Quick-View Modal, Live VIP Alerts & Schema.org
   ========================================================= */

(function () {
  const DATA = window.GARDENIA_DATA;
  const I18N = window.GARDENIA_I18N;
  const ALERTS_KEY = "gardenia_service_alerts_v1";
  let reelTimer = null;
  let activeReel = null;
  let activeReelSlide = 0;
  let reelPaused = false;
  let reelMuted = true;
  let reelViewMode = "story"; // "story" | "ig"

  function renderActiveReelSlide() {
    if (!activeReel) return;
    const modal = document.getElementById("reel-overlay");
    if (!modal) return;
    const slides = activeReel.slides || [{ img: activeReel.poster, caption: activeReel.subtitle }];
    const sl = slides[activeReelSlide] || slides[0];
    const stage = document.getElementById("cinema-stage");
    const muteBtn = document.getElementById("cinema-mute-btn");
    const pauseBtn = document.getElementById("cinema-pause-btn");
    const modeBtn = document.getElementById("cinema-mode-btn");
    const prevBtn = document.getElementById("cinema-prev-btn");
    const nextBtn = document.getElementById("cinema-next-btn");
    const progRow = document.getElementById("cinema-progress");

    const hasIg = !!activeReel.igCode;
    const isIgMode = hasIg && reelViewMode === "ig";
    const isVideoSlide = !isIgMode && !!(activeReel.videoUrl && activeReelSlide === 0);

    if (modeBtn) {
      if (hasIg) {
        modeBtn.style.display = "inline-flex";
        modeBtn.textContent = isIgMode ? t("reel_tab_story") : t("reel_tab_ig");
      } else {
        modeBtn.style.display = "none";
      }
    }

    if (isIgMode) {
      stage.classList.add("has-ig-embed");
      stage.innerHTML = `<iframe src="https://www.instagram.com/reel/${activeReel.igCode}/embed/" title="${loc(activeReel.title)}" allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share" allowfullscreen style="position:absolute;inset:0;width:100%;height:100%;border:0;background:#0a0b09;z-index:4;"></iframe>`;
      if (muteBtn) muteBtn.style.display = "none";
      if (pauseBtn) pauseBtn.style.display = "none";
      if (prevBtn) prevBtn.style.display = "none";
      if (nextBtn) nextBtn.style.display = "none";
      if (progRow) progRow.style.display = "none";
    } else {
      stage.classList.remove("has-ig-embed");
      if (pauseBtn) pauseBtn.style.display = "inline-flex";
      if (prevBtn) prevBtn.style.display = "inline-flex";
      if (nextBtn) nextBtn.style.display = "inline-flex";
      if (progRow) progRow.style.display = "flex";
      if (isVideoSlide) {
        stage.innerHTML = `<video id="cinema-video-el" src="${activeReel.videoUrl}" poster="${sl.img}" autoplay loop ${reelMuted ? "muted" : ""} playsinline style="width:100%;height:100%;object-fit:cover;"></video>`;
        if (muteBtn) {
          muteBtn.style.display = "inline-flex";
          muteBtn.textContent = reelMuted ? "🔇" : "🔊";
        }
      } else {
        stage.innerHTML = `<img src="${sl.img}" alt="${loc(activeReel.title)}">`;
        if (muteBtn) muteBtn.style.display = "none";
      }
    }

    document.getElementById("cinema-caption").textContent = isIgMode ? loc(activeReel.subtitle) : loc(sl.caption);
    document.getElementById("cinema-title").textContent = loc(activeReel.title);
    document.getElementById("cinema-badge").textContent = `${activeReel.badge} • ${activeReel.views}`;
    document.getElementById("cinema-ext-link").href = activeReel.externalUrl;
    document.getElementById("cinema-ext-link").textContent = activeReel.externalLabel || "Instagram ↗";

    const ordBtn = document.getElementById("cinema-order-btn");
    if (activeReel.dishId) {
      ordBtn.style.display = "inline-flex";
      ordBtn.onclick = () => {
        addToCart(activeReel.dishId);
        closeReelModal();
      };
    } else {
      ordBtn.style.display = "none";
    }

    const segCount = isVideoSlide && activeReel.videoOnly ? 1 : slides.length;
    progRow.innerHTML = Array.from({ length: segCount })
      .map(
        (_, i) =>
          `<div class="cinema-seg"><div class="cinema-seg-fill" id="cseg-${i}" style="width:${i < activeReelSlide ? 100 : 0}%;"></div></div>`
      )
      .join("");
  }

  function startReelLoop() {
    clearInterval(reelTimer);
    if (!activeReel || reelViewMode === "ig") return;
    let pct = 0;
    reelTimer = setInterval(() => {
      if (reelPaused || !activeReel || reelViewMode === "ig") return;
      const vid = document.getElementById("cinema-video-el");
      const fill = document.getElementById(`cseg-${activeReelSlide}`);
      if (vid && vid.duration && isFinite(vid.duration) && vid.duration > 0) {
        const vPct = (vid.currentTime / vid.duration) * 100;
        if (fill) fill.style.width = Math.min(100, vPct) + "%";
        return; // Let native looping MP4 drive full playback without cutting off at 4s
      }
      pct += 2.5; // ~4s per image slide
      if (fill) fill.style.width = Math.min(100, pct) + "%";
      if (pct >= 100) {
        stepReelSlide(1);
      }
    }, 100);
  }

  function openReelModal(reelId) {
    const r = (DATA.reels || []).find((x) => x.id === reelId);
    if (!r) return;
    activeReel = r;
    activeReelSlide = 0;
    reelPaused = false;
    reelMuted = true;
    // Use native local MP4 first if provided, otherwise open official IG embed right away when online
    reelViewMode = r.videoUrl ? "story" : (r.igCode ? "ig" : "story");
    renderActiveReelSlide();
    document.getElementById("reel-overlay")?.classList.add("open");
    const pBtn = document.getElementById("cinema-pause-btn");
    if (pBtn) pBtn.textContent = "❚❚";
    startReelLoop();
  }

  function toggleReelViewMode() {
    if (!activeReel || !activeReel.igCode) return;
    reelViewMode = reelViewMode === "ig" ? "story" : "ig";
    renderActiveReelSlide();
    startReelLoop();
  }

  let currentLang = localStorage.getItem("gardenia_lang") || "fr";
  let cart = [];
  try {
    cart = JSON.parse(localStorage.getItem("gardenia_cart") || "[]");
  } catch (e) {
    cart = [];
  }

  function isolateBidi(str) {
    if (currentLang !== "ar" || typeof str !== "string" || str.includes("\u2066")) return str;
    return str.replace(
      /(?:\+?212[\s-]?\d[\d\s-]{7,10}|0[567]\d{2}\s\d{2}\s\d{2}\s\d{2}|\d{1,2}[:h]\d{2}\s*[–-]\s*\d{1,2}[:h]\d{2}|[A-Z0-9]{4}\+[A-Z0-9]{2,3}|@[a-zA-Z0-9._]+)/g,
      "\u2066$&\u2069"
    );
  }

  function ltrSpan(str) {
    return `<span class="ltr-token" dir="ltr">${str}</span>`;
  }

  function formatBidiHtml(str) {
    if (currentLang !== "ar" || typeof str !== "string") return str;
    return str.replace(/\u2066/g, "").replace(/\u2069/g, "").replace(
      /(?:\+?212[\s-]?\d[\d\s-]{7,10}|0[567]\d{2}\s\d{2}\s\d{2}\s\d{2}|\d{1,2}[:h]\d{2}\s*[–-]\s*\d{1,2}[:h]\d{2}|[A-Z0-9]{4}\+[A-Z0-9]{2,3}|@[a-zA-Z0-9._]+)/g,
      (m) => ltrSpan(m)
    );
  }

  function t(key) {
    const raw = (I18N[currentLang] && I18N[currentLang][key]) || I18N.fr[key] || key;
    return isolateBidi(raw);
  }

  function loc(obj) {
    if (!obj) return "";
    if (typeof obj === "string") return isolateBidi(obj);
    const val = obj[currentLang] || obj.fr || obj.en || obj.ar || "";
    return typeof val === "string" ? isolateBidi(val) : val;
  }

  function isRestaurantOpen() {
    if (DATA.business.forcedStatus === "open") return true;
    if (DATA.business.forcedStatus === "closed") return false;
    try {
      const now = new Date();
      const maTime = new Date(now.toLocaleString("en-US", { timeZone: "Africa/Casablanca" }));
      const mins = maTime.getHours() * 60 + maTime.getMinutes();
      return mins >= 750 || mins < 120;
    } catch (e) {
      return true;
    }
  }

  function showToast(message) {
    let el = document.getElementById("gardenia-toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "gardenia-toast";
      el.className = "toast";
      document.body.appendChild(el);
    }
    el.textContent = message;
    el.classList.add("show");
    clearTimeout(el._timer);
    el._timer = setTimeout(() => el.classList.remove("show"), 3200);
  }

  function pushServiceAlert(alertObj) {
    try {
      const list = JSON.parse(localStorage.getItem(ALERTS_KEY) || "[]");
      list.unshift({
        id: "alt-" + Date.now(),
        time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        date: new Date().toLocaleDateString(),
        status: "new",
        ...alertObj
      });
      localStorage.setItem(ALERTS_KEY, JSON.stringify(list.slice(0, 60)));
    } catch (e) {}
    if (window.GardeniaCloud && typeof window.GardeniaCloud.submitAlert === "function") {
      window.GardeniaCloud.submitAlert(alertObj);
    }
  }

  function sendTableRequest(reqLabel) {
    const tableInput = document.getElementById("table-number-input");
    const tableNum = tableInput ? (tableInput.value || "1") : (new URLSearchParams(window.location.search).get("table") || "1");
    pushServiceAlert({
      type: "Table Service",
      table: `Table ${tableNum}`,
      message: reqLabel
    });
    showToast(`${t("table_sent_toast")} (Table ${tableNum})`);
    const waText = `Service Table #${tableNum} — HF Gardénia :\n${reqLabel}`;
    const linkEl = document.getElementById("table-wa-direct");
    if (linkEl) {
      linkEl.href = `https://wa.me/${DATA.business.whatsappE164}?text=${encodeURIComponent(waText)}`;
      linkEl.style.display = "inline-flex";
    }
  }

  function saveCart() {
    localStorage.setItem("gardenia_cart", JSON.stringify(cart));
    updateCartUI();
  }

  function addToCart(itemId) {
    const item = DATA.menuItems.find((m) => m.id === itemId);
    if (!item) return;
    if (item.available === false) {
      showToast(t("out_of_stock"));
      return;
    }
    const existing = cart.find((c) => c.id === itemId);
    if (existing) {
      existing.qty += 1;
    } else {
      cart.push({ id: itemId, qty: 1, name: loc(item.name), price: item.price, img: item.img });
    }
    saveCart();
    showToast(`${loc(item.name)} — ${t("added_toast")}`);
  }

  function addBatchToCart(pairs) {
    if (!Array.isArray(pairs) || !pairs.length) return;
    pairs.forEach(({ id, qty }) => {
      const item = DATA.menuItems.find((m) => m.id === id);
      if (!item || item.available === false) return;
      const existing = cart.find((c) => c.id === id);
      if (existing) {
        existing.qty += qty;
      } else {
        cart.push({ id, qty, name: loc(item.name), price: item.price, img: item.img });
      }
    });
    saveCart();
    showToast(t("arch_toast_added"));
    document.getElementById("cart-overlay")?.classList.add("open");
  }

  const CREST_SVG = `<svg width="26" height="26" viewBox="0 0 32 32" fill="none" aria-hidden="true"><path d="M16 3C18.5 7.5 23 9.5 27 10.5C22.5 13 21 17 20 21.5C18 17.5 14.5 16.5 16 12C17.5 16.5 14 17.5 12 21.5C11 17 9.5 13 5 10.5C9 9.5 13.5 7.5 16 3Z" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"/><circle cx="16" cy="24" r="2.2" fill="currentColor"/><path d="M16 26.2V29.5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>`;

  function closeReelModal() {
    clearInterval(reelTimer);
    const stage = document.getElementById("cinema-stage");
    const vid = document.getElementById("cinema-video-el");
    if (vid) vid.pause();
    if (stage) stage.innerHTML = ""; // Stop IG iframe audio/stream cleanly when modal closes
    activeReel = null;
    document.getElementById("reel-overlay")?.classList.remove("open");
  }

  function stepReelSlide(dir) {
    if (!activeReel) return;
    const slides = activeReel.slides || [];
    if (!slides.length) return;
    activeReelSlide = (activeReelSlide + dir + slides.length) % slides.length;
    renderActiveReelSlide();
    startReelLoop();
  }

  function toggleReelPause() {
    reelPaused = !reelPaused;
    const vid = document.getElementById("cinema-video-el");
    if (vid) {
      if (reelPaused) vid.pause();
      else vid.play?.().catch(() => {});
    }
    const btn = document.getElementById("cinema-pause-btn");
    if (btn) btn.textContent = reelPaused ? "▶" : "❚❚";
  }

  function toggleReelMute() {
    reelMuted = !reelMuted;
    const vid = document.getElementById("cinema-video-el");
    if (vid) vid.muted = reelMuted;
    const mBtn = document.getElementById("cinema-mute-btn");
    if (mBtn) mBtn.textContent = reelMuted ? "🔇" : "🔊";
  }

  function addCustomItem(customId, title, numericPrice) {
    const existing = cart.find((c) => c.id === customId);
    if (existing) {
      existing.qty += 1;
    } else {
      cart.push({
        id: customId,
        qty: 1,
        name: title,
        price: Number(numericPrice) || 0,
        img: "assets/real/logo-hf-gardenia.jpeg"
      });
    }
    saveCart();
    showToast(`${title} — ${t("added_toast")}`);
  }

  function changeQty(itemId, delta) {
    const idx = cart.findIndex((c) => c.id === itemId);
    if (idx === -1) return;
    cart[idx].qty += delta;
    if (cart[idx].qty <= 0) cart.splice(idx, 1);
    saveCart();
  }

  function clearCart() {
    cart = [];
    saveCart();
  }

  function buildOrderSummaryText() {
    if (!cart.length) return "";
    let total = 0;
    const lines = cart.map((c) => {
      const item = DATA.menuItems.find((m) => m.id === c.id);
      const unitPrice = item ? item.price : c.price || 0;
      const itemName = item ? loc(item.name) : c.name || c.id;
      const sub = unitPrice * c.qty;
      total += sub;
      return `• ${c.qty}x ${itemName} (${sub} DH)`;
    });
    const tableParam = new URLSearchParams(window.location.search).get("table");
    const header = tableParam
      ? `Commande SUR PLACE — Table #${tableParam} (HF Gardénia) :`
      : `Bonjour HF Gardénia Laâyoune, je souhaite commander :`;
    return [
      header,
      "----------------------------------",
      ...lines,
      "----------------------------------",
      `${t("cart_total")} : ${total} DH`
    ].join("\n");
  }

  function sendCartToWhatsApp() {
    const text = buildOrderSummaryText();
    if (!text) return;
    pushServiceAlert({ type: "Commande WhatsApp", table: new URLSearchParams(window.location.search).get("table") || "Livraison/Web", message: text.replace(/\n/g, " | ") });
    const waUrl = `https://wa.me/${DATA.business.whatsappE164}?text=${encodeURIComponent(text)}`;
    window.open(waUrl, "_blank", "noopener");
  }

  function copyOrderSummary() {
    const text = buildOrderSummaryText();
    if (!text) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => showToast(t("copied_toast")));
    } else {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      showToast(t("copied_toast"));
    }
  }

  function openDishQuickView(itemId) {
    const item = DATA.menuItems.find((m) => m.id === itemId);
    if (!item) return;
    const modal = document.getElementById("quickview-overlay");
    if (!modal) return;
    const catObj = DATA.categories.find((c) => c.id === item.category);
    document.getElementById("qv-img").src = item.img;
    document.getElementById("qv-cat").textContent = loc(catObj?.label);
    document.getElementById("qv-title").textContent = loc(item.name);
    document.getElementById("qv-price").textContent = `${item.price} DH`;
    document.getElementById("qv-desc").textContent = loc(item.desc);
    const btn = document.getElementById("qv-add-btn");
    if (item.available === false) {
      btn.disabled = true;
      btn.textContent = `⛔ ${t("out_of_stock")}`;
      btn.onclick = null;
    } else {
      btn.disabled = false;
      btn.textContent = `+ ${t("add_to_order")} (${item.price} DH)`;
      btn.onclick = () => {
        addToCart(item.id);
        modal.classList.remove("open");
      };
    }
    modal.classList.add("open");
  }

  function updateCartUI() {
    const totalCount = cart.reduce((acc, c) => acc + c.qty, 0);
    document.querySelectorAll("[data-cart-count]").forEach((el) => {
      el.textContent = totalCount;
    });

    const body = document.getElementById("cart-drawer-items");
    const totalEl = document.getElementById("cart-drawer-total");
    const actionsEl = document.getElementById("cart-drawer-actions");
    if (!body) return;

    if (!cart.length) {
      body.innerHTML = `<p style="color:var(--text-muted); padding:28px 0; text-align:center;">${t("cart_empty")}</p>`;
      if (totalEl) totalEl.textContent = "0 DH";
      if (actionsEl) actionsEl.style.display = "none";
      return;
    }

    if (actionsEl) actionsEl.style.display = "flex";
    let total = 0;
    body.innerHTML = cart
      .map((c) => {
        const item = DATA.menuItems.find((m) => m.id === c.id);
        const unitPrice = item ? item.price : c.price || 0;
        const itemName = item ? loc(item.name) : c.name || c.id;
        const itemImg = item ? item.img : c.img || "assets/real/logo-hf-gardenia.jpeg";
        const sub = unitPrice * c.qty;
        total += sub;
        const safeId = c.id.replace(/'/g, "\\'");
        return `
          <div class="cart-item">
            <div style="display:flex; align-items:center; gap:12px;">
              <img src="${itemImg}" alt="${itemName}" style="width:52px;height:52px;object-fit:cover;border-radius:10px;border:1px solid var(--border-subtle);">
              <div>
                <div style="font-weight:600;font-size:0.9rem;">${itemName}</div>
                <div style="font-size:0.8rem;color:var(--gold);">${unitPrice} DH × ${c.qty} = <strong>${sub} DH</strong></div>
              </div>
            </div>
            <div class="qty-controls">
              <button class="qty-btn" onclick="GardeniaUI.changeQty('${safeId}', -1)" aria-label="Minus">-</button>
              <span style="min-width:18px;text-align:center;font-weight:700;font-size:0.88rem;">${c.qty}</span>
              <button class="qty-btn" onclick="GardeniaUI.changeQty('${safeId}', 1)" aria-label="Plus">+</button>
            </div>
          </div>
        `;
      })
      .join("");

    if (totalEl) totalEl.textContent = `${total} DH`;
  }

  function getCurrentPage() {
    return window.location.pathname.split("/").pop() || "index.html";
  }

  function renderChrome() {
    const page = getCurrentPage();
    const open = isRestaurantOpen();
    const tableFromUrl = new URLSearchParams(window.location.search).get("table") || "1";

    // Scroll progress bar
    if (!document.getElementById("scroll-progress-bar")) {
      const sp = document.createElement("div");
      sp.id = "scroll-progress-bar";
      sp.className = "scroll-progress";
      document.body.prepend(sp);
    }

    const headerHost = document.getElementById("site-header");
    if (headerHost) {
      const promoHtml = DATA.business.promoBanner
        ? `<div style="background:linear-gradient(90deg,var(--gold-deep),var(--gold),var(--gold-deep));color:#09090b;text-align:center;font-weight:700;font-size:0.84rem;padding:6px 12px;">✨ ${DATA.business.promoBanner}</div>`
        : "";
      headerHost.innerHTML = `
        ${promoHtml}
        <div class="top-strip">
          <div class="container top-strip-inner">
            <div class="top-strip-left">
              <span class="live-badge ${open ? "" : "closed"}">
                <span class="live-dot"></span>
                <span>${open ? t("open_now") : t("closed_now")}</span>
              </span>
              <span>📍 ${t("top_address")} (${ltrSpan(DATA.business.plusCode)})</span>
            </div>
            <div class="top-strip-right">
              <span>${formatBidiHtml(t("top_hours"))}</span>
              <a href="https://wa.me/${DATA.business.whatsappE164}" target="_blank" rel="noopener" style="color:#4ade80;font-weight:700;">💬 ${ltrSpan(DATA.business.whatsappDisplay)}</a>
              <a href="${DATA.business.telHref}" style="color:var(--gold-bright);font-weight:700;">📞 ${ltrSpan(DATA.business.phoneDisplay)}</a>
            </div>
          </div>
        </div>
        <nav class="navbar" id="main-navbar">
          <div class="container nav-inner">
            <a href="index.html" class="brand">
              <img src="assets/real/logo-hf-gardenia.jpeg" alt="HF Gardénia Logo" class="brand-logo">
              <div class="brand-text">
                <span class="brand-name">HF GARDÉNIA</span>
                <span class="brand-loc">Laâyoune • Maroc</span>
              </div>
            </a>

            <ul class="nav-links" id="nav-links">
              <li><a href="index.html" class="${page === "index.html" ? "active" : ""}">${t("nav_home")}</a></li>
              <li><a href="menu.html" class="${page === "menu.html" ? "active" : ""}">${t("nav_menu")}</a></li>
              <li><a href="experience.html" class="${page === "experience.html" ? "active" : ""}">${t("nav_exp")}</a></li>
              <li><a href="avis-galerie.html" class="${page === "avis-galerie.html" ? "active" : ""}">${t("nav_reviews")}</a></li>
              <li><a href="blog.html" class="${page === "blog.html" ? "active" : ""}">${t("nav_blog")}</a></li>
              <li><a href="reservation.html" class="${page === "reservation.html" ? "active" : ""}">${t("nav_reserve")}</a></li>
            </ul>

            <div class="nav-actions">
              <div class="lang-switcher" role="group" aria-label="Language selector">
                <button class="lang-btn ${currentLang === "fr" ? "active" : ""}" onclick="GardeniaUI.setLang('fr')">FR</button>
                <button class="lang-btn ${currentLang === "en" ? "active" : ""}" onclick="GardeniaUI.setLang('en')">EN</button>
                <button class="lang-btn ${currentLang === "ar" ? "active" : ""}" onclick="GardeniaUI.setLang('ar')">AR</button>
              </div>
              <button class="cart-pill" onclick="GardeniaUI.openCart()" aria-label="Open order drawer">
                <span>🍽️</span>
                <span class="hide-mobile">${t("order_cart")}</span>
                <span class="cart-count" data-cart-count>0</span>
              </button>
              <button onclick="GardeniaUI.openTableModal()" class="btn btn-outline btn-sm hide-mobile">🛎️ ${t("table_mode_btn")}</button>
              <button class="mobile-toggle" onclick="GardeniaUI.toggleMobileNav()" aria-label="Menu">☰</button>
            </div>
          </div>
        </nav>
      `;
    }

    const footerHost = document.getElementById("site-footer");
    if (footerHost) {
      footerHost.innerHTML = `
        <footer class="footer">
          <div class="container">
            <div class="footer-grid">
              <div>
                <div class="brand" style="margin-bottom:16px;">
                  <img src="assets/real/logo-hf-gardenia.jpeg" alt="HF Gardénia" class="brand-logo">
                  <div class="brand-text">
                    <span class="brand-name">HF GARDÉNIA</span>
                    <span class="brand-loc">Restaurant • Salon • Traiteur</span>
                  </div>
                </div>
                <p style="color:var(--text-soft);font-size:0.9rem;margin-bottom:18px;">${t("footer_desc")}</p>
                <div style="display:flex;gap:10px;flex-wrap:wrap;">
                  <a href="${DATA.business.links.instagram}" target="_blank" rel="noopener" class="pill pill-gold">IG @hfgardenia (${DATA.business.socialStats.igFollowers})</a>
                  <a href="${DATA.business.links.facebook}" target="_blank" rel="noopener" class="pill pill-gold">FB Hfgardenia (${DATA.business.socialStats.fbFollowers})</a>
                </div>
              </div>
              <div>
                <h4>${t("footer_nav")}</h4>
                <ul class="footer-links">
                  <li><a href="index.html">${t("nav_home")}</a></li>
                  <li><a href="menu.html">${t("nav_menu")}</a></li>
                  <li><a href="experience.html">${t("nav_exp")}</a></li>
                  <li><a href="avis-galerie.html">${t("nav_reviews")}</a></li>
                  <li><a href="blog.html">${t("nav_blog")}</a></li>
                  <li><a href="reservation.html">${t("nav_reserve")}</a></li>
                  <li><a href="qr-table-card.html">${t("qr_menu_btn")} (A5)</a></li>
                </ul>
              </div>
              <div>
                <h4>${t("footer_hours")}</h4>
                <ul class="footer-links">
                  ${DATA.business.hoursWeekly
                    .map((h) => `<li style="display:flex;justify-content:space-between;gap:12px;"><span>${loc(h.day)}</span><strong style="color:var(--gold-bright);">${ltrSpan(h.time)}</strong></li>`)
                    .join("")}
                </ul>
              </div>
              <div>
                <h4>${t("footer_contact")}</h4>
                <ul class="footer-links">
                  <li>📍 ${loc(DATA.business.address)}</li>
                  <li>📞 <a href="${DATA.business.telHref}" style="color:var(--gold-bright);font-weight:700;">${ltrSpan(DATA.business.phoneDisplay)}</a></li>
                  <li>💬 <a href="https://wa.me/${DATA.business.whatsappE164}" target="_blank" rel="noopener" style="color:#4ade80;font-weight:700;">${t("whatsapp_short")} : ${ltrSpan(DATA.business.whatsappDisplay)}</a></li>
                  <li>✉️ <a href="mailto:${DATA.business.email}">${DATA.business.email}</a></li>
                  <li>🗺️ <a href="${DATA.business.links.googleMaps}" target="_blank" rel="noopener">${t("concierge_maps")}</a></li>
                  <li>📖 <a href="${DATA.business.links.flipMenu}" target="_blank" rel="noopener">${t("concierge_flip")}</a></li>
                  <li><a href="qr-table-card.html" class="btn btn-outline btn-sm" style="margin-top:8px;">📱 ${t("qr_menu_btn")}</a></li>
                </ul>
              </div>
            </div>
            <div class="footer-bottom">
              <span>${t("footer_rights")}</span>
              <span>Boulevard Moulay Ismail • Laâyoune 70000 • 100% Halal • 🛵 Livraison Gratuite • <a href="admin.html" style="color:var(--gold);font-weight:600;">🔐 ${t("admin_link")}</a></span>
            </div>
          </div>
        </footer>

        <div class="floating-cta ${page === "index.html" && window.scrollY < 220 ? "is-hidden-top" : ""}" id="floating-cta-bar">
          <button onclick="GardeniaUI.openTableModal()" class="btn btn-glass btn-sm">🛎️ ${t("table_mode_btn")}</button>
          <a href="https://wa.me/${DATA.business.whatsappE164}" target="_blank" rel="noopener" class="btn btn-sm" style="background:#22c55e;color:#052e16;font-weight:700;">💬 ${t("whatsapp_short")}</a>
          <a href="${DATA.business.telHref}" class="btn btn-gold btn-sm hide-mobile">📞 ${ltrSpan(DATA.business.phoneDisplay)}</a>
        </div>
      `;
    }

    let overlays = document.getElementById("gardenia-overlays");
    if (!overlays) {
      overlays = document.createElement("div");
      overlays.id = "gardenia-overlays";
      document.body.appendChild(overlays);
    }
    overlays.innerHTML = `
      <div class="overlay drawer-overlay" id="cart-overlay" onclick="if(event.target===this) GardeniaUI.closeCart()">
        <div class="drawer">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;">
            <h3 style="font-family:var(--font-display);font-size:1.7rem;color:var(--gold-bright);">${t("cart_title")}</h3>
            <button class="close-btn" onclick="GardeniaUI.closeCart()">✕</button>
          </div>
          <p style="font-size:0.85rem;color:var(--text-soft);margin-bottom:18px;">${t("cart_sub")}</p>
          <div id="cart-drawer-items" style="flex:1;"></div>
          <div style="padding-top:18px;border-top:1px solid var(--border-strong);margin-top:14px;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;font-size:1.1rem;">
              <span>${t("cart_total")}</span>
              <strong id="cart-drawer-total" style="font-size:1.45rem;color:var(--gold-bright);">0 DH</strong>
            </div>
            <div id="cart-drawer-actions" style="display:flex;flex-direction:column;gap:10px;">
              <button onclick="GardeniaUI.sendCartToWhatsApp()" class="btn" style="width:100%;background:#22c55e;color:#052e16;font-weight:800;">💬 ${t("cart_wa_btn")}</button>
              <a href="${DATA.business.telHref}" class="btn btn-gold" style="width:100%;">📞 ${t("cart_call_btn")}</a>
              <button onclick="GardeniaUI.copyOrderSummary()" class="btn btn-outline" style="width:100%;">📋 ${t("cart_copy_btn")}</button>
              <button onclick="GardeniaUI.clearCart()" class="btn btn-glass btn-sm" style="width:100%;">${t("cart_clear_btn")}</button>
            </div>
          </div>
        </div>
      </div>

      <div class="overlay" id="table-overlay" onclick="if(event.target===this) GardeniaUI.closeTableModal()">
        <div class="modal-box" style="max-width:560px;text-align:center;">
          <button class="close-btn" onclick="GardeniaUI.closeTableModal()" style="position:absolute;top:16px;right:16px;">✕</button>
          <div class="eyebrow">HF Gardénia • Express</div>
          <h3 style="font-family:var(--font-display);font-size:1.85rem;color:var(--gold-bright);margin-bottom:8px;">${t("table_mode_title")}</h3>
          <p style="font-size:0.9rem;color:var(--text-soft);margin-bottom:18px;">${t("table_mode_sub")}</p>
          <div style="display:flex;align-items:center;justify-content:center;gap:12px;margin-bottom:20px;">
            <label for="table-number-input" style="font-weight:700;font-size:0.92rem;">${t("table_num_lbl")} :</label>
            <input type="number" id="table-number-input" class="form-control" min="1" max="50" value="${tableFromUrl}" style="width:90px;text-align:center;font-weight:800;color:var(--gold-bright);">
          </div>
          <div class="table-action-grid" style="margin-bottom:18px;">
            <button onclick="GardeniaUI.sendTableRequest('${t("table_req_cutlery")}')" class="btn btn-outline btn-sm" style="white-space:normal;padding:12px 10px;">${t("table_req_cutlery")}</button>
            <button onclick="GardeniaUI.sendTableRequest('${t("table_req_water")}')" class="btn btn-outline btn-sm" style="white-space:normal;padding:12px 10px;">${t("table_req_water")}</button>
            <button onclick="GardeniaUI.sendTableRequest('${t("table_req_bill")}')" class="btn btn-outline btn-sm" style="white-space:normal;padding:12px 10px;">${t("table_req_bill")}</button>
            <button onclick="GardeniaUI.sendTableRequest('${t("table_req_waiter")}')" class="btn btn-gold btn-sm" style="white-space:normal;padding:12px 10px;">${t("table_req_waiter")}</button>
          </div>
          <a id="table-wa-direct" href="https://wa.me/${DATA.business.whatsappE164}" target="_blank" rel="noopener" class="btn btn-sm" style="display:none;background:#22c55e;color:#052e16;font-weight:800;">💬 Envoyer aussi sur WhatsApp Serveur</a>
        </div>
      </div>

      <div class="overlay" id="quickview-overlay" onclick="if(event.target===this) this.classList.remove('open')">
        <div class="modal-box" style="max-width:560px;padding:24px;">
          <button class="close-btn" onclick="document.getElementById('quickview-overlay').classList.remove('open')" style="position:absolute;top:14px;right:14px;z-index:2;">✕</button>
          <img id="qv-img" src="" alt="" style="width:100%;height:290px;object-fit:cover;border-radius:10px;margin-bottom:16px;border:1px solid var(--border-subtle);">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:8px;">
            <span id="qv-cat" class="dish-cat" style="margin:0;"></span>
            <strong id="qv-price" style="font-size:1.35rem;color:var(--gold-bright);"></strong>
          </div>
          <h3 id="qv-title" style="font-family:var(--font-display);font-size:1.85rem;margin-bottom:10px;"></h3>
          <p id="qv-desc" style="color:var(--text-soft);font-size:0.95rem;margin-bottom:20px;"></p>
          <button id="qv-add-btn" class="btn btn-gold" style="width:100%;"></button>
        </div>
      </div>

      <div class="overlay" id="reel-overlay" onclick="if(event.target===this) GardeniaUI.closeReelModal()">
        <div class="cinema-modal">
          <div class="cinema-progress-row" id="cinema-progress"></div>
          <div style="position:absolute;top:24px;left:14px;right:14px;z-index:8;display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <span id="cinema-badge" class="reel-views">Reel</span>
            <div style="display:flex;gap:6px;align-items:center;">
              <button class="btn btn-glass btn-sm" id="cinema-mode-btn" onclick="GardeniaUI.toggleReelViewMode()" style="display:none;padding:6px 10px;font-size:0.74rem;background:rgba(10,11,9,0.78);border-color:var(--gold);color:var(--gold-bright);">📸 Galerie HD</button>
              <button class="close-btn" id="cinema-mute-btn" onclick="GardeniaUI.toggleReelMute()" aria-label="Sound" style="display:none;font-size:0.85rem;">🔇</button>
              <button class="close-btn" id="cinema-pause-btn" onclick="GardeniaUI.toggleReelPause()" aria-label="Pause" style="font-size:0.85rem;">❚❚</button>
              <button class="close-btn" onclick="GardeniaUI.closeReelModal()" aria-label="Close">✕</button>
            </div>
          </div>
          <div class="cinema-media-stage" id="cinema-stage" style="top:64px;bottom:106px;"></div>
          <button id="cinema-prev-btn" onclick="GardeniaUI.stepReelSlide(-1)" aria-label="Previous" style="position:absolute;left:10px;top:50%;transform:translateY(-50%);z-index:8;width:36px;height:36px;border-radius:50%;background:rgba(10,11,9,0.68);color:#fff;font-size:1.2rem;">‹</button>
          <button id="cinema-next-btn" onclick="GardeniaUI.stepReelSlide(1)" aria-label="Next" style="position:absolute;right:10px;top:50%;transform:translateY(-50%);z-index:8;width:36px;height:36px;border-radius:50%;background:rgba(10,11,9,0.68);color:#fff;font-size:1.2rem;">›</button>
          <div class="cinema-footer" style="background:rgba(10,11,9,0.96);border-top:1px solid var(--border-subtle);padding:14px 16px;">
            <h3 id="cinema-title" style="font-family:var(--font-display);font-size:1.35rem;color:#fff;margin-bottom:2px;line-height:1.15;"></h3>
            <p id="cinema-caption" style="color:var(--gold-bright);font-size:0.8rem;margin-bottom:10px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;"></p>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button id="cinema-order-btn" class="btn btn-gold btn-sm" style="flex:1;">+ ${t("reel_order_btn")}</button>
              <a id="cinema-ext-link" href="https://www.instagram.com/hfgardenia/reels/" target="_blank" rel="noopener" class="btn btn-glass btn-sm">Instagram ↗</a>
            </div>
          </div>
        </div>
      </div>

      <div class="overlay" id="qr-overlay" onclick="if(event.target===this) GardeniaUI.closeQR()">
        <div class="modal-box" style="max-width:460px;text-align:center;">
          <button class="close-btn" onclick="GardeniaUI.closeQR()" style="position:absolute;top:16px;right:16px;">✕</button>
          <img src="assets/real/logo-hf-gardenia.jpeg" alt="HF Gardénia" style="width:74px;height:74px;border-radius:16px;margin:0 auto 14px;border:1px solid var(--gold);">
          <h3 style="font-family:var(--font-display);font-size:1.8rem;color:var(--gold-bright);margin-bottom:8px;">${t("qr_modal_title")}</h3>
          <p style="font-size:0.9rem;color:var(--text-soft);margin-bottom:20px;">${t("qr_modal_desc")}</p>
          <div style="background:#fff;padding:18px;border-radius:18px;display:inline-block;margin-bottom:18px;box-shadow:0 12px 30px rgba(0,0,0,0.45);">
            <img src="assets/qr-menu.png" alt="QR Code Menu Restaurant Gardénia" style="width:210px;height:210px;">
          </div>
          <div style="font-size:0.84rem;color:var(--text-soft);margin-bottom:18px;">
            <div><strong>HF GARDÉNIA • Laâyoune</strong></div>
            <div>📞 ${ltrSpan(DATA.business.phoneDisplay)} • 💬 ${ltrSpan(DATA.business.whatsappDisplay)}</div>
          </div>
          <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
            <a href="qr-table-card.html" class="btn btn-gold btn-sm">🖨️ ${t("qr_print_btn")}</a>
            <a href="${DATA.business.links.flipMenu}" target="_blank" rel="noopener" class="btn btn-outline btn-sm">📖 ${t("concierge_flip")}</a>
          </div>
        </div>
      </div>
    `;

    updateCartUI();
  }

  function applyLanguage(lang) {
    currentLang = lang;
    localStorage.setItem("gardenia_lang", lang);
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";

    renderChrome();

    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const key = el.getAttribute("data-i18n");
      const val = t(key);
      if (currentLang === "ar" && val.includes("\u2066")) {
        el.innerHTML = formatBidiHtml(val);
      } else {
        el.textContent = val;
      }
    });
    document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
      const key = el.getAttribute("data-i18n-placeholder");
      el.setAttribute("placeholder", t(key));
    });

    if (typeof window.onGardeniaLangChange === "function") {
      window.onGardeniaLangChange(lang);
    }
  }

  function initObservers() {
    const navbar = document.getElementById("main-navbar");
    const progBar = document.getElementById("scroll-progress-bar");
    const floatBar = () => document.getElementById("floating-cta-bar");
    const isHome = getCurrentPage() === "index.html";
    window.addEventListener("scroll", () => {
      if (navbar) navbar.classList.toggle("scrolled", window.scrollY > 30);
      const fb = floatBar();
      if (fb && isHome) fb.classList.toggle("is-hidden-top", window.scrollY < 220);
      if (progBar) {
        const docH = document.documentElement.scrollHeight - window.innerHeight;
        const pct = docH > 0 ? Math.min(100, (window.scrollY / docH) * 100) : 0;
        progBar.style.width = pct + "%";
      }
    });

    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) e.target.classList.add("visible");
        });
      },
      { threshold: 0.1 }
    );
    document.querySelectorAll(".reveal").forEach((el) => io.observe(el));
  }

  function injectSchemaOrg() {
    if (document.getElementById("gardenia-jsonld")) return;
    const script = document.createElement("script");
    script.id = "gardenia-jsonld";
    script.type = "application/ld+json";
    script.textContent = JSON.stringify({
      "@context": "https://schema.org",
      "@type": "Restaurant",
      "name": DATA.business.name,
      "alternateName": DATA.business.brandCode,
      "telephone": "+212528981801",
      "email": DATA.business.email,
      "address": {
        "@type": "PostalAddress",
        "streetAddress": "5Q4W+P89, Boulevard Moulay Ismail",
        "addressLocality": "Laâyoune",
        "postalCode": "70000",
        "addressCountry": "MA"
      },
      "aggregateRating": {
        "@type": "AggregateRating",
        "ratingValue": "3.9",
        "reviewCount": "518"
      },
      "servesCuisine": ["Moroccan", "Sahrawi", "Seafood", "Sushi", "Grill", "Italian", "Fast Food", "Cafe"],
      "priceRange": "$$",
      "openingHoursSpecification": [{
        "@type": "OpeningHoursSpecification",
        "dayOfWeek": ["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
        "opens": "12:30",
        "closes": "02:00"
      }],
      "acceptsReservations": "True",
      "sameAs": [DATA.business.links.facebook, DATA.business.links.instagram, DATA.business.links.googleMaps]
    });
    document.head.appendChild(script);
  }

  function initPanoViewer(stageId, toggleBtnId) {
    const stage = document.getElementById(stageId);
    if (!stage) return;
    const toggleBtn = document.getElementById(toggleBtnId);
    if (stage.dataset.panoInit === "1") {
      if (toggleBtn) {
        toggleBtn.textContent = stage.dataset.panoPaused === "1" ? t("pano_resume") : t("pano_pause");
      }
      return;
    }
    stage.dataset.panoInit = "1";
    stage.dataset.panoPaused = "0";
    let posPx = 0;
    let dragging = false;
    let startX = 0;
    let lastPos = 0;
    let paused = false;

    function updateLabel() {
      if (toggleBtn) toggleBtn.textContent = paused ? t("pano_resume") : t("pano_pause");
    }

    function step() {
      if (!paused && !dragging) {
        posPx -= 0.35;
        stage.style.backgroundPosition = `${posPx}px 52%`;
      }
      requestAnimationFrame(step);
    }

    stage.addEventListener("pointerdown", (e) => {
      dragging = true;
      startX = e.clientX;
      lastPos = posPx;
      stage.setPointerCapture?.(e.pointerId);
    });
    stage.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      posPx = lastPos + (e.clientX - startX) * 1.15;
      stage.style.backgroundPosition = `${posPx}px 52%`;
    });
    const endDrag = () => { dragging = false; };
    stage.addEventListener("pointerup", endDrag);
    stage.addEventListener("pointercancel", endDrag);
    stage.addEventListener("pointerleave", endDrag);

    if (toggleBtn) {
      toggleBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        paused = !paused;
        stage.dataset.panoPaused = paused ? "1" : "0";
        updateLabel();
      });
    }
    updateLabel();
    requestAnimationFrame(step);
  }

  window.GardeniaUI = {
    t,
    loc,
    ltrSpan,
    formatBidiHtml,
    crestSvg: CREST_SVG,
    getLang: () => currentLang,
    setLang: applyLanguage,
    addToCart,
    addBatchToCart,
    addCustomItem,
    changeQty,
    clearCart,
    copyOrderSummary,
    sendCartToWhatsApp,
    openDishQuickView,
    openReelModal,
    closeReelModal,
    stepReelSlide,
    toggleReelPause,
    toggleReelMute,
    toggleReelViewMode,
    initPanoViewer,
    sendTableRequest,
    pushServiceAlert,
    openTableModal: () => document.getElementById("table-overlay")?.classList.add("open"),
    closeTableModal: () => document.getElementById("table-overlay")?.classList.remove("open"),
    openCart: () => document.getElementById("cart-overlay")?.classList.add("open"),
    closeCart: () => document.getElementById("cart-overlay")?.classList.remove("open"),
    openQR: () => document.getElementById("qr-overlay")?.classList.add("open"),
    closeQR: () => document.getElementById("qr-overlay")?.classList.remove("open"),
    toggleMobileNav: () => document.getElementById("nav-links")?.classList.toggle("open"),
    showToast,
    isOpen: isRestaurantOpen
  };

  document.addEventListener("DOMContentLoaded", () => {
    injectSchemaOrg();
    applyLanguage(currentLang);
    initObservers();
    if (window.GardeniaCloud && typeof window.GardeniaCloud.syncPublicCatalog === "function") {
      window.GardeniaCloud.syncPublicCatalog().then(() => {
        window.GardeniaCloud.subscribePublicCatalog();
      });
    }
  });
})();
