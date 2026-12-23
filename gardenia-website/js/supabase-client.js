/* =========================================================
   RESTAURANT GARDÉNIA (HF GARDÉNIA) — SUPABASE LIVE CONNECTOR
   Connects storefront, Table Butler, VIP Experience Shield,
   Storage Photo Uploads & Patron Dashboard to Supabase Postgres.
   Falls back seamlessly to localStorage when offline.
   ========================================================= */

(function () {
  const SUPABASE_URL = "https://oziwnpgfsmypaqckwdnz.supabase.co";
  const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_6UEU7Qj-De9N9Y7POeyMTg_9ZyVUHyg";
  const OVERRIDE_KEY = "gardenia_admin_overrides_v1";

  let client = null;
  let publicChannel = null;
  let alertsChannel = null;
  let isOnline = false;

  function getClient() {
    if (client) return client;
    if (!window.supabase || typeof window.supabase.createClient !== "function") {
      return null;
    }
    try {
      client = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true
        }
      });
      return client;
    } catch (e) {
      console.warn("Supabase client init skipped:", e);
      return null;
    }
  }

  function applyBusinessRow(row) {
    if (!row || !window.GARDENIA_DATA) return;
    const b = window.GARDENIA_DATA.business;
    if (row.phone_display) {
      b.phoneDisplay = row.phone_display;
      b.phoneRaw = row.phone_display.replace(/\D/g, "");
      b.telHref = "tel:+212" + b.phoneRaw.replace(/^0/, "");
    }
    if (row.whatsapp_display) {
      b.whatsappDisplay = row.whatsapp_display;
      const wRaw = row.whatsapp_display.replace(/\D/g, "");
      b.whatsappE164 = wRaw.startsWith("212") ? wRaw : "212" + wRaw.replace(/^0/, "");
    }
    if (row.email) b.email = row.email;
    if (row.forced_status) b.forcedStatus = row.forced_status;
    if (typeof row.promo_banner === "string") b.promoBanner = row.promo_banner;
    if (row.address) b.address = Object.assign({}, b.address, row.address);
    if (row.hours_summary) b.hoursSummary = Object.assign({}, b.hoursSummary, row.hours_summary);
  }

  const VIGNETTE_IMGS = new Set([
    "assets/real/les-huitres.jpg",
    "assets/real/steak-grille.jpg",
    "assets/real/pizza-gardenia.jpg",
    "assets/real/pasticcio.jpg",
    "assets/real/croquettes-pomme-terre.jpg",
    "assets/real/salade-chef.jpg",
    "assets/real/salade-nicoise.jpg",
    "assets/real/ensalada-marroqui.jpg",
    "assets/real/enhanced/les-huitres.jpg",
    "assets/real/enhanced/steak-grille.jpg",
    "assets/real/enhanced/pizza-gardenia.jpg",
    "assets/real/enhanced/pasticcio.jpg",
    "assets/real/enhanced/croquettes-pomme-terre.jpg",
    "assets/real/enhanced/salade-chef.jpg",
    "assets/real/enhanced/salade-nicoise.jpg",
    "assets/real/enhanced/ensalada-marroqui.jpg"
  ]);

  const DEFAULT_CAT_BY_PAGE_ID = {
    sec_1: "salades",
    sec_2: "marocain",
    sec_3: "grill",
    sec_4: "mer",
    sec_5: "italien",
    sec_6: "fastfood",
    sec_7: "sushi",
    sec_8: "cafe"
  };

  function mapMenuRow(row) {
    const imgPath = row.img || "assets/real/logo-hf-gardenia.jpeg";
    const defList = (window.GARDENIA_DEFAULT_DATA && window.GARDENIA_DEFAULT_DATA.menuItems) || [];
    const defMatch = defList.find((m) => m.id === row.id);
    const frame = VIGNETTE_IMGS.has(imgPath) ? "vignette" : (defMatch && defMatch.img === imgPath ? defMatch.photoFrame : undefined);
    return {
      id: row.id,
      sort_order: row.sort_order ?? 99,
      category: row.category,
      price: Number(row.price) || 0,
      popular: !!row.popular,
      available: row.available !== false,
      tags: Array.isArray(row.tags) ? row.tags : ["halal"],
      img: imgPath,
      photoFrame: frame,
      name: row.name || { fr: row.id, en: row.id, ar: row.id },
      desc: row.description || { fr: "", en: "", ar: "" }
    };
  }

  function mapFlipbookRow(row) {
    const defSecs = (window.GARDENIA_DEFAULT_DATA && window.GARDENIA_DEFAULT_DATA.fullFlipbookSections) || [];
    const defMatch = defSecs.find((s, i) => "sec_" + (i + 1) === row.id || s.page === row.page_label);
    return {
      id: row.id,
      catId: (defMatch && defMatch.catId) || DEFAULT_CAT_BY_PAGE_ID[row.id] || "all",
      sort_order: row.sort_order ?? 99,
      page: row.page_label || row.id,
      title: row.title || { fr: "", en: "", ar: "" },
      items: Array.isArray(row.items) ? row.items : []
    };
  }

  function persistLocalSnapshot() {
    try {
      const D = window.GARDENIA_DATA;
      if (!D) return;
      const snap = {
        business: {
          phoneDisplay: D.business.phoneDisplay,
          whatsappDisplay: D.business.whatsappDisplay,
          email: D.business.email,
          forcedStatus: D.business.forcedStatus || "auto",
          promoBanner: D.business.promoBanner || ""
        },
        menuItems: D.menuItems,
        fullFlipbookSections: D.fullFlipbookSections
      };
      localStorage.setItem(OVERRIDE_KEY, JSON.stringify(snap));
    } catch (e) {}
  }

  function refreshStorefrontUI() {
    if (window.GardeniaUI && typeof window.GardeniaUI.setLang === "function") {
      window.GardeniaUI.setLang(window.GardeniaUI.getLang());
    }
    window.dispatchEvent(new CustomEvent("gardenia:cloud-updated", { detail: { online: isOnline } }));
  }

  async function syncPublicCatalog() {
    const sb = getClient();
    if (!sb) return false;
    try {
      const [settingsRes, dishesRes, sectionsRes] = await Promise.all([
        sb.from("site_settings").select("*").eq("id", "main").maybeSingle(),
        sb.from("menu_items").select("*").order("sort_order", { ascending: true }),
        sb.from("flipbook_sections").select("*").order("sort_order", { ascending: true })
      ]);

      if (settingsRes.error && dishesRes.error && sectionsRes.error) {
        return false;
      }

      if (settingsRes.data) {
        applyBusinessRow(settingsRes.data);
      }
      if (Array.isArray(dishesRes.data) && dishesRes.data.length > 0) {
        window.GARDENIA_DATA.menuItems = dishesRes.data.map(mapMenuRow);
      }
      if (Array.isArray(sectionsRes.data) && sectionsRes.data.length > 0) {
        window.GARDENIA_DATA.fullFlipbookSections = sectionsRes.data.map(mapFlipbookRow);
      }

      isOnline = true;
      window.GARDENIA_DATA._cloudConnected = true;
      persistLocalSnapshot();
      refreshStorefrontUI();
      return true;
    } catch (e) {
      console.warn("Supabase catalog sync fallback to local cache:", e);
      return false;
    }
  }

  function subscribePublicCatalog() {
    const sb = getClient();
    if (!sb || publicChannel) return null;
    try {
      publicChannel = sb
        .channel("gardenia-public-live")
        .on("postgres_changes", { event: "*", schema: "public", table: "site_settings" }, () => syncPublicCatalog())
        .on("postgres_changes", { event: "*", schema: "public", table: "menu_items" }, () => syncPublicCatalog())
        .on("postgres_changes", { event: "*", schema: "public", table: "flipbook_sections" }, () => syncPublicCatalog())
        .subscribe();
      return publicChannel;
    } catch (e) {
      return null;
    }
  }

  async function submitAlert(alertObj) {
    const sb = getClient();
    if (!sb) return { ok: false, reason: "offline" };
    const type = String(alertObj?.type || "Service Table").trim().slice(0, 60) || "Service Table";
    const table = String(alertObj?.table || "Salle").trim().slice(0, 120) || "Salle";
    const message = String(alertObj?.message || "").trim().slice(0, 2000);
    if (!message) return { ok: false, reason: "empty" };
    try {
      // Anonymous storefront visitors have INSERT-only permission (no SELECT on service_alerts)
      const { error } = await sb.from("service_alerts").insert({
        alert_type: type,
        table_label: table,
        message,
        status: "new"
      });
      if (error) {
        console.warn("Alert cloud insert error:", error.message);
        return { ok: false, error: error.message };
      }
      isOnline = true;
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  }

  function isPatronUser(user) {
    return !!user && user.app_metadata && user.app_metadata.role === "patron";
  }

  async function getPatronSession() {
    const sb = getClient();
    if (!sb) return null;
    try {
      const { data, error } = await sb.auth.getSession();
      if (error || !data?.session) return null;
      const { data: userRes } = await sb.auth.getUser();
      const verifiedUser = userRes?.user || data.session.user;
      if (!isPatronUser(verifiedUser)) return null;
      return { session: data.session, user: verifiedUser };
    } catch (e) {
      return null;
    }
  }

  async function signInPatron(email, password) {
    const sb = getClient();
    if (!sb) return { error: { message: "Connexion cloud indisponible hors ligne." } };
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) return { error };
    if (!isPatronUser(data.user)) {
      await sb.auth.signOut();
      return { error: { message: "Accès réservé exclusivement au compte Patron HF Gardénia." } };
    }
    isOnline = true;
    return { data };
  }

  async function signOutPatron() {
    const sb = getClient();
    if (!sb) return;
    if (alertsChannel) {
      try { sb.removeChannel(alertsChannel); } catch (e) {}
      alertsChannel = null;
    }
    await sb.auth.signOut();
  }

  async function sendPasswordReset(email) {
    const sb = getClient();
    if (!sb) return { error: { message: "Connexion cloud indisponible." } };
    const redirectTo =
      window.location.protocol === "http:" || window.location.protocol === "https:"
        ? window.location.origin + window.location.pathname
        : SUPABASE_URL;
    return sb.auth.resetPasswordForEmail(email, { redirectTo });
  }

  async function updatePatronPassword(newPassword) {
    const sb = getClient();
    if (!sb) return { error: { message: "Connexion cloud indisponible." } };
    return sb.auth.updateUser({ password: newPassword });
  }

  async function upsertMenuItem(item, sortOrder) {
    const sb = getClient();
    if (!sb) return { error: { message: "offline" } };
    return sb.from("menu_items").upsert({
      id: item.id,
      sort_order: sortOrder ?? item.sort_order ?? 1,
      category: item.category,
      price: Number(item.price) || 1,
      popular: !!item.popular,
      available: item.available !== false,
      tags: Array.isArray(item.tags) ? item.tags : ["halal"],
      img: item.img,
      name: item.name,
      description: item.desc
    });
  }

  async function deleteMenuItem(id) {
    const sb = getClient();
    if (!sb) return { error: { message: "offline" } };
    return sb.from("menu_items").delete().eq("id", id);
  }

  async function updateFlipbookSection(sec, idx) {
    const sb = getClient();
    if (!sb) return { error: { message: "offline" } };
    const secId = sec.id || "sec_" + (idx + 1);
    return sb.from("flipbook_sections").upsert({
      id: secId,
      sort_order: sec.sort_order ?? idx + 1,
      page_label: sec.page,
      title: sec.title,
      items: sec.items || []
    });
  }

  async function saveSiteSettings(b) {
    const sb = getClient();
    if (!sb) return { error: { message: "offline" } };
    return sb.from("site_settings").upsert({
      id: "main",
      phone_display: b.phoneDisplay,
      whatsapp_display: b.whatsappDisplay,
      email: b.email,
      forced_status: b.forcedStatus || "auto",
      promo_banner: b.promoBanner || "",
      address: b.address,
      hours_summary: b.hoursSummary
    });
  }

  async function fetchAlerts() {
    const sb = getClient();
    if (!sb) return { data: null, error: { message: "offline" } };
    return sb
      .from("service_alerts")
      .select("id, alert_type, table_label, message, status, created_at")
      .order("created_at", { ascending: false })
      .limit(80);
  }

  async function resolveAlert(id) {
    const sb = getClient();
    if (!sb) return { error: { message: "offline" } };
    return sb.from("service_alerts").update({ status: "done" }).eq("id", id);
  }

  async function clearAlerts() {
    const sb = getClient();
    if (!sb) return { error: { message: "offline" } };
    return sb.from("service_alerts").delete().gt("id", 0);
  }

  function subscribeAlerts(onNewAlert) {
    const sb = getClient();
    if (!sb) return null;
    if (alertsChannel) {
      try { sb.removeChannel(alertsChannel); } catch (e) {}
    }
    alertsChannel = sb
      .channel("gardenia-patron-alerts")
      .on("postgres_changes", { event: "*", schema: "public", table: "service_alerts" }, (payload) => {
        if (typeof onNewAlert === "function") onNewAlert(payload);
      })
      .subscribe();
    return alertsChannel;
  }

  async function uploadDishPhoto(blob, fileNameHint) {
    const sb = getClient();
    if (!sb) return null;
    const safeName = (fileNameHint || "dish")
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, "-")
      .slice(0, 40);
    const path = `dishes/${Date.now()}-${safeName}.jpg`;
    const { error } = await sb.storage.from("menu-photos").upload(path, blob, {
      contentType: "image/jpeg",
      upsert: true
    });
    if (error) {
      console.warn("Storage upload error:", error.message);
      return null;
    }
    const { data } = sb.storage.from("menu-photos").getPublicUrl(path);
    return data?.publicUrl || null;
  }

  async function restoreDefaultsToCloud(defaults) {
    const sb = getClient();
    if (!sb || !defaults) return { error: { message: "offline" } };
    const b = defaults.business;
    await saveSiteSettings(b);
    const dishRows = defaults.menuItems.map((m, idx) => ({
      id: m.id,
      sort_order: idx + 1,
      category: m.category,
      price: Number(m.price) || 1,
      popular: !!m.popular,
      available: m.available !== false,
      tags: m.tags || ["halal"],
      img: m.img,
      name: m.name,
      description: m.desc
    }));
    await sb.from("menu_items").upsert(dishRows);
    const secRows = defaults.fullFlipbookSections.map((s, idx) => ({
      id: "sec_" + (idx + 1),
      sort_order: idx + 1,
      page_label: s.page,
      title: s.title,
      items: s.items
    }));
    return sb.from("flipbook_sections").upsert(secRows);
  }

  window.GardeniaCloud = {
    url: SUPABASE_URL,
    isOnline: () => isOnline,
    getClient,
    syncPublicCatalog,
    subscribePublicCatalog,
    submitAlert,
    getPatronSession,
    signInPatron,
    signOutPatron,
    sendPasswordReset,
    updatePatronPassword,
    upsertMenuItem,
    deleteMenuItem,
    updateFlipbookSection,
    saveSiteSettings,
    fetchAlerts,
    resolveAlert,
    clearAlerts,
    subscribeAlerts,
    uploadDishPhoto,
    restoreDefaultsToCloud
  };
})();
