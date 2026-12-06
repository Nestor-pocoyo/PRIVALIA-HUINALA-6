(function () {
  "use strict";

  const config = window.PORTAL_CONFIG;
  const sessionKey = "tesoreria-sector-vi-portal-session-v1";
  const historyLimitKey = "sector-vi-historial-viviendas-v1";
  const historyLimitMs = 24 * 60 * 60 * 1000;
  const adminIdleMs = 15 * 60 * 1000;
  const adminActivityKey = "tesoreria-sector-vi-admin-activity-v1";
  let adminVerified = false;
  let adminIdleTimer = null;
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
      const target=button.dataset.panelTarget;
      if(target==='inicio')playIntro(target);
      else {showPanel(target);window.scrollTo({top:0,behavior:'auto'});}
    }, reduced ? 0 : 160);
  }

  function populateYears(select, includeNextYear = false, firstYear = minimumYear) {
    const current = Math.max(minimumYear, new Date().getFullYear());
    const latest = current + (includeNextYear ? 1 : 0);
    select.innerHTML = Array.from({ length: latest - firstYear + 1 }, (_, index) => latest - index).map((year) => `<option value="${year}">${year}</option>`).join("");
    select.value = String(current);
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
  function clearSession() { adminVerified = false; window.clearTimeout(adminIdleTimer); sessionStorage.removeItem(sessionKey); sessionStorage.removeItem(adminActivityKey); }

  function lockAdmin(message) {
    const session = readSession();
    clearSession();
    $("#adminWorkspace").hidden = true;
    $("#adminLogin").hidden = false;
    $("#adminPassword").value = "";
    $("#adminSummary").hidden = true;
    $("#adminCalendar").hidden = true;
    $("#adminPaymentRows").innerHTML = "";
    $("#adminAgreementRows").innerHTML = "";
    $("#adminActivity").innerHTML = "";
    $("#adminLoginStatus").textContent = message || "";
    if (session?.access_token) fetch(`${baseUrl()}/auth/v1/logout?scope=local`, {
      method:"POST", headers:{apikey:config.anonKey,Authorization:`Bearer ${session.access_token}`}
    }).catch(() => {});
  }

  function checkAdminIdle() {
    if (!readSession()?.access_token) return;
    const last=Number(sessionStorage.getItem(adminActivityKey));
    if (!last || Date.now()-last >= adminIdleMs) { lockAdmin("Sesión cerrada por inactividad. Vuelve a iniciar sesión."); return; }
    window.clearTimeout(adminIdleTimer);
    adminIdleTimer=window.setTimeout(checkAdminIdle, Math.max(1,adminIdleMs-(Date.now()-last)));
  }

  function noteAdminActivity() {
    if (!adminVerified || !readSession()?.access_token) return;
    const last=Number(sessionStorage.getItem(adminActivityKey));
    if (last && Date.now()-last >= adminIdleMs) { checkAdminIdle(); return; }
    sessionStorage.setItem(adminActivityKey,String(Date.now()));
    checkAdminIdle();
  }

  function allowHistoryHome(home) {
    const session = readSession();
    if (adminVerified && session?.access_token && (!session.expiresAt || session.expiresAt > Date.now())) return true;
    try {
      const now = Date.now();
      let entries = JSON.parse(localStorage.getItem(historyLimitKey) || '[]');
      if (!Array.isArray(entries)) entries = [];
      entries = entries.filter(e => typeof e?.home === 'string' && Number.isFinite(e.at) && e.at > now - historyLimitMs && e.at <= now);
      if (!entries.some(e => e.home === home)) {
        if (entries.length >= 2) return false;
        entries.push({home, at:now});
      }
      localStorage.setItem(historyLimitKey, JSON.stringify(entries));
      return true;
    } catch { return false; }
  }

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

  async function showLastPublication() {
    const status = $("#publicationInfo"); if (!status) return;
    if (!isReady()) { status.textContent="Última publicación: no disponible"; return; }
    try {
      const response = await fetch(`${baseUrl()}/rest/v1/rpc/ultima_publicacion_portal`,{method:'POST',headers:{apikey:config.anonKey,'Content-Type':'application/json'},body:'{}',cache:'no-store'});
      if(!response.ok) throw new Error('No disponible');
      const timestamp=await response.json(), when=new Date(timestamp);
      if(!timestamp||Number.isNaN(when.getTime())) { status.textContent="Aún no hay pagos publicados"; return; }
      status.textContent=`Última actualización publicada: ${new Intl.DateTimeFormat('es-MX',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Monterrey'}).format(when)}`;
    } catch { status.textContent="Última publicación: no disponible"; }
  }

  async function downloadReceipt(path, bucket = config.receiptBucket || "comprobantes-publicos", filename = "") {
    const encoded = String(path).split("/").map(encodeURIComponent).join("/");
    const signed = await api(`storage/v1/object/sign/${encodeURIComponent(bucket)}/${encoded}`, {
      method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({expiresIn:60})
    });
    if (!signed?.signedURL) throw new Error("No se pudo obtener el comprobante.");
    const suffix = signed.signedURL.startsWith('/storage/v1/') ? signed.signedURL : `/storage/v1${signed.signedURL}`;
    const response = await fetch(`${baseUrl()}${suffix}`, {cache:"no-store"});
    if (!response.ok) throw new Error("El comprobante ya no está disponible.");
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url; link.download = filename || String(path).split("/").pop() || "comprobante.pdf";
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  async function searchReports(event) {
    event?.preventDefault();
    const status = $("#reportsStatus"), list = $("#reportsList");
    const year = Number($("#reportsYear").value), month = Number($("#reportsMonth").value);
    const params = new URLSearchParams({select:"report_year,report_month,storage_path",report_year:`eq.${year}`,order:"report_month.desc"});
    if (month) params.set("report_month", `eq.${month}`);
    try {
      status.classList?.add('is-loading');
      status.textContent = "Buscando reportes…";
      const reports = await api(`rest/v1/monthly_reports?${params}`);
      list.innerHTML = reports.length ? reports.map(report => `<article class="report-item"><strong>${escapeHtml(months[report.report_month])} ${escapeHtml(report.report_year)}</strong><button type="button" class="button primary" data-report-path="${escapeHtml(report.storage_path)}" data-year="${escapeHtml(report.report_year)}" data-month="${escapeHtml(report.report_month)}">Descargar PDF</button></article>`).join("") : '<p class="muted">No hay reportes publicados para este periodo.</p>';
      status.textContent = `${reports.length} reporte(s) encontrado(s)`;
    } catch(error) { status.textContent = "No fue posible consultar los reportes."; list.textContent = error.message; }
    finally { status.classList?.remove('is-loading'); }
  }

  async function uploadReport(event) {
    event.preventDefault();
    const status = $("#uploadReportStatus"), button = event.currentTarget.querySelector('button[type="submit"]');
    try {
      const year=Number($("#uploadReportYear").value), month=Number($("#uploadReportMonth").value), file=$("#uploadReportFile").files[0];
      if(!readSession()?.access_token) throw new Error("Inicia sesión como administrador.");
      if(!file || file.size>26214400 || new TextDecoder().decode(await file.slice(0,5).arrayBuffer())!=="%PDF-") throw new Error("Selecciona un PDF válido de hasta 25 MB.");
      button.disabled=true; status.textContent="Publicando reporte…";
      const path=`${year}/${String(month).padStart(2,'0')}/${crypto.randomUUID()}.pdf`;
      await api(`storage/v1/object/reportes-mensuales/${path}`,{method:"POST",headers:{"Content-Type":"application/pdf"},body:file});
      await api("rest/v1/rpc/publicar_reporte",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({p_year:year,p_month:month,p_path:path})});
      $("#uploadReportFile").value="";
      status.textContent=`Reporte de ${months[month]} ${year} publicado.`;
    } catch(error) { status.textContent=`No se pudo publicar: ${error.message}`; }
    finally { button.disabled=false; }
  }

  function renderCalendar(statuses, year, payments = []) {
    const current = `${new Date().getFullYear()}-${String(new Date().getMonth()+1).padStart(2,'0')}`;
    $("#adminCalendarMonths").innerHTML = months.slice(1).map((name, index) => {
      const period=`${year}-${String(index+1).padStart(2,'0')}`, raw=statuses?.[period] || "Sin dato";
      const covered=raw==="Pagado" || raw==="Anualidad", review=raw==="En revisión" || raw==="En conflicto";
      const type=covered?"paid":review?"review":raw==="Pendiente"?"pending":"unknown";
      const label=covered?(raw==="Anualidad"?"Anualidad":"Pagado"):review?"Revisar":raw==="Pendiente"?"Pendiente":period>current?"Futuro":"Sin dato";
      const mark=type==='paid'?'✓':type==='review'||type==='pending'?'!':'—';
      const registered=payments.filter(p=>String(p.payment_date||'').slice(0,7)===period && p.status==='Aplicado').reduce((sum,p)=>sum+Number(p.amount||0),0);
      return `<div class="month-chip ${type}" title="${escapeHtml(name)}: ${escapeHtml(raw)}"><strong>${escapeHtml(name)} ${escapeHtml(year)} <span aria-hidden="true">${mark}</span></strong><small>${label}</small>${registered>0?`<small>${escapeHtml(money(registered))} registrado</small>`:''}</div>`;
    }).join("");
    $("#adminCalendarNote").textContent = statuses ? "Los importes corresponden a pagos aplicados en cada mes; pueden cubrir otro periodo o concepto." : "Aún no se ha publicado el estado mensual. Actualiza y publica desde Tesorería.";
    $("#adminCalendar").hidden=false;
  }

  function renderAgreement(agreement) {
    const review=String(agreement.status||'').startsWith('Revisar');
    const schedule=Array.isArray(agreement.schedule)?agreement.schedule:null;
    const installmentValid=item=>Number.isFinite(Number(item.amount))&&Number(item.amount)>0&&item.paid!==null&&item.paid!==''&&Number.isFinite(Number(item.paid))&&Number(item.paid)>=0&&/^\d{4}-\d{2}-\d{2}$/.test(item.due_date||'');
    const total=Number(agreement.total_installments);
    const countable=schedule?.length>0&&Number.isInteger(total)&&total===schedule.length&&schedule.every(installmentValid);
    const completed=countable?schedule.filter(item=>Number(item.paid)>=Number(item.amount)).length:0;
    const progress=countable?`${completed}/${total} pagos completos${review?' · Por revisar':''}`:'Avance de pagos no disponible';
    const rows=schedule?.length ? `<div class="installment-grid">${schedule.map((item,index)=>{
      const due=Number(item.amount),paid=Number(item.paid),valid=installmentValid(item);
      const complete=valid&&paid>=due,partial=valid&&paid>0&&!complete;
      const type=review||!valid?'review':complete?'paid':partial?'partial':'pending';
      const label=review||!valid?'Por revisar':complete?'Pagado':partial?'Abono parcial':'Pendiente';
      return `<div class="installment-card ${type}"><strong>Pago ${escapeHtml(item.number||index+1)}</strong><small>${item.due_date?escapeHtml(date(item.due_date)):'Sin fecha'}</small><small>${label}</small>${valid?`<small>${escapeHtml(money(paid))} de ${escapeHtml(money(due))}</small>`:''}</div>`;
    }).join('')}</div>` : '<p class="muted">El calendario del convenio aún no está disponible. Actualiza Tesorería para publicarlo.</p>';
    return `<article class="agreement-item"><strong>${escapeHtml(agreement.plan||'Convenio')}</strong><span>${escapeHtml(agreement.agreement_code||'Sin código')} · ${escapeHtml(agreement.status||'Sin estado')}</span><span><strong>${escapeHtml(progress)}</strong></span><span>Saldo: ${escapeHtml(money(agreement.balance))}${agreement.next_due_date?` · Próximo: ${escapeHtml(date(agreement.next_due_date))}`:''}</span>${review?'<p class="muted">Los importes requieren revisión antes de confirmar el estado de cada pago.</p>':''}${rows}</article>`;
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
    const month = Number($("#historyMonth").value || 0);
    const street = $("#historyStreet").value;
    const home = selectedHome(street, $("#historyNumber").value);
    if (!home) {
      status.textContent = "Selecciona una calle y un número";
      rows.innerHTML = '<tr><td colspan="6" class="table-message">Selecciona una vivienda para consultar sus pagos.</td></tr>';
      return;
    }
    if (!allowHistoryHome(home)) {
      status.textContent = "Límite de viviendas alcanzado";
      rows.innerHTML = '<tr><td colspan="6" class="table-message">Puedes consultar hasta dos viviendas en 24 horas desde este navegador. Inténtalo más tarde o inicia sesión como Admin.</td></tr>';
      return;
    }
    try {
      status.classList?.add('is-loading');
      status.textContent = "Buscando pagos…";
      const payments = [];
      for (let offset = 0; ; offset += 500) {
        const result = await api('rest/v1/rpc/consultar_historial_limitado', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({p_home:home,p_year:Number($("#historyYear").value),p_month:month,p_offset:offset})});
        if (result?.limited) throw new Error('Se alcanzó el límite de consultas. Inténtalo de nuevo en unos minutos.');
        if (!Array.isArray(result?.payments)) throw new Error('No fue posible consultar los pagos.');
        const page = result.payments;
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
    } finally { status.classList?.remove('is-loading'); }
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
      if (response.status === 429) throw new Error("Demasiados intentos. Espera unos minutos y vuelve a intentar.");
      if (!response.ok) throw new Error(session.error_description || session.msg || "No se pudo iniciar sesión.");
      saveSession({...session, expiresAt: Date.now() + (Number(session.expires_in) || 3600) * 1000});
      const profile = await api(`rest/v1/profiles?select=role&id=eq.${encodeURIComponent(session.user.id)}`);
      if (profile?.[0]?.role !== "admin") throw new Error("Esta cuenta no tiene permisos de Administración.");
      adminVerified = true;
      sessionStorage.setItem(adminActivityKey,String(Date.now()));
      checkAdminIdle();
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
        api(`rest/v1/dwellings?select=home_code,owner_name,payment_status,last_payment_date,agreement_status,monthly_status&home_code=eq.${encodedHome}&limit=1`),
        api(`rest/v1/payment_records?select=payment_date,concept,folio,amount,status&home_code=eq.${encodedHome}&payment_year=eq.${encodeURIComponent(year)}&order=payment_date.desc,folio.desc`),
        api(`rest/v1/regularization_agreements?select=agreement_code,plan,current_installment,total_installments,balance,status,next_due_date,schedule&home_code=eq.${encodedHome}&order=updated_at.desc`)
      ]);
      const dwelling = dwellings[0];
      $("#adminHomeName").textContent = dwelling?.home_code || home;
      $("#adminOwner").textContent = dwelling?.owner_name || "Sin propietario registrado";
      $("#adminPaymentStatus").textContent = dwelling?.payment_status || "Sin estado";
      $("#adminLastPayment").textContent = dwelling?.last_payment_date ? `Último pago: ${date(dwelling.last_payment_date)}` : "Sin pago registrado";
      $("#adminAgreementStatus").textContent = dwelling?.agreement_status || (agreements.length ? "Con convenio" : "Sin convenio");
      $("#adminAgreementDetail").textContent = agreements.length ? `${agreements.length} convenio(s) registrado(s)` : "Sin convenio activo";
      renderCalendar(dwelling?.monthly_status, year, payments);
      summary.hidden = false;
      paymentRows.innerHTML = payments.length ? payments.map((payment) => `<tr><td data-label="Fecha">${escapeHtml(date(payment.payment_date))}</td><td data-label="Concepto">${escapeHtml(payment.concept || "Pago")}</td><td data-label="Folio">${escapeHtml(payment.folio || "—")}</td><td data-label="Monto" class="amount">${escapeHtml(money(payment.amount))}</td><td data-label="Estatus">${escapeHtml(payment.status || "—")}</td></tr>`).join("") : '<tr><td colspan="5" class="table-message">No hay pagos de ese año.</td></tr>';
      agreementRows.innerHTML = agreements.length ? agreements.map(renderAgreement).join("") : '<p class="muted">No hay convenios para esta vivienda.</p>';
    } catch (error) {
      console.error(error);
      summary.hidden = true;
      $("#adminCalendar").hidden = true;
      paymentRows.innerHTML = `<tr><td colspan="5" class="table-message">${escapeHtml(error.message)}</td></tr>`;
      agreementRows.innerHTML = '<p class="muted">No fue posible consultar los convenios.</p>';
    }
  }

  async function loadActivity() {
    const target=$("#adminActivity");
    target.textContent="Consultando actividad…";
    try {
      const [rows,profiles]=await Promise.all([
        api('rest/v1/admin_activity_log?select=occurred_at,actor_id,action,detail&order=occurred_at.desc&limit=50'),
        api('rest/v1/profiles?select=id,email')
      ]);
      if (!adminVerified) return;
      target.innerHTML=rows.length?rows.map(row=>{
        const when=new Date(row.occurred_at);
        const time=Number.isNaN(when.getTime())?'Fecha no disponible':new Intl.DateTimeFormat('es-MX',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Monterrey'}).format(when);
        const detail=row.detail||{};
        const description=row.action==='publicacion'?`Datos publicados · ${detail.pagos ?? 0} pagos · ${detail.viviendas ?? 0} viviendas`:row.action==='comprobante'?`Comprobante vinculado · ${detail.vivienda || 'Vivienda'} · folio ${detail.folio || '—'}`:row.action==='reporte'?`Reporte publicado · ${detail.mes || '—'}/${detail['año'] || '—'}`:'Actividad registrada';
        const actor=profiles.find(profile=>profile.id===row.actor_id)?.email || 'Sistema';
        return `<article class="agreement-item"><strong>${escapeHtml(description)}</strong><span>${escapeHtml(time)} · ${escapeHtml(actor)}</span></article>`;
      }).join(''):'<p class="muted">Todavía no hay actividad registrada.</p>';
    } catch { if (adminVerified) target.textContent='No fue posible consultar la actividad. Inténtalo de nuevo.'; }
  }

  function resumeAdmin() {
    const session = readSession();
    if (!session?.access_token || !session?.user?.id) return;
    if (!Number(sessionStorage.getItem(adminActivityKey)) || Date.now()-Number(sessionStorage.getItem(adminActivityKey)) >= adminIdleMs) { lockAdmin("Sesión cerrada por inactividad. Vuelve a iniciar sesión."); return; }
    if (session.expiresAt && session.expiresAt <= Date.now() + 30000) { clearSession(); return; }
    api(`rest/v1/profiles?select=role&id=eq.${encodeURIComponent(session.user.id)}`).then((profile) => {
      if (profile?.[0]?.role === "admin") {
        if (!readSession()?.access_token) return;
        adminVerified = true;
        checkAdminIdle();
        if (!adminVerified) return;
        $("#adminLogin").hidden = true;
        $("#adminWorkspace").hidden = false;
      }
    }).catch(clearSession);
  }

  function initialize() {
    ['pointerdown','keydown','touchstart'].forEach(type=>document.addEventListener(type,noteAdminActivity,{passive:true}));
    document.addEventListener('visibilitychange',checkAdminIdle);
    showLastPublication();
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')showLastPublication()});
    populateYears($("#historyYear"));
    populateYears($("#adminYear"), true, 2023);
    populateYears($("#reportsYear"));
    populateYears($("#uploadReportYear"));
    populateMonths($("#historyMonth"));
    populateMonths($("#reportsMonth"));
    $("#uploadReportMonth").innerHTML=months.slice(1).map((month,index)=>`<option value="${index+1}">${month}</option>`).join("");
    $("#uploadReportMonth").value=String(new Date().getMonth()+1);
    $("#historyStreet").addEventListener("change", () => populateHouseNumbers($("#historyStreet"), $("#historyNumber"), false));
    $("#adminStreet").addEventListener("change", () => {
      populateHouseNumbers($("#adminStreet"), $("#adminNumber"), false);
      $("#adminSummary").hidden = true;
      $("#adminCalendar").hidden = true;
      $("#adminPaymentRows").innerHTML = "";
      $("#adminAgreementRows").innerHTML = '<p class="muted">Consulta una vivienda para ver sus convenios.</p>';
    });
    $("#adminNumber").addEventListener("change", () => {
      $("#adminSummary").hidden = true;
      $("#adminCalendar").hidden = true;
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
    $("#adminYear").addEventListener("change",()=>{ $("#adminSummary").hidden=true; $("#adminCalendar").hidden=true; $("#adminPaymentRows").innerHTML=""; });
    $("#reportsFilters").addEventListener("submit",searchReports);
    $("#reportsList").addEventListener("click",async event=>{
      const button=event.target.closest("[data-report-path]"); if(!button)return;
      const original=button.textContent;button.disabled=true;button.textContent='Preparando PDF…';
      try { await downloadReceipt(button.dataset.reportPath,"reportes-mensuales",`Reporte_${button.dataset.year}-${String(button.dataset.month).padStart(2,'0')}.pdf`); }
      catch(error) { $("#reportsStatus").textContent=error.message; }
      finally {button.disabled=false;button.textContent=original;}
    });
    $("#reportUploadForm").addEventListener("submit",uploadReport);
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
      const original=button.textContent;
      button.disabled = true;
      button.textContent='Preparando comprobante…';
      try { await downloadReceipt(button.dataset.receipt); }
      catch (error) { $("#publicStatus").textContent = error.message; }
      finally { button.disabled = false; button.textContent=original; }
    });
    $("#adminLogin").addEventListener("submit", signIn);
    $("#adminFilters").addEventListener("submit", loadAdmin);
    $("#loadActivity").addEventListener("click", loadActivity);
    $("#logoutButton").addEventListener("click", () => lockAdmin(""));
    showPanel("inicio");
    playIntro("inicio");
    resumeAdmin();
  }

  initialize();
})();

