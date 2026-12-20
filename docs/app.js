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

  const state = {
    settings: {},
    services: [],
    businessHours: [],
    activeCategory: 'Todos',
    selectedServiceIds: new Set(),
    calendar: [],
    selectedDate: null,
    slots: [],
    selectedSlot: null,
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
      state.businessHours.find((h) => h.day_of_week === dow)
    );
    hoursList.innerHTML = ordered
      .filter(Boolean)
      .map((h) => {
        const label = h.is_open
          ? `${h.open_time} às ${h.close_time}`
          : 'Fechado';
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
    if (s.require_approval === 'false') {
      policyNote.textContent =
        'Seu agendamento é confirmado imediatamente após o envio e você recebe um código de acompanhamento.';
    } else {
      policyNote.textContent =
        'Os agendamentos passam pela liberação da Josy para garantir atenção exclusiva. Você receberá um código para acompanhar a confirmação em tempo real.';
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
              data-toggle-service="${s.id}"
            >
              ${selected ? 'Selecionado ✓' : 'Agendar'}
            </button>
          </div>
        </article>`;
      })
      .join('');

    container.querySelectorAll('[data-toggle-service]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = Number(btn.dataset.toggleService);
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
          <input type="checkbox" value="${s.id}" ${checked ? 'checked' : ''} />
          <div class="quick-service-info">
            <strong>${escapeHtml(s.name)}</strong>
            <span>${formatDuration(s.duration_minutes)} · ${formatBRL(s.price_cents)}</span>
          </div>
        </label>`;
      })
      .join('');

    container.querySelectorAll('input[type="checkbox"]').forEach((input) => {
      input.addEventListener('change', () => {
        toggleServiceSelection(Number(input.value));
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

  function renderSummary() {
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

  function showBookingConfirmation(appt) {
    document.getElementById('booking-form-wrapper').classList.add('hidden');
    const box = document.getElementById('booking-confirmation');
    box.classList.remove('hidden');

    const serviceNames = appt.services.map((s) => s.service_name).join(', ');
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
            ? 'Seu pedido já apareceu no painel da Josy. Assim que ela liberar o horário, o status será atualizado automaticamente na consulta abaixo.'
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
        <button type="button" class="btn btn-outline" id="track-now-btn">
          Acompanhar status
        </button>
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

    document.getElementById('track-now-btn').addEventListener('click', () => {
      document.getElementById('lookup-query').value = appt.code;
      document.getElementById('consultar').scrollIntoView({ behavior: 'smooth' });
      runLookup(appt.code);
    });

    document.getElementById('new-booking-btn').addEventListener('click', async () => {
      state.selectedServiceIds.clear();
      state.selectedSlot = null;
      document.getElementById('booking-form').reset();
      box.classList.add('hidden');
      document.getElementById('booking-form-wrapper').classList.remove('hidden');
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
    const clientEmail = document.getElementById('client-email').value.trim();
    const clientNotes = document.getElementById('client-notes').value.trim();

    const btn = document.getElementById('submit-booking-btn');
    btn.disabled = true;
    btn.textContent = 'Enviando solicitação...';

    try {
      const { appointment } = await api('/api/public/appointments', {
        method: 'POST',
        body: JSON.stringify({
          client_name: clientName,
          client_phone: clientPhone,
          client_email: clientEmail,
          client_notes: clientNotes,
          date: state.selectedDate,
          start_time: state.selectedSlot.start_time,
          service_ids: serviceIds
        })
      });
      showToast('Solicitação registrada com sucesso!');
      showBookingConfirmation(appointment);
    } catch (err) {
      errBox.textContent = err.message;
      errBox.classList.remove('hidden');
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

  async function runLookup(query) {
    const errBox = document.getElementById('lookup-error');
    const resultsBox = document.getElementById('lookup-results');
    errBox.classList.add('hidden');
    resultsBox.innerHTML = '';

    try {
      const { appointments } = await api(
        `/api/public/appointments/lookup?query=${encodeURIComponent(query)}`
      );
      if (!appointments.length) {
        resultsBox.innerHTML =
          '<div class="empty-state">Nenhum agendamento encontrado para este código ou telefone.</div>';
        return;
      }

      resultsBox.innerHTML = appointments
        .map((a) => {
          const svcs = a.services.map((s) => s.service_name).join(' · ');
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
                ? `<div><button type="button" class="btn btn-danger-outline btn-xs" data-cancel-code="${escapeHtml(a.code)}">Cancelar agendamento</button></div>`
                : ''
            }
          </div>`;
        })
        .join('');

      resultsBox.querySelectorAll('[data-cancel-code]').forEach((btn) => {
        btn.addEventListener('click', () => openCancelModal(btn.dataset.cancelCode));
      });
    } catch (err) {
      errBox.textContent = err.message;
      errBox.classList.remove('hidden');
    }
  }

  function openCancelModal(code) {
    state.cancelTargetCode = code;
    document.getElementById('cancel-modal-code').textContent = code;
    document.getElementById('cancel-modal-error').classList.add('hidden');
    document.getElementById('cancel-modal-form').reset();
    document.getElementById('cancel-modal').classList.remove('hidden');
  }

  function closeCancelModal() {
    document.getElementById('cancel-modal').classList.add('hidden');
    state.cancelTargetCode = null;
  }

  async function init() {
    document.getElementById('client-phone').addEventListener('input', (e) => {
      e.target.value = maskPhone(e.target.value);
    });

    document.getElementById('booking-form').addEventListener('submit', handleBookingSubmit);

    document.getElementById('lookup-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const q = document.getElementById('lookup-query').value.trim();
      if (q) runLookup(q);
    });

    document.getElementById('close-cancel-modal').addEventListener('click', closeCancelModal);
    document.getElementById('cancel-modal-dismiss').addEventListener('click', closeCancelModal);
    document.getElementById('cancel-modal-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errBox = document.getElementById('cancel-modal-error');
      errBox.classList.add('hidden');
      const phone = document.getElementById('cancel-phone-last4').value.trim();
      const reason = document.getElementById('cancel-reason').value.trim();

      try {
        await api(`/api/public/appointments/${encodeURIComponent(state.cancelTargetCode)}/cancel`, {
          method: 'POST',
          body: JSON.stringify({ phone, reason })
        });
        showToast('Agendamento cancelado e horário liberado.');
        closeCancelModal();
        const q = document.getElementById('lookup-query').value.trim();
        if (q) runLookup(q);
        await refreshCalendarAndSlots();
      } catch (err) {
        errBox.textContent = err.message;
        errBox.classList.remove('hidden');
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
