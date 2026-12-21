(() => {
  const {
    DAYS_PT,
    DAYS_SHORT,
    MONTHS_SHORT,
    formatBRL,
    formatDuration,
    formatDateBR,
    maskPhone,
    escapeHtml,
    statusBadge,
    buildWhatsAppUrl,
    showToast,
    api
  } = window.JosyUtils;

  const fb = window.JosyFirebase;

  const state = {
    user: null,
    unsubMine: null,
    settings: {},
    services: [],
    businessHours: [],
    activeCategory: 'Todos',
    selectedServiceIds: new Set(),
    calendar: [],
    selectedDate: null,
    slots: [],
    selectedSlot: null,
    cancelTargetId: null,
    cancelTargetCode: null
  };

  function getSelectedServices() {
    return state.services.filter((s) => state.selectedServiceIds.has(s.id));
  }

  function getTotalDuration() {
    return getSelectedServices().reduce((acc, s) => acc + s.duration_minutes, 0);
  }

  function getTotalPrice() {
    return getSelectedServices().reduce((acc, s) => acc + s.price_cents, 0);
  }

  function renderSettingsAndAbout() {
    const s = state.settings;
    const name = s.salon_name || 'Salão da Josy';
    document.title = `${name} — Agendamento Online`;
    document.getElementById('header-salon-name').textContent = name;
    document.getElementById('footer-salon-name').textContent = name;
    document.getElementById('footer-copy-name').textContent = name;
    document.getElementById('footer-year').textContent = new Date().getFullYear();

    if (s.salon_tagline) {
      document.getElementById('hero-tagline').textContent = s.salon_tagline;
    }
    document.getElementById('about-bio').textContent = s.salon_bio || '';
    document.getElementById('about-policy').textContent = s.cancellation_policy || '';
    document.getElementById('footer-address').textContent = s.salon_address || '';
    document.getElementById('footer-instagram').textContent = s.salon_instagram
      ? `Instagram: ${s.salon_instagram}`
      : '';
    document.getElementById('footer-phone').textContent = s.salon_phone
      ? `WhatsApp: ${s.salon_phone}`
      : '';

    const waBtn = document.getElementById('about-whatsapp-btn');
    waBtn.href = buildWhatsAppUrl(
      s.salon_whatsapp || s.salon_phone,
      `Olá Josy! Vim pelo site do ${name} e gostaria de tirar uma dúvida.`
    );

    const hoursList = document.getElementById('about-hours-list');
    const ordered = [1, 2, 3, 4, 5, 6, 0].map((dow) =>
      state.businessHours.find((h) => Number(h.day_of_week) === dow)
    );
    hoursList.innerHTML = ordered
      .filter(Boolean)
      .map((h) => {
        const label = h.is_open ? `${h.open_time} às ${h.close_time}` : 'Fechado';
        return `<li><span>${DAYS_PT[h.day_of_week]}</span><span>${label}</span></li>`;
      })
      .join('');

    const openDays = ordered.filter((h) => h && h.is_open);
    if (openDays.length) {
      const first = DAYS_PT[openDays[0].day_of_week];
      const last = DAYS_PT[openDays[openDays.length - 1].day_of_week];
      document.getElementById('hero-hours-caption').textContent =
        `${first} a ${last} · Hora marcada`;
    }

    const policyNote = document.getElementById('approval-policy-note');
    if (s.require_approval === false) {
      policyNote.textContent =
        'Seu agendamento é confirmado imediatamente após o envio e você acompanha tudo em tempo real.';
    } else {
      policyNote.textContent =
        'Os agendamentos passam pela liberação da Josy para garantir atenção exclusiva. Você acompanha a confirmação em tempo real na área Meus Agendamentos.';
    }
  }

  function renderCategoryFilters() {
    const categories = ['Todos', ...new Set(state.services.map((s) => s.category))];
    const container = document.getElementById('category-filters');
    container.innerHTML = categories
      .map(
        (cat) => `
        <button
          type="button"
          class="pill ${state.activeCategory === cat ? 'active' : ''}"
          data-category="${escapeHtml(cat)}"
        >${escapeHtml(cat)}</button>`
      )
      .join('');

    container.querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.activeCategory = btn.dataset.category;
        renderCategoryFilters();
        renderServicesCatalog();
      });
    });
  }

  function renderServicesCatalog() {
    const container = document.getElementById('services-catalog');
    const filtered =
      state.activeCategory === 'Todos'
        ? state.services
        : state.services.filter((s) => s.category === state.activeCategory);

    if (!filtered.length) {
      container.innerHTML = '<div class="empty-state">Nenhum serviço disponível nesta categoria.</div>';
      return;
    }

    container.innerHTML = filtered
      .map((s) => {
        const selected = state.selectedServiceIds.has(s.id);
        return `
        <article class="service-card ${selected ? 'selected' : ''}">
          <div>
            <div class="service-category">${escapeHtml(s.category)}</div>
            <h3>${escapeHtml(s.name)}</h3>
            <p>${escapeHtml(s.description)}</p>
          </div>
          <div class="service-footer">
            <div class="service-meta">
              <span class="service-price">${formatBRL(s.price_cents)}</span>
              <span class="service-duration">${formatDuration(s.duration_minutes)}</span>
            </div>
            <button
              type="button"
              class="btn btn-sm ${selected ? 'btn-primary' : 'btn-outline'}"
              data-toggle-service="${escapeHtml(s.id)}"
            >
              ${selected ? 'Selecionado ✓' : 'Agendar'}
            </button>
          </div>
        </article>`;
      })
      .join('');

    container.querySelectorAll('[data-toggle-service]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.toggleService;
        const wasSelected = state.selectedServiceIds.has(id);
        toggleServiceSelection(id);
        if (!wasSelected) {
          showToast('Serviço adicionado ao seu agendamento.');
          document.getElementById('agendar').scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    });
  }

  function renderBookingChecklist() {
    const container = document.getElementById('booking-service-checklist');
    container.innerHTML = state.services
      .map((s) => {
        const checked = state.selectedServiceIds.has(s.id);
        return `
        <label class="quick-service-option ${checked ? 'checked' : ''}">
          <input type="checkbox" value="${escapeHtml(s.id)}" ${checked ? 'checked' : ''} />
          <div class="quick-service-info">
            <strong>${escapeHtml(s.name)}</strong>
            <span>${formatDuration(s.duration_minutes)} · ${formatBRL(s.price_cents)}</span>
          </div>
        </label>`;
      })
      .join('');

    container.querySelectorAll('input[type="checkbox"]').forEach((input) => {
      input.addEventListener('change', () => {
        toggleServiceSelection(input.value);
      });
    });
  }

  async function toggleServiceSelection(serviceId) {
    if (state.selectedServiceIds.has(serviceId)) {
      state.selectedServiceIds.delete(serviceId);
    } else {
      state.selectedServiceIds.add(serviceId);
    }
    state.selectedSlot = null;
    renderServicesCatalog();
    renderBookingChecklist();
    renderSummary();
    await refreshCalendarAndSlots();
  }

  async function refreshCalendarAndSlots() {
    const duration = getTotalDuration();
    const hint = document.getElementById('slot-duration-hint');
    const dateStrip = document.getElementById('date-strip');
    const slotsContainer = document.getElementById('slots-container');

    if (duration === 0) {
      hint.textContent = 'Selecione ao menos um serviço acima para ver os horários disponíveis.';
      dateStrip.innerHTML = '';
      slotsContainer.innerHTML =
        '<div class="empty-state">Escolha um ou mais serviços no passo 1 para liberar a agenda.</div>';
      return;
    }

    hint.textContent = `Mostrando horários compatíveis com a duração total de ${formatDuration(duration)}.`;
    slotsContainer.innerHTML = '<div class="empty-state">Carregando disponibilidade...</div>';

    try {
      const { calendar } = await api(`/api/public/calendar?days=21&duration=${duration}`);
      state.calendar = calendar;

      const currentValid = calendar.find(
        (d) => d.date === state.selectedDate && d.open && d.available_count > 0
      );
      if (!currentValid) {
        const firstOpen = calendar.find((d) => d.open && d.available_count > 0);
        state.selectedDate = firstOpen ? firstOpen.date : calendar[0]?.date || null;
      }

      renderDateStrip();
      if (state.selectedDate) {
        await loadSlotsForDate(state.selectedDate);
      }
    } catch (err) {
      slotsContainer.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
    }
  }

  function renderDateStrip() {
    const strip = document.getElementById('date-strip');
    strip.innerHTML = state.calendar
      .slice(0, 16)
      .map((item) => {
        const d = new Date(`${item.date}T12:00:00`);
        const disabled = !item.open || item.available_count === 0;
        const active = item.date === state.selectedDate;
        return `
        <button
          type="button"
          class="date-chip ${active ? 'active' : ''}"
          data-date="${item.date}"
          ${disabled ? 'disabled' : ''}
          title="${escapeHtml(item.reason || `${item.available_count} horários disponíveis`)}"
        >
          <span class="dc-dow">${DAYS_SHORT[d.getDay()]}</span>
          <span class="dc-day">${String(d.getDate()).padStart(2, '0')}</span>
          <span class="dc-month">${MONTHS_SHORT[d.getMonth()]}</span>
        </button>`;
      })
      .join('');

    strip.querySelectorAll('.date-chip:not(:disabled)').forEach((btn) => {
      btn.addEventListener('click', async () => {
        state.selectedDate = btn.dataset.date;
        state.selectedSlot = null;
        renderDateStrip();
        renderSummary();
        await loadSlotsForDate(state.selectedDate);
      });
    });
  }

  async function loadSlotsForDate(dateStr) {
    const duration = getTotalDuration();
    const container = document.getElementById('slots-container');
    if (!dateStr || duration === 0) return;

    try {
      const data = await api(`/api/public/slots?date=${encodeURIComponent(dateStr)}&duration=${duration}`);
      state.slots = data.slots || [];

      if (!data.open) {
        container.innerHTML = `<div class="empty-state">${escapeHtml(data.reason || 'Agenda fechada nesta data.')}</div>`;
        return;
      }
      if (!state.slots.length) {
        container.innerHTML =
          '<div class="empty-state">Sem horários disponíveis para esta duração nesta data. Escolha outro dia acima.</div>';
        return;
      }

      container.innerHTML = `
        <div class="slots-grid">
          ${state.slots
            .map(
              (slot) => `
              <button
                type="button"
                class="slot-btn ${state.selectedSlot?.start_time === slot.start_time ? 'active' : ''}"
                data-slot="${slot.start_time}"
              >${slot.start_time}</button>`
            )
            .join('')}
        </div>`;

      container.querySelectorAll('.slot-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.selectedSlot = state.slots.find((s) => s.start_time === btn.dataset.slot) || null;
          container.querySelectorAll('.slot-btn').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          renderSummary();
        });
      });
    } catch (err) {
      container.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
    }
  }

  function renderMobileBookingBar() {
    const bar = document.getElementById('mobile-booking-bar');
    if (!bar) return;
    const selected = getSelectedServices();
    if (!selected.length) {
      bar.classList.add('hidden');
      return;
    }

    const totalDur = getTotalDuration();
    const totalPrice = getTotalPrice();
    document.getElementById('mobile-bar-total').textContent = formatBRL(totalPrice);
    document.getElementById('mobile-bar-meta').textContent =
      `${selected.length} ${selected.length === 1 ? 'serviço' : 'serviços'} · ${formatDuration(totalDur)}`;
    const cta = document.getElementById('mobile-bar-cta');
    if (cta) {
      cta.textContent = state.selectedSlot ? 'Finalizar dados →' : 'Escolher horário →';
    }
    bar.classList.remove('hidden');
  }

  function renderSummary() {
    renderMobileBookingBar();
    const container = document.getElementById('summary-content');
    const selected = getSelectedServices();

    if (!selected.length) {
      container.innerHTML =
        '<p style="color: var(--ink-muted); font-size: 0.9rem; margin: 14px 0 0;">Nenhum serviço selecionado ainda. Escolha no catálogo ou na lista ao lado.</p>';
      return;
    }

    const totalDur = getTotalDuration();
    const totalPrice = getTotalPrice();

    container.innerHTML = `
      <ul class="summary-list">
        ${selected
          .map(
            (s) => `
            <li>
              <span>${escapeHtml(s.name)} <small style="color:var(--ink-light);">(${formatDuration(s.duration_minutes)})</small></span>
              <strong>${formatBRL(s.price_cents)}</strong>
            </li>`
          )
          .join('')}
      </ul>
      <div class="summary-divider"></div>
      <div class="summary-row">
        <span>Data escolhida</span>
        <strong>${state.selectedDate ? formatDateBR(state.selectedDate) : 'A definir'}</strong>
      </div>
      <div class="summary-row">
        <span>Horário</span>
        <strong>${state.selectedSlot ? `${state.selectedSlot.start_time} às ${state.selectedSlot.end_time}` : 'Escolha um horário'}</strong>
      </div>
      <div class="summary-row">
        <span>Duração estimada</span>
        <strong>${formatDuration(totalDur)}</strong>
      </div>
      <div class="summary-divider"></div>
      <div class="summary-row summary-total">
        <span>Valor estimado</span>
        <span>${formatBRL(totalPrice)}</span>
      </div>
    `;
  }

  function showStandaloneFallback(url) {
    const box = document.getElementById('booking-standalone-fallback');
    const link = document.getElementById('booking-standalone-link');
    if (link) link.href = url || fb.getStandaloneUrl();
    if (box) box.classList.remove('hidden');
  }

  function applyClientProfileToForm() {
    const p = state.clientProfile;
    const nameInput = document.getElementById('client-name');
    const phoneInput = document.getElementById('client-phone');
    const birthInput = document.getElementById('client-birth-date');
    const emailInput = document.getElementById('client-email');

    if (nameInput && !nameInput.value) {
      nameInput.value = p?.name || state.user?.displayName || '';
    }
    if (phoneInput && !phoneInput.value && p?.phone) {
      phoneInput.value = maskPhone(p.phone);
    }
    if (birthInput && !birthInput.value && p?.birth_date) {
      birthInput.value = p.birth_date;
    }
    if (emailInput && !emailInput.value) {
      emailInput.value = p?.email || state.user?.email || '';
    }
  }

  function openWelcomeModal() {
    const modal = document.getElementById('welcome-register-modal');
    if (!modal) return;
    document.getElementById('welcome-modal-error')?.classList.add('hidden');
    if (fb.isInAppBrowser && fb.isInAppBrowser()) {
      document.getElementById('welcome-inapp-note')?.classList.remove('hidden');
    }
    modal.classList.remove('hidden');
  }

  function closeWelcomeModal() {
    document.getElementById('welcome-register-modal')?.classList.add('hidden');
  }

  function openProfileModal(isEditing = false) {
    const errBox = document.getElementById('profile-modal-error');
    errBox.classList.add('hidden');
    document.getElementById('profile-modal-title').textContent = isEditing
      ? 'Meu cadastro'
      : 'Complete seu cadastro';
    document.getElementById('p-name').value =
      state.clientProfile?.name || state.user?.displayName || '';
    document.getElementById('p-phone').value = maskPhone(state.clientProfile?.phone || '');
    document.getElementById('p-birth-date').value = state.clientProfile?.birth_date || '';
    document.getElementById('profile-modal').classList.remove('hidden');
  }

  function closeProfileModal() {
    document.getElementById('profile-modal').classList.add('hidden');
  }

  async function loadClientProfile(autoPromptIfIncomplete = false) {
    if (!state.user) {
      state.clientProfile = null;
      return;
    }
    try {
      const data = await api('/api/clients/me');
      state.clientProfile = data.client || null;
      applyClientProfileToForm();
      renderClientAuthUI();
      if (data.is_new_registration) {
        const firstName = String(
          state.clientProfile?.name || state.user.displayName || 'Cliente'
        )
          .trim()
          .split(/\s+/)[0];
        showToast(`Bem-vinda, ${firstName}! Seu cadastro foi criado com sua conta Google.`);
      }
      if (autoPromptIfIncomplete && data.needs_profile) {
        openProfileModal(false);
      }
    } catch (err) {
      console.error('Erro ao carregar perfil da cliente:', err);
    }
  }

  async function triggerGoogleSignIn(promptProfile = true) {
    try {
      const res = await fb.signInWithGoogle();
      if (res?.redirected) return false;
      state.promptProfileAfterLogin = promptProfile;
      return true;
    } catch (err) {
      showToast(err.message, 'error');
      if (err.needsStandaloneBrowser) showStandaloneFallback(err.standaloneUrl);
      return false;
    }
  }

  function renderClientAuthUI() {
    const headerBtn = document.getElementById('header-client-auth-btn');
    const welcomeBar = document.getElementById('client-welcome-bar');
    const welcomeGreeting = document.getElementById('welcome-user-greeting');
    const welcomeSub = document.getElementById('welcome-user-sub');
    const welcomeAvatar = document.getElementById('welcome-user-avatar');
    const welcomeInitial = document.getElementById('welcome-user-initial');
    const welcomeCompleteBtn = document.getElementById('welcome-bar-complete-btn');
    const welcomeProfileBtn = document.getElementById('welcome-bar-profile-btn');
    const banner = document.getElementById('client-auth-banner');
    const quickBox = document.getElementById('client-quick-signin-box');
    const authActions = document.getElementById('my-appts-auth-actions');
    const subtitle = document.getElementById('my-appts-subtitle');
    const resultsBox = document.getElementById('lookup-results');

    if (state.user) {
      const displayName =
        state.clientProfile?.name ||
        state.user.displayName ||
        (state.user.email ? state.user.email.split('@')[0] : 'Cliente');
      const firstName = String(displayName).trim().split(/\s+/)[0];
      const hasProfile = Boolean(state.clientProfile?.phone && state.clientProfile?.birth_date);
      const photoUrl = state.clientProfile?.photo_url || state.user.photoURL || '';

      if (headerBtn) {
        headerBtn.textContent = `Olá, ${firstName}`;
      }
      if (welcomeBar) {
        welcomeBar.classList.remove('hidden');
        if (welcomeGreeting) {
          welcomeGreeting.textContent = `Bem-vinda, ${displayName}!`;
        }
        if (welcomeSub) {
          welcomeSub.textContent = hasProfile
            ? 'Seu cadastro está completo — que bom ter você por aqui no Salão da Josy.'
            : 'Você já está cadastrada! Complete seu WhatsApp e data de nascimento.';
        }
        if (welcomeAvatar && welcomeInitial) {
          if (photoUrl) {
            welcomeAvatar.src = photoUrl;
            welcomeAvatar.alt = displayName;
            welcomeAvatar.classList.remove('hidden');
            welcomeInitial.classList.add('hidden');
          } else {
            welcomeAvatar.classList.add('hidden');
            welcomeInitial.textContent = firstName.charAt(0).toUpperCase() || 'C';
            welcomeInitial.classList.remove('hidden');
          }
        }
        if (welcomeCompleteBtn) welcomeCompleteBtn.classList.toggle('hidden', hasProfile);
        if (welcomeProfileBtn) welcomeProfileBtn.classList.toggle('hidden', !hasProfile);
      }
      if (quickBox) quickBox.classList.add('hidden');

      banner.classList.remove('hidden');
      banner.innerHTML = `
        <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:8px;">
          <span>Conectada como <strong>${escapeHtml(displayName)}</strong> (${escapeHtml(state.user.email)}).</span>
          <button type="button" class="btn btn-soft btn-xs" id="banner-edit-profile-btn">
            ${hasProfile ? 'Editar cadastro' : 'Completar cadastro'}
          </button>
        </div>`;
      document.getElementById('banner-edit-profile-btn')?.addEventListener('click', () => {
        openProfileModal(hasProfile);
      });

      applyClientProfileToForm();

      subtitle.textContent = `Acompanhamento em tempo real da conta ${state.user.email}.`;
      authActions.innerHTML = `
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button type="button" class="btn btn-soft btn-xs" id="client-profile-btn">Meu cadastro</button>
          <button type="button" class="btn btn-outline btn-xs" id="client-signout-btn">Sair</button>
        </div>`;
      document.getElementById('client-profile-btn').addEventListener('click', () => {
        openProfileModal(true);
      });
      document.getElementById('client-signout-btn').addEventListener('click', async () => {
        await fb.signOutUser();
        state.clientProfile = null;
        showToast('Você saiu da sua conta.');
      });
    } else {
      if (headerBtn) headerBtn.textContent = 'Entrar com Google';
      if (welcomeBar) welcomeBar.classList.add('hidden');
      if (quickBox) quickBox.classList.remove('hidden');
      banner.classList.add('hidden');
      subtitle.textContent =
        'Entre com sua conta Google para criar seu cadastro e acompanhar em tempo real quando a Josy liberar ou chamar o seu horário.';
      authActions.innerHTML = `<button type="button" class="btn btn-dark btn-sm" id="client-signin-btn">Entrar com Google</button>`;
      document.getElementById('client-signin-btn').addEventListener('click', () => {
        triggerGoogleSignIn(true);
      });
      resultsBox.innerHTML =
        '<div class="empty-state">Faça login com o Google acima para visualizar seus agendamentos e manter seu cadastro atualizado.</div>';
    }
  }

  function renderMyAppointments(appointments) {
    const resultsBox = document.getElementById('lookup-results');
    if (!appointments.length) {
      resultsBox.innerHTML =
        '<div class="empty-state">Você ainda não possui agendamentos registrados nesta conta.</div>';
      return;
    }

    resultsBox.innerHTML = appointments
      .map((a) => {
        const svcs = (a.services || []).map((s) => s.service_name || s).join(' · ');
        const canCancel = ['pending', 'confirmed'].includes(a.status);
        return `
        <div class="appt-card">
          <div class="appt-card-top">
            <div>
              <strong>${escapeHtml(a.code)}</strong> — ${escapeHtml(a.client_name)}
              <div style="font-size: 0.88rem; color: var(--ink-muted); margin-top: 2px;">${escapeHtml(svcs)}</div>
            </div>
            ${statusBadge(a.status)}
          </div>
          <div class="appt-meta">
            <span><strong>Data:</strong> ${formatDateBR(a.date)}</span>
            <span><strong>Horário:</strong> ${a.start_time} às ${a.end_time}</span>
            <span><strong>Valor:</strong> ${formatBRL(a.total_price_cents)}</span>
          </div>
          ${
            a.admin_notes
              ? `<div class="admin-reply-note"><strong>Mensagem da Josy:</strong> ${escapeHtml(a.admin_notes)}</div>`
              : ''
          }
          ${
            canCancel
              ? `<div><button type="button" class="btn btn-danger-outline btn-xs" data-cancel-id="${escapeHtml(a.id)}" data-cancel-code="${escapeHtml(a.code)}">Cancelar agendamento</button></div>`
              : ''
          }
        </div>`;
      })
      .join('');

    resultsBox.querySelectorAll('[data-cancel-id]').forEach((btn) => {
      btn.addEventListener('click', () =>
        openCancelModal(btn.dataset.cancelId, btn.dataset.cancelCode)
      );
    });
  }

  function showBookingConfirmation(appt) {
    document.getElementById('booking-form-wrapper').classList.add('hidden');
    const box = document.getElementById('booking-confirmation');
    box.classList.remove('hidden');

    const serviceNames = (appt.services || []).map((s) => s.service_name || s).join(', ');
    const waMessage = `Olá Josy! Acabei de solicitar um agendamento pelo site.\nCódigo: ${appt.code}\nCliente: ${appt.client_name}\nServiços: ${serviceNames}\nData: ${formatDateBR(appt.date)} às ${appt.start_time}`;
    const waHref = buildWhatsAppUrl(
      state.settings.salon_whatsapp || state.settings.salon_phone,
      waMessage
    );

    const isPending = appt.status === 'pending';

    box.innerHTML = `
      <p class="eyebrow">${isPending ? 'Solicitação enviada' : 'Agendamento confirmado'}</p>
      <h2>${isPending ? 'Agora é só aguardar a liberação da Josy' : 'Seu horário está garantido!'}</h2>
      <p style="color: var(--ink-muted); margin-top: 10px;">
        ${
          isPending
            ? 'Seu pedido já apareceu no painel da Josy. Assim que ela liberar o horário, o status será atualizado automaticamente em Meus Agendamentos.'
            : 'Seu atendimento foi confirmado automaticamente em nossa agenda.'
        }
      </p>

      <div style="margin: 16px 0;">
        ${statusBadge(appt.status)}
      </div>

      <div class="booking-code-pill">
        <span>${escapeHtml(appt.code)}</span>
        <button type="button" class="btn btn-soft btn-xs" id="copy-code-btn">Copiar código</button>
      </div>

      <div class="appt-card" style="margin: 16px 0;">
        <div class="appt-meta">
          <span><strong>Cliente:</strong> ${escapeHtml(appt.client_name)}</span>
          <span><strong>Data:</strong> ${formatDateBR(appt.date)}</span>
          <span><strong>Horário:</strong> ${appt.start_time} às ${appt.end_time}</span>
        </div>
        <div style="font-size: 0.9rem;">
          <strong>Serviços:</strong> ${escapeHtml(serviceNames)}
        </div>
        <div style="font-size: 0.9rem;">
          <strong>Total estimado:</strong> ${formatBRL(appt.total_price_cents)} (${formatDuration(appt.total_duration_minutes)})
        </div>
      </div>

      <div class="hero-cta" style="margin-top: 20px;">
        <a href="${waHref}" target="_blank" rel="noopener noreferrer" class="btn btn-primary">
          Avisar a Josy no WhatsApp
        </a>
        <a href="#consultar" class="btn btn-outline">
          Ver em Meus Agendamentos
        </a>
        <button type="button" class="btn btn-soft" id="new-booking-btn">
          Novo agendamento
        </button>
      </div>
    `;

    document.getElementById('copy-code-btn').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(appt.code);
        showToast('Código copiado!');
      } catch {
        showToast(`Código: ${appt.code}`);
      }
    });

    document.getElementById('new-booking-btn').addEventListener('click', async () => {
      state.selectedServiceIds.clear();
      state.selectedSlot = null;
      document.getElementById('booking-form').reset();
      box.classList.add('hidden');
      document.getElementById('booking-form-wrapper').classList.remove('hidden');
      renderClientAuthUI();
      renderServicesCatalog();
      renderBookingChecklist();
      renderSummary();
      await refreshCalendarAndSlots();
    });
  }

  async function handleBookingSubmit(e) {
    e.preventDefault();
    const errBox = document.getElementById('booking-error');
    errBox.classList.add('hidden');
    document.getElementById('booking-standalone-fallback').classList.add('hidden');

    const serviceIds = Array.from(state.selectedServiceIds);
    if (!serviceIds.length) {
      errBox.textContent = 'Selecione pelo menos um serviço antes de enviar.';
      errBox.classList.remove('hidden');
      return;
    }
    if (!state.selectedDate || !state.selectedSlot) {
      errBox.textContent = 'Escolha uma data e um horário disponível.';
      errBox.classList.remove('hidden');
      return;
    }

    const clientName = document.getElementById('client-name').value.trim();
    const clientPhone = document.getElementById('client-phone').value.trim();
    const clientBirthDate = document.getElementById('client-birth-date').value.trim();
    const clientEmail = document.getElementById('client-email').value.trim();
    const clientNotes = document.getElementById('client-notes').value.trim();

    if (clientName.length < 2) {
      errBox.textContent = 'Informe seu nome completo.';
      errBox.classList.remove('hidden');
      return;
    }
    if (clientPhone.replace(/\D/g, '').length < 10) {
      errBox.textContent = 'Informe um número de WhatsApp/telefone válido com DDD.';
      errBox.classList.remove('hidden');
      return;
    }
    if (!clientBirthDate) {
      errBox.textContent = 'Informe sua data de nascimento para completar seu cadastro.';
      errBox.classList.remove('hidden');
      return;
    }

    const btn = document.getElementById('submit-booking-btn');
    btn.disabled = true;
    btn.textContent = 'Confirmando sua conta...';

    try {
      // Deferred Google Sign-In on save (no login wall on page load)
      if (!fb.auth.currentUser) {
        const res = await fb.signInWithGoogle();
        if (res?.redirected) return;
      }

      btn.textContent = 'Enviando solicitação...';
      const { appointment, client } = await api('/api/appointments', {
        method: 'POST',
        body: JSON.stringify({
          client_name: clientName,
          client_phone: clientPhone,
          client_birth_date: clientBirthDate,
          client_email: clientEmail,
          client_notes: clientNotes,
          date: state.selectedDate,
          start_time: state.selectedSlot.start_time,
          service_ids: serviceIds
        })
      });
      if (client) state.clientProfile = client;
      showToast('Cadastro salvo e solicitação enviada!');
      showBookingConfirmation(appointment);
    } catch (err) {
      errBox.textContent = err.message;
      errBox.classList.remove('hidden');
      if (err.needsStandaloneBrowser) {
        showStandaloneFallback(err.standaloneUrl);
      }
      if (err.status === 409) {
        state.selectedSlot = null;
        await loadSlotsForDate(state.selectedDate);
        renderSummary();
      }
    } finally {
      btn.disabled = false;
      btn.textContent = 'Enviar solicitação de agendamento';
    }
  }

  function openCancelModal(id, code) {
    state.cancelTargetId = id;
    state.cancelTargetCode = code;
    document.getElementById('cancel-modal-code').textContent = code;
    document.getElementById('cancel-modal-error').classList.add('hidden');
    document.getElementById('cancel-modal-form').reset();
    document.getElementById('cancel-modal').classList.remove('hidden');
  }

  function closeCancelModal() {
    document.getElementById('cancel-modal').classList.add('hidden');
    state.cancelTargetId = null;
    state.cancelTargetCode = null;
  }

  async function init() {
    document.getElementById('client-phone').addEventListener('input', (e) => {
      e.target.value = maskPhone(e.target.value);
    });
    document.getElementById('p-phone').addEventListener('input', (e) => {
      e.target.value = maskPhone(e.target.value);
    });

    document.getElementById('header-client-auth-btn')?.addEventListener('click', () => {
      if (state.user) {
        openProfileModal(true);
      } else {
        triggerGoogleSignIn(true);
      }
    });

    document.getElementById('welcome-bar-complete-btn')?.addEventListener('click', () => {
      openProfileModal(false);
    });
    document.getElementById('welcome-bar-profile-btn')?.addEventListener('click', () => {
      openProfileModal(true);
    });
    document.getElementById('welcome-bar-signout-btn')?.addEventListener('click', async () => {
      await fb.signOutUser();
      state.clientProfile = null;
      showToast('Você saiu da sua conta.');
    });

    document.getElementById('step3-google-btn')?.addEventListener('click', () => {
      triggerGoogleSignIn(true);
    });

    document.getElementById('close-welcome-modal')?.addEventListener('click', closeWelcomeModal);
    document.getElementById('welcome-dismiss-btn')?.addEventListener('click', closeWelcomeModal);
    document.getElementById('welcome-google-btn')?.addEventListener('click', async () => {
      const btn = document.getElementById('welcome-google-btn');
      const errBox = document.getElementById('welcome-modal-error');
      errBox?.classList.add('hidden');
      btn.disabled = true;
      btn.textContent = 'Verificando conta Google...';
      try {
        const res = await fb.signInWithGoogle();
        if (res?.redirected) return;
        state.promptProfileAfterLogin = true;
        closeWelcomeModal();
      } catch (err) {
        if (errBox) {
          errBox.textContent = err.message;
          errBox.classList.remove('hidden');
        } else {
          showToast(err.message, 'error');
        }
      } finally {
        btn.disabled = false;
        btn.textContent = 'Entrar com Google e verificar cadastro';
      }
    });

    document.getElementById('close-profile-modal')?.addEventListener('click', closeProfileModal);
    document.getElementById('profile-modal-dismiss')?.addEventListener('click', closeProfileModal);
    document.getElementById('profile-modal-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const errBox = document.getElementById('profile-modal-error');
      errBox.classList.add('hidden');
      const saveBtn = document.getElementById('profile-modal-save-btn');
      saveBtn.disabled = true;
      saveBtn.textContent = 'Salvando...';

      try {
        const { client } = await api('/api/clients/me', {
          method: 'PUT',
          body: JSON.stringify({
            name: document.getElementById('p-name').value.trim(),
            phone: document.getElementById('p-phone').value.trim(),
            birth_date: document.getElementById('p-birth-date').value.trim()
          })
        });
        state.clientProfile = client;
        document.getElementById('client-name').value = client.name;
        document.getElementById('client-phone').value = maskPhone(client.phone);
        document.getElementById('client-birth-date').value = client.birth_date;
        renderClientAuthUI();
        closeProfileModal();
        showToast('Cadastro concluído! Agora você já está registrada no Salão da Josy.');
      } catch (err) {
        errBox.textContent = err.message;
        errBox.classList.remove('hidden');
      } finally {
        saveBtn.disabled = false;
        saveBtn.textContent = 'Salvar cadastro';
      }
    });

    document.getElementById('booking-form').addEventListener('submit', handleBookingSubmit);
    document.getElementById('close-cancel-modal').addEventListener('click', closeCancelModal);
    document.getElementById('cancel-modal-dismiss').addEventListener('click', closeCancelModal);

    document.getElementById('cancel-modal-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errBox = document.getElementById('cancel-modal-error');
      errBox.classList.add('hidden');
      const reason = document.getElementById('cancel-reason').value.trim();

      try {
        await api(`/api/appointments/${encodeURIComponent(state.cancelTargetId)}/cancel`, {
          method: 'POST',
          body: JSON.stringify({ reason })
        });
        showToast('Agendamento cancelado e horário liberado.');
        closeCancelModal();
        await refreshCalendarAndSlots();
      } catch (err) {
        errBox.textContent = err.message;
        errBox.classList.remove('hidden');
      }
    });

    // Mobile in-app browser (WhatsApp / Instagram) guidance banner
    if (fb.isInAppBrowser && fb.isInAppBrowser()) {
      const banner = document.getElementById('inapp-browser-banner');
      if (banner) banner.classList.remove('hidden');
    }
    const copySiteBtn = document.getElementById('copy-site-link-btn');
    if (copySiteBtn) {
      copySiteBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(window.location.href);
          showToast('Link copiado! Cole no Chrome ou Safari.');
        } catch {
          showToast(window.location.href);
        }
      });
    }

    // Mobile bottom navigation active indicator
    const mobileNavLinks = Array.from(document.querySelectorAll('.mobile-nav-item[data-mobile-nav]'));
    const sections = ['inicio', 'servicos', 'agendar', 'consultar']
      .map((id) => document.getElementById(id))
      .filter(Boolean);

    function updateMobileNavActive(activeId) {
      mobileNavLinks.forEach((link) => {
        link.classList.toggle('active', link.dataset.mobileNav === activeId);
      });
      const bar = document.getElementById('mobile-booking-bar');
      if (bar && getSelectedServices().length > 0) {
        bar.classList.toggle('hidden', activeId === 'agendar');
      }
    }

    if ('IntersectionObserver' in window && sections.length) {
      const io = new IntersectionObserver(
        (entries) => {
          const visible = entries
            .filter((e) => e.isIntersecting)
            .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
          if (visible?.target?.id) updateMobileNavActive(visible.target.id);
        },
        { rootMargin: '-25% 0px -55% 0px', threshold: [0.1, 0.35, 0.6] }
      );
      sections.forEach((sec) => io.observe(sec));
    }

    mobileNavLinks.forEach((link) => {
      link.addEventListener('click', () => updateMobileNavActive(link.dataset.mobileNav));
    });

    // Check if the visitor is signed in & registered as soon as the page opens
    fb.onAuthStateChanged((user) => {
      const isInitial = !state.initialAuthCheckDone;
      state.initialAuthCheckDone = true;
      state.user = user;
      if (state.unsubMine) {
        state.unsubMine();
        state.unsubMine = null;
      }
      renderClientAuthUI();
      if (user) {
        closeWelcomeModal();
        state.promptProfileAfterLogin = false;
        loadClientProfile(true);

        state.unsubMine = fb.subscribeMyAppointments(
          user.uid,
          (list) => renderMyAppointments(list),
          (errInfo) => {
            const box = document.getElementById('lookup-error');
            box.textContent = errInfo?.error || 'Não foi possível carregar seus agendamentos.';
            box.classList.remove('hidden');
          }
        );
      } else {
        state.clientProfile = null;
        if (isInitial) {
          openWelcomeModal();
        }
      }
    });

    try {
      const data = await api('/api/public/bootstrap');
      state.settings = data.settings || {};
      state.services = data.services || [];
      state.businessHours = data.businessHours || [];

      renderSettingsAndAbout();
      renderCategoryFilters();
      renderServicesCatalog();
      renderBookingChecklist();
      renderSummary();
      await refreshCalendarAndSlots();
    } catch (err) {
      showToast(err.message || 'Erro ao carregar dados do salão.', 'error');
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
