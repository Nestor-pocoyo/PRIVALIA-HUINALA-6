(function () {
  "use strict";

  const config = window.PORTAL_CONFIG;
  const sessionKey = "tesoreria-sector-vi-portal-session-v1";
  const minimumYear = 2026;
  const months = ["Todos", "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
  // Mismo catálogo de viviendas que el simulador de regularización.
  const homes = {
    CALIPSO: [101,103,105,107,115,117,119,121,123,125,127,129,131],
    CLIO: Array.from({length:22}, (_,i) => 101 + i * 2),
    OLIMPIA: [...Array.from({length:35}, (_,i) => 100 + i),136,138,140,142,144,146,148,150],
    ORION: [...Array.from({length:35}, (_,i) => 101 + i),137,139,141,143],
    PARIS: [...Array.from({length:50}, (_,i) => 100 + i),151,153]
  };

  const $ = (selector) => document.querySelector(selector);
  const escapeHtml = (value) => String(value == null ? "" : value).replace(/[&<>'"]/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#039;", '"': "&quot;" })[character]);
  const money = (value) => new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(Number(value || 0));
  const date = (value) => value ? new Intl.DateTimeFormat("es-MX", { dateStyle: "medium" }).format(new Date(`${value}T12:00:00`)) : "—";
  const baseUrl = () => String(config?.supabaseUrl || "").replace(/\/$/, "");
  const isReady = () => baseUrl() && config?.anonKey && !baseUrl().includes("TU-PROYECTO");
  let introTimer = null;
  let introTarget = null;
  let choosing = false;
  let regularizationCleanup = null;

  function showPanel(id) {
    if (id === "regularizacion") openRegularization();
    document.body.classList.toggle("showing-regularization", id === "regularizacion");
    document.querySelectorAll("[data-panel]").forEach((panel) => {
      const active = panel.id === id;
      panel.hidden = !active;
      panel.classList.toggle("active", active);
    });
    document.querySelectorAll("[data-panel-target]").forEach((button) => button.classList.toggle("active", button.dataset.panelTarget === id));
    window.location.hash = id;
  }

  function playIntro(id) {
    if (introTarget) return;
    introTarget = id;
    const overlay = $("#introOverlay");
    const frame = document.createElement("iframe");
    frame.title = "Animación de bienvenida de Privalia";
    frame.src = id === "inicio" ? "intro.html" : "intro.html?short=1";
    overlay.replaceChildren(frame);
    overlay.hidden = false;
    document.querySelector("main").inert = true;
    document.querySelector("header").inert = true;
    introTimer = window.setTimeout(finishIntro, 6000);
  }

  function finishIntro() {
    if (!introTarget) return;
    const target = introTarget;
    introTarget = null;
    window.clearTimeout(introTimer);
    showPanel(target);
    window.scrollTo({top:0, behavior:"auto"});
    document.querySelector("main").inert = false;
    document.querySelector("header").inert = false;
    const overlay = $("#introOverlay");
    overlay.hidden = true;
    overlay.replaceChildren();
  }

  function choosePanel(button) {
    if (choosing || introTarget) return;
    choosing = true;
    button.classList.add("is-choosing");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.setTimeout(() => {
      button.classList.remove("is-choosing");
      choosing = false;
      $("#mainNavigation").classList.remove("is-open");
      $("#mobileMenuToggle").setAttribute("aria-expanded", "false");
      $("#mobileMenuToggle").setAttribute("aria-label", "Abrir menú");
      playIntro(button.dataset.panelTarget);
    }, reduced ? 0 : 200);
  }

  function populateYears(select) {
    const current = Math.max(minimumYear, new Date().getFullYear());
    select.innerHTML = Array.from({ length: current - minimumYear + 1 }, (_, index) => current - index).map((year) => `<option value="${year}">${year}</option>`).join("");
  }

  function populateMonths(select) {
    select.innerHTML = months.map((month, index) => `<option value="${index}">${month}</option>`).join("");
  }

  function populateHouseNumbers(street, number, optional) {
    const values = homes[street.value];
    number.disabled = !values;
    number.innerHTML = values
      ? `<option value="">${optional ? "Todos los números" : "Selecciona un número"}</option>${values.map(n => `<option value="${n}">${n}</option>`).join("")}`
      : '<option value="">Primero selecciona una calle</option>';
  }

  function selectedHome(street, number) {
    return homes[street]?.includes(Number(number)) ? `${street}-${Number(number)}` : "";
  }

  function readSession() {
    try { return JSON.parse(sessionStorage.getItem(sessionKey) || "null"); } catch { return null; }
  }

  function saveSession(session) { sessionStorage.setItem(sessionKey, JSON.stringify(session)); }
  function clearSession() { sessionStorage.removeItem(sessionKey); }

  async function api(path, options = {}) {
    if (!isReady()) throw new Error("El portal todavía no está configurado.");
    const session = readSession();
    const headers = new Headers(options.headers || {});
    headers.set("apikey", config.anonKey);
    if (session?.access_token) headers.set("Authorization", `Bearer ${session.access_token}`);
    const response = await fetch(`${baseUrl()}/${path.replace(/^\//, "")}`, { ...options, headers });
    const text = await response.text();
    let payload = null;
    try { payload = text ? JSON.parse(text) : null; } catch { payload = text; }
    if (!response.ok) throw new Error(payload?.message || payload?.error_description || text || `Error ${response.status}`);
    return payload;
  }

  async function downloadReceipt(path) {
    const encoded = String(path).split("/").map(encodeURIComponent).join("/");
    const signed = await api(`storage/v1/object/sign/${encodeURIComponent(config.receiptBucket || "comprobantes-publicos")}/${encoded}`, {
      method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({expiresIn:60})
    });
    if (!signed?.signedURL) throw new Error("No se pudo obtener el comprobante.");
    const suffix = signed.signedURL.startsWith('/storage/v1/') ? signed.signedURL : `/storage/v1${signed.signedURL}`;
    const response = await fetch(`${baseUrl()}${suffix}`, {cache:"no-store"});
    if (!response.ok) throw new Error("El comprobante ya no está disponible.");
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url; link.download = String(path).split("/").pop() || "comprobante.pdf";
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  function configureRegularization() {
    const whatsappUrl = config?.whatsappUrl;
    const whatsapp = $("#whatsappLink");
    if (whatsappUrl && !whatsappUrl.includes("XXXXXXXXXX")) whatsapp.href = whatsappUrl;
    else whatsapp.hidden = true;
  }

  function openRegularization() {
    const regularizationUrl = config?.regularizationUrl;
    if (!regularizationUrl || regularizationUrl.includes("TU-USUARIO")) return;
    const url = new URL(regularizationUrl, window.location.href);
    url.searchParams.set("sinIntro", "1");
    if (regularizationCleanup) regularizationCleanup();
    const frame = document.createElement("iframe");
    frame.title = "Programa de Regularización";
    frame.src = url.toString();
    frame.setAttribute("scrolling", "no");
    frame.addEventListener("load", () => {
      let frameDocument;
      try { frameDocument = frame.contentDocument; } catch { return; }
      if (!frameDocument?.body) return;
      const responsiveStyle = frameDocument.createElement("style");
      responsiveStyle.textContent = 'header .brand .logo{background-color:#fff;background-size:82%;border-radius:12px}.welcome-logo{background-color:#fff;background-size:78%;border-radius:22px}@media(max-width:420px){.hero h1{font-size:28px;line-height:1.08}}';
      frameDocument.head.appendChild(responsiveStyle);
      let pending = false;
      const resize = () => {
        if (pending) return;
        pending = true;
        window.requestAnimationFrame(() => {
          pending = false;
          if (!frame.isConnected) return;
          const root = frameDocument.getElementById("appRoot");
          const viewportHeight = Math.max(520, window.innerHeight - 125);
          const contentHeight = root && !root.hidden ? Math.ceil(root.getBoundingClientRect().height) : 0;
          const height = Math.max(viewportHeight, contentHeight);
          if (frame.style.height !== `${height}px`) frame.style.height = `${height}px`;
        });
      };
      const sizeObserver = typeof ResizeObserver === "function" ? new ResizeObserver(resize) : null;
      const root = frameDocument.getElementById("appRoot");
      if (root) sizeObserver?.observe(root);
      const changes = new MutationObserver(resize);
      changes.observe(frameDocument.body, {attributes:true, childList:true, subtree:true, attributeFilter:["hidden", "class", "style"]});
      window.addEventListener("resize", resize);
      regularizationCleanup = () => {sizeObserver?.disconnect(); changes.disconnect(); window.removeEventListener("resize", resize);};
      resize();
    });
    $("#regularizationFrame").replaceChildren(frame);
  }

  async function searchPublicHistory(event) {
    event?.preventDefault();
    const status = $("#publicStatus");
    const rows = $("#historyRows");
    if (!isReady()) {
      status.textContent = "Falta configurar el portal";
      rows.innerHTML = '<tr><td colspan="6" class="table-message">Aún no hay conexión configurada.</td></tr>';
      return;
    }
    const params = new URLSearchParams({
      select: "source_key,payment_date,home_code,concept,folio,amount,receipt_path",
      payment_year: `eq.${$("#historyYear").value}`,
      order: "payment_date.desc,folio.desc,source_key.asc",
      limit: "500"
    });
    const month = Number($("#historyMonth").value || 0);
    const street = $("#historyStreet").value;
    const home = selectedHome(street, $("#historyNumber").value);
    if (month) params.set("payment_month", `eq.${month}`);
    if (home) params.set("home_code", `eq.${home}`);
    else if (homes[street]) params.set("home_code", `like.${street}-*`);
    try {
      status.textContent = "Consultando…";
      const payments = [];
      for (let offset = 0; ; offset += 500) {
        params.set("offset", String(offset));
        const page = await api(`rest/v1/public_payment_history?${params.toString()}`);
        payments.push(...page);
        if (page.length < 500) break;
      }
      if (!payments.length) {
        rows.innerHTML = '<tr><td colspan="6" class="table-message">No hay pagos publicados para esos filtros.</td></tr>';
      } else {
        rows.innerHTML = payments.map((payment) => {
          const receipt = payment.receipt_path;
          return `<tr><td data-label="Fecha">${escapeHtml(date(payment.payment_date))}</td><td data-label="Vivienda">${escapeHtml(payment.home_code)}</td><td data-label="Concepto">${escapeHtml(payment.concept || "Pago")}</td><td data-label="Folio">${escapeHtml(payment.folio || "—")}</td><td data-label="Monto" class="amount">${escapeHtml(money(payment.amount))}</td><td data-label="Comprobante">${receipt ? `<button type="button" class="receipt-link" data-receipt="${escapeHtml(receipt)}">Descargar PDF</button>` : '<span class="muted">Pendiente</span>'}</td></tr>`;
        }).join("");
      }
      status.textContent = `${payments.length} pago(s) encontrado(s)`;
    } catch (error) {
      console.error(error);
      status.textContent = "No fue posible consultar";
      rows.innerHTML = `<tr><td colspan="6" class="table-message">${escapeHtml(error.message)}</td></tr>`;
    }
  }

  async function signIn(event) {
    event.preventDefault();
    const status = $("#adminLoginStatus");
    const button = event.currentTarget.querySelector("button[type=submit]");
    try {
      button.disabled = true;
      status.textContent = "Validando acceso…";
      const response = await fetch(`${baseUrl()}/auth/v1/token?grant_type=password`, {
        method: "POST",
        headers: { apikey: config.anonKey, "Content-Type": "application/json" },
        body: JSON.stringify({ email: $("#adminEmail").value.trim(), password: $("#adminPassword").value })
      });
      const session = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(session.error_description || session.msg || "No se pudo iniciar sesión.");
      saveSession({...session, expiresAt: Date.now() + (Number(session.expires_in) || 3600) * 1000});
      const profile = await api(`rest/v1/profiles?select=role&id=eq.${encodeURIComponent(session.user.id)}`);
      if (profile?.[0]?.role !== "admin") throw new Error("Esta cuenta no tiene permisos de Administración.");
      $("#adminLogin").hidden = true;
      $("#adminWorkspace").hidden = false;
      status.textContent = "";
    } catch (error) {
      clearSession();
      status.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  }

  async function loadAdmin(event) {
    event.preventDefault();
    const home = selectedHome($("#adminStreet").value, $("#adminNumber").value);
    const year = $("#adminYear").value;
    const summary = $("#adminSummary");
    const paymentRows = $("#adminPaymentRows");
    const agreementRows = $("#adminAgreementRows");
    if (!home) return;
    paymentRows.innerHTML = '<tr><td colspan="5" class="table-message">Consultando…</td></tr>';
    try {
      const encodedHome = encodeURIComponent(home);
      const [dwellings, payments, agreements] = await Promise.all([
        api(`rest/v1/dwellings?select=home_code,owner_name,payment_status,last_payment_date,agreement_status&home_code=eq.${encodedHome}&limit=1`),
        api(`rest/v1/payment_records?select=payment_date,concept,folio,amount,status&home_code=eq.${encodedHome}&payment_year=eq.${encodeURIComponent(year)}&order=payment_date.desc,folio.desc`),
        api(`rest/v1/regularization_agreements?select=agreement_code,plan,current_installment,total_installments,balance,status,next_due_date&home_code=eq.${encodedHome}&order=updated_at.desc`)
      ]);
      const dwelling = dwellings[0];
      $("#adminHomeName").textContent = dwelling?.home_code || home;
      $("#adminOwner").textContent = dwelling?.owner_name || "Sin propietario registrado";
      $("#adminPaymentStatus").textContent = dwelling?.payment_status || "Sin estado";
      $("#adminLastPayment").textContent = dwelling?.last_payment_date ? `Último pago: ${date(dwelling.last_payment_date)}` : "Sin pago registrado";
      $("#adminAgreementStatus").textContent = dwelling?.agreement_status || (agreements.length ? "Con convenio" : "Sin convenio");
      $("#adminAgreementDetail").textContent = agreements.length ? `${agreements.length} convenio(s) registrado(s)` : "Sin convenio activo";
      summary.hidden = false;
      paymentRows.innerHTML = payments.length ? payments.map((payment) => `<tr><td data-label="Fecha">${escapeHtml(date(payment.payment_date))}</td><td data-label="Concepto">${escapeHtml(payment.concept || "Pago")}</td><td data-label="Folio">${escapeHtml(payment.folio || "—")}</td><td data-label="Monto" class="amount">${escapeHtml(money(payment.amount))}</td><td data-label="Estatus">${escapeHtml(payment.status || "—")}</td></tr>`).join("") : '<tr><td colspan="5" class="table-message">No hay pagos de ese año.</td></tr>';
      agreementRows.innerHTML = agreements.length ? agreements.map((agreement) => `<article class="agreement-item"><strong>${escapeHtml(agreement.plan || "Convenio")}</strong><span>${escapeHtml(agreement.agreement_code || "Sin código")} · ${escapeHtml(agreement.status || "Sin estado")}</span><span>Pago ${escapeHtml(agreement.current_installment || 0)} de ${escapeHtml(agreement.total_installments || 0)}</span><span>Saldo: ${escapeHtml(money(agreement.balance))}${agreement.next_due_date ? ` · Próximo: ${escapeHtml(date(agreement.next_due_date))}` : ""}</span></article>`).join("") : '<p class="muted">No hay convenios para esta vivienda.</p>';
    } catch (error) {
      console.error(error);
      summary.hidden = true;
      paymentRows.innerHTML = `<tr><td colspan="5" class="table-message">${escapeHtml(error.message)}</td></tr>`;
      agreementRows.innerHTML = '<p class="muted">No fue posible consultar los convenios.</p>';
    }
  }

  function resumeAdmin() {
    const session = readSession();
    if (!session?.access_token || !session?.user?.id) return;
    if (session.expiresAt && session.expiresAt <= Date.now() + 30000) { clearSession(); return; }
    api(`rest/v1/profiles?select=role&id=eq.${encodeURIComponent(session.user.id)}`).then((profile) => {
      if (profile?.[0]?.role === "admin") {
        $("#adminLogin").hidden = true;
        $("#adminWorkspace").hidden = false;
      }
    }).catch(clearSession);
  }

  function initialize() {
    populateYears($("#historyYear"));
    populateYears($("#adminYear"));
    populateMonths($("#historyMonth"));
    $("#historyStreet").addEventListener("change", () => populateHouseNumbers($("#historyStreet"), $("#historyNumber"), true));
    $("#adminStreet").addEventListener("change", () => {
      populateHouseNumbers($("#adminStreet"), $("#adminNumber"), false);
      $("#adminSummary").hidden = true;
      $("#adminPaymentRows").innerHTML = "";
      $("#adminAgreementRows").innerHTML = '<p class="muted">Consulta una vivienda para ver sus convenios.</p>';
    });
    $("#adminNumber").addEventListener("change", () => {
      $("#adminSummary").hidden = true;
      $("#adminPaymentRows").innerHTML = "";
      $("#adminAgreementRows").innerHTML = '<p class="muted">Consulta una vivienda para ver sus convenios.</p>';
    });
    configureRegularization();
    document.querySelectorAll("[data-panel-target]").forEach((button) => button.addEventListener("click", () => choosePanel(button)));
    $("#mobileMenuToggle").addEventListener("click", () => {
      const expanded = $("#mainNavigation").classList.toggle("is-open");
      $("#mobileMenuToggle").setAttribute("aria-expanded", String(expanded));
      $("#mobileMenuToggle").setAttribute("aria-label", expanded ? "Cerrar menú" : "Abrir menú");
    });
    $("#homeLink").addEventListener("click", (event) => { event.preventDefault(); playIntro("inicio"); });
    window.addEventListener("message", (event) => {
      const frame = $("#introOverlay iframe");
      if (event.origin === window.location.origin && frame && event.source === frame.contentWindow && event.data?.type === "privalia-intro-finished") finishIntro();
    });
    $("#historyFilters").addEventListener("submit", searchPublicHistory);
    $("#toggleAdminPassword").addEventListener("click", () => {
      const password = $("#adminPassword"), toggle = $("#toggleAdminPassword");
      const visible = password.type === "password";
      password.type = visible ? "text" : "password";
      const label = visible ? "Ocultar contraseña" : "Mostrar contraseña";
      toggle.setAttribute("aria-label", label);
      toggle.setAttribute("title", label);
      toggle.setAttribute("aria-pressed", String(visible));
    });
    $("#historyRows").addEventListener("click", async (event) => {
      const button = event.target.closest("[data-receipt]");
      if (!button) return;
      button.disabled = true;
      try { await downloadReceipt(button.dataset.receipt); }
      catch (error) { $("#publicStatus").textContent = error.message; }
      finally { button.disabled = false; }
    });
    $("#adminLogin").addEventListener("submit", signIn);
    $("#adminFilters").addEventListener("submit", loadAdmin);
    $("#logoutButton").addEventListener("click", () => { clearSession(); $("#adminWorkspace").hidden = true; $("#adminLogin").hidden = false; $("#adminPassword").value = ""; });
    showPanel("inicio");
    playIntro("inicio");
    resumeAdmin();
  }

  initialize();
})();

