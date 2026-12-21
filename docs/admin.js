(() => {
  const {
    DAYS_PT,
    formatBRL,
    formatDuration,
    formatDateBR,
    formatDateCompact,
    maskPhone,
    escapeHtml,
    statusBadge,
    buildWhatsAppUrl,
    showToast,
    api
  } = window.JosyUtils;

  const fb = window.JosyFirebase;

  const state = {
    admin: null,
    activeTab: 'overview',
    overview: null,
    appointments: [],
    services: [],
    schedule: { hours: [], blocks: [], slot_interval_minutes: 30 },
    settings: {},
    adminEmails: [],
    clients: [],
    clientFilter: 'all',
    clientSearch: '',
    filters: {
      status: 'all',
      date: '',
      search: ''
    }
  };

  function openModal(id) {
    document.getElementById(id).classList.remove('hidden');
  }

  function closeModal(id) {
    document.getElementById(id).classList.add('hidden');
  }

  function switchTab(tabName) {
    state.activeTab = tabName;
    document.querySelectorAll('.admin-tab').forEach((sec) => sec.classList.add('hidden'));
    document.getElementById(`tab-${tabName}`).classList.remove('hidden');
    document.querySelectorAll('.admin-nav-btn[data-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });

    if (tabName === 'overview') loadOverview();
    if (tabName === 'appointments') loadAppointments();
    if (tabName === 'clients') loadClients();
    if (tabName === 'tv') loadTvTab();
    if (tabName === 'services') loadServices();
    if (tabName === 'schedule') loadSchedule();
    if (tabName === 'settings') loadSettings();
  }

  function updatePendingBadge(count) {
    const badge = document.getElementById('sidebar-pending-badge');
    badge.textContent = String(count || 0);
    badge.classList.toggle('hidden', !count);
  }

  function updateBirthdayBadge(count) {
    const badge = document.getElementById('sidebar-birthday-badge');
    if (!badge) return;
    badge.textContent = String(count || 0);
    badge.classList.toggle('hidden', !count);
  }

  function buildClientWhatsAppLink(appt) {
    const svcs = (appt.services || []).map((s) => s.service_name || s).join(', ');
    let msg;
    if (appt.status === 'confirmed') {
      msg = `Olá ${appt.client_name}! Aqui é a Josy. Seu agendamento (${appt.code}) para ${svcs} no dia ${formatDateBR(appt.date)} às ${appt.start_time} foi LIBERADO e confirmado! Te espero no salão.`;
    } else if (appt.status === 'rejected') {
      msg = `Olá ${appt.client_name}, aqui é a Josy. Infelizmente não consegui liberar o horário solicitado (${appt.code}) em ${formatDateBR(appt.date)} às ${appt.start_time}.${appt.admin_notes ? ' ' + appt.admin_notes : ''} Podemos combinar outro horário?`;
    } else {
      msg = `Olá ${appt.client_name}, aqui é a Josy sobre seu agendamento ${appt.code} (${svcs} em ${formatDateBR(appt.date)} às ${appt.start_time}).`;
    }
    return buildWhatsAppUrl(appt.client_phone_digits || appt.client_phone, msg);
  }

  function renderAppointmentCard(a, compact = false) {
    const svcs = (a.services || []).map((s) => s.service_name || s).join(' · ');
    const cardClass =
      a.status === 'pending'
        ? 'is-pending'
        : a.status === 'confirmed' || a.status === 'in_progress'
          ? 'is-confirmed'
          : '';

    return `
      <article class="admin-appt-card ${cardClass}" data-appt-id="${escapeHtml(a.id)}">
        <div class="appt-card-top">
          <div>
            <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
              <strong style="font-size: 1rem;">${escapeHtml(a.client_name)}</strong>
              <span style="font-size: 0.78rem; color: var(--ink-light); font-weight: 600;">${escapeHtml(a.code)}</span>
              ${a.source === 'manual' ? '<span style="font-size:0.72rem; color:var(--ink-muted); background:var(--bg-soft); padding:2px 8px; border-radius:999px;">Manual</span>' : ''}
            </div>
            <div style="font-size: 0.88rem; color: var(--ink-muted); margin-top: 3px;">
              ${escapeHtml(svcs)}
            </div>
          </div>
          ${statusBadge(a.status)}
        </div>

        <div class="appt-meta" style="margin-top: 10px;">
          <span><strong>Data:</strong> ${formatDateBR(a.date)}</span>
          <span><strong>Horário:</strong> ${a.start_time} – ${a.end_time} (${formatDuration(a.total_duration_minutes)})</span>
          <span><strong>Valor:</strong> ${formatBRL(a.total_price_cents)}</span>
          <span><strong>WhatsApp:</strong> ${escapeHtml(a.client_phone)}</span>
        </div>

        ${
          a.client_notes
            ? `<div style="margin-top: 8px; font-size: 0.84rem; color: var(--ink-muted);"><strong>Obs. da cliente:</strong> ${escapeHtml(a.client_notes)}</div>`
            : ''
        }
        ${
          a.admin_notes
            ? `<div class="admin-reply-note" style="margin-top: 8px;"><strong>Nota da Josy:</strong> ${escapeHtml(a.admin_notes)}</div>`
            : ''
        }

        <div class="admin-appt-actions">
          ${
            a.status === 'pending'
              ? `
                <button type="button" class="btn btn-success btn-xs" data-action="approve" data-id="${escapeHtml(a.id)}">✓ Liberar horário</button>
                <button type="button" class="btn btn-danger-outline btn-xs" data-action="reject" data-id="${escapeHtml(a.id)}">Recusar</button>
              `
              : ''
          }
          ${
            a.status === 'confirmed'
              ? `
                <button type="button" class="btn btn-primary btn-xs" data-action="start_service" data-id="${escapeHtml(a.id)}">▶ Chamar / Em atendimento</button>
                <button type="button" class="btn btn-dark btn-xs" data-action="complete" data-id="${escapeHtml(a.id)}">Marcar concluído</button>
              `
              : ''
          }
          ${
            a.status === 'in_progress'
              ? `<button type="button" class="btn btn-dark btn-xs" data-action="complete" data-id="${escapeHtml(a.id)}">✓ Finalizar atendimento</button>`
              : ''
          }
          <button type="button" class="btn btn-outline btn-xs" data-action="edit" data-id="${escapeHtml(a.id)}">
            ${compact ? 'Detalhes' : 'Reagendar / Nota'}
          </button>
          <a href="${buildClientWhatsAppLink(a)}" target="_blank" rel="noopener noreferrer" class="btn btn-soft btn-xs">
            WhatsApp ↗
          </a>
          ${
            !compact
              ? `<button type="button" class="btn btn-soft btn-xs" style="color: var(--status-closed-fg);" data-action="delete" data-id="${escapeHtml(a.id)}">Excluir</button>`
              : ''
          }
        </div>
      </article>
    `;
  }

  function bindAppointmentActions(container, listRef) {
    container.querySelectorAll('[data-action]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.id;
        const action = btn.dataset.action;
        const appt = listRef.find((x) => x.id === id);
        if (!appt) return;

        if (action === 'approve') {
          await quickUpdateAppointment(id, { status: 'confirmed' }, 'Agendamento liberado e confirmado!');
        } else if (action === 'start_service') {
          await quickUpdateAppointment(id, { status: 'in_progress' }, `${appt.client_name} chamada para atendimento (destaque na TV)!`);
        } else if (action === 'complete') {
          await quickUpdateAppointment(id, { status: 'completed' }, 'Atendimento marcado como concluído!');
        } else if (action === 'reject') {
          openEditAppointmentModal(appt, 'rejected');
        } else if (action === 'edit') {
          openEditAppointmentModal(appt);
        } else if (action === 'delete') {
          if (!window.confirm(`Deseja excluir permanentemente o agendamento ${appt.code}?`)) return;
          try {
            await api(`/api/admin/appointments/${encodeURIComponent(id)}`, { method: 'DELETE' });
            showToast('Agendamento removido.');
            refreshCurrentViews();
          } catch (err) {
            showToast(err.message, 'error');
          }
        }
      });
    });
  }

  async function quickUpdateAppointment(id, payload, successMsg) {
    try {
      await api(`/api/admin/appointments/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify(payload)
      });
      showToast(successMsg);
      await refreshCurrentViews();
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async function refreshCurrentViews() {
    await loadOverview();
    if (state.activeTab === 'appointments') {
      await loadAppointments();
    }
  }

  // --- OVERVIEW ---
  async function loadOverview() {
    try {
      const data = await api('/api/admin/overview');
      state.overview = data;
      updatePendingBadge(data.stats.pending_count);
      updateBirthdayBadge(data.stats.birthdays_month_count);

      const kpis = document.getElementById('overview-kpis');
      kpis.innerHTML = `
        <div class="kpi-card ${data.stats.pending_count > 0 ? 'kpi-highlight' : ''}">
          <div class="kpi-label">Aguardando liberação</div>
          <div class="kpi-value">${data.stats.pending_count}</div>
          <div class="kpi-sub">Pedidos novos de clientes</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Confirmados hoje</div>
          <div class="kpi-value">${data.stats.confirmed_today_count}</div>
          <div class="kpi-sub">${data.stats.upcoming_confirmed_count} próximos liberados</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Receita prevista (mês)</div>
          <div class="kpi-value">${formatBRL(data.stats.revenue_month_cents)}</div>
          <div class="kpi-sub">Confirmados + concluídos</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Aniversariantes (mês)</div>
          <div class="kpi-value">${data.stats.birthdays_month_count || 0}</div>
          <div class="kpi-sub">${data.stats.total_clients_count || 0} clientes cadastradas</div>
        </div>
      `;

      const pendingBox = document.getElementById('overview-pending-list');
      if (!data.next_pending.length) {
        pendingBox.innerHTML =
          '<div class="empty-state">Nenhum agendamento pendente no momento. Tudo em dia!</div>';
      } else {
        pendingBox.innerHTML = data.next_pending.map((a) => renderAppointmentCard(a, true)).join('');
        bindAppointmentActions(pendingBox, data.next_pending);
      }

      const confBox = document.getElementById('overview-confirmed-list');
      if (!data.next_confirmed.length) {
        confBox.innerHTML =
          '<div class="empty-state">Nenhum atendimento confirmado para os próximos dias.</div>';
      } else {
        confBox.innerHTML = data.next_confirmed.map((a) => renderAppointmentCard(a, true)).join('');
        bindAppointmentActions(confBox, data.next_confirmed);
      }

      const clientsBox = document.getElementById('overview-clients-list');
      if (clientsBox) {
        const recent = data.recent_clients || [];
        if (!recent.length) {
          clientsBox.innerHTML =
            '<div class="empty-state">Nenhuma cliente cadastrada ainda. Assim que uma cliente entrar com o Google ou você cadastrar aqui, ela aparecerá nesta lista.</div>';
        } else {
          clientsBox.innerHTML = recent.map((c) => renderClientCard(c, true)).join('');
          bindClientActions(clientsBox, recent);
        }
      }
    } catch (err) {
      if (err.status === 401 || err.status === 403) showLogin(err.message);
      else showToast(err.message, 'error');
    }
  }

  // --- APPOINTMENTS ---
  async function loadAppointments() {
    const params = new URLSearchParams();
    if (state.filters.status && state.filters.status !== 'all') params.set('status', state.filters.status);
    if (state.filters.date) params.set('date', state.filters.date);
    if (state.filters.search) params.set('search', state.filters.search);

    try {
      const { appointments } = await api(`/api/admin/appointments?${params.toString()}`);
      state.appointments = appointments;
      const box = document.getElementById('appointments-list');
      if (!appointments.length) {
        box.innerHTML = '<div class="empty-state">Nenhum agendamento encontrado com os filtros atuais.</div>';
        return;
      }
      box.innerHTML = appointments.map((a) => renderAppointmentCard(a, false)).join('');
      bindAppointmentActions(box, appointments);
    } catch (err) {
      if (err.status === 401 || err.status === 403) showLogin(err.message);
      else showToast(err.message, 'error');
    }
  }

  // --- CLIENTS & BIRTHDAYS ---
  function formatBirthDayMonth(birthDate) {
    if (!birthDate || !/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) return '—';
    const [, m, d] = birthDate.split('-');
    return `${d}/${m}`;
  }

  function renderClientCard(c, compact = false) {
    const firstName = String(c.name || 'Cliente').trim().split(/\s+/)[0];
    let birthdayBadge = '';
    if (c.is_birthday_today) {
      birthdayBadge =
        '<span class="badge" style="background: #fff1e6; color: #b45309; border: 1px solid rgba(180,83,9,0.28);">🎂 Aniversário hoje!</span>';
    } else if (c.is_birthday_month) {
      birthdayBadge = `<span class="badge badge-pending">🎂 Aniversariante (${formatBirthDayMonth(c.birth_date)})</span>`;
    } else if (c.birth_date && c.days_until_birthday <= 30) {
      const dayLabel = c.days_until_birthday === 1 ? 'dia' : 'dias';
      birthdayBadge = `<span class="badge" style="background: var(--bg-soft); color: var(--ink-muted);">🎂 Em ${c.days_until_birthday} ${dayLabel}</span>`;
    }

    const originBadge =
      c.source === 'manual'
        ? '<span style="font-size:0.72rem; color:var(--ink-muted); background:var(--bg-soft); padding:2px 8px; border-radius:999px;">Manual</span>'
        : '<span style="font-size:0.72rem; color:var(--status-confirmed-fg); background:var(--status-confirmed-bg); padding:2px 8px; border-radius:999px;">Google</span>';

    const birthdayMsg = `Olá ${firstName}! Aqui é a Josy do Salão da Josy. Passando para desejar um feliz aniversário cheio de saúde, alegria e beleza! Quando quiser agendar um cuidado especial no salão, é só me chamar.`;
    const regularMsg = `Olá ${firstName}! Aqui é a Josy do Salão da Josy. Tudo bem?`;
    const phoneRef = c.phone_digits || c.phone || '';
    const hasPhone = phoneRef.replace(/\D/g, '').length >= 10;

    return `
      <article class="admin-appt-card ${c.is_birthday_today ? 'is-pending' : ''}">
        <div class="appt-card-top">
          <div>
            <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
              <strong style="font-size: 1rem;">${escapeHtml(c.name || 'Sem nome')}</strong>
              ${originBadge}
              ${c.email ? `<span style="font-size: 0.8rem; color: var(--ink-light);">${escapeHtml(c.email)}</span>` : ''}
            </div>
          </div>
          ${birthdayBadge}
        </div>

        <div class="appt-meta" style="margin-top: 10px;">
          <span><strong>WhatsApp:</strong> ${escapeHtml(c.phone || 'Não informado')}</span>
          <span><strong>Nascimento:</strong> ${c.birth_date ? escapeHtml(formatDateCompact(c.birth_date)) : 'Não informado'}</span>
          <span><strong>Agendamentos:</strong> ${Number(c.appointments_count) || 0}${c.last_appointment_date ? ` · último em ${escapeHtml(formatDateCompact(c.last_appointment_date))}` : ''}</span>
        </div>

        <div class="admin-appt-actions">
          ${
            hasPhone
              ? `
                <a
                  href="${buildWhatsAppUrl(phoneRef, birthdayMsg)}"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="btn ${c.is_birthday_today || c.is_birthday_month ? 'btn-primary' : 'btn-outline'} btn-xs"
                >
                  🎂 Parabenizar no WhatsApp ↗
                </a>
                <a
                  href="${buildWhatsAppUrl(phoneRef, regularMsg)}"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="btn btn-soft btn-xs"
                >
                  WhatsApp ↗
                </a>
              `
              : ''
          }
          <button type="button" class="btn btn-outline btn-xs" data-client-action="edit" data-client-id="${escapeHtml(c.id)}">Editar</button>
          ${
            !compact
              ? `<button type="button" class="btn btn-soft btn-xs" style="color: var(--status-closed-fg);" data-client-action="delete" data-client-id="${escapeHtml(c.id)}">Excluir</button>`
              : ''
          }
        </div>
      </article>
    `;
  }

  function openClientModal(client = null) {
    document.getElementById('client-modal-error').classList.add('hidden');
    document.getElementById('client-modal-title').textContent = client
      ? `Editar cliente — ${client.name}`
      : 'Cadastrar nova cliente';
    document.getElementById('c-id').value = client ? client.id : '';
    document.getElementById('c-name').value = client ? client.name || '' : '';
    document.getElementById('c-phone').value = client ? maskPhone(client.phone || '') : '';
    document.getElementById('c-birth-date').value = client ? client.birth_date || '' : '';
    document.getElementById('c-email').value = client ? client.email || '' : '';
    openModal('client-modal');
  }

  function bindClientActions(container, listRef) {
    container.querySelectorAll('[data-client-action]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.clientId;
        const action = btn.dataset.clientAction;
        const client = listRef.find((x) => x.id === id);
        if (!client) return;

        if (action === 'edit') {
          openClientModal(client);
        } else if (action === 'delete') {
          if (!window.confirm(`Deseja remover o cadastro de "${client.name}"?`)) return;
          try {
            await api(`/api/admin/clients/${encodeURIComponent(id)}`, { method: 'DELETE' });
            showToast('Cadastro da cliente removido.');
            await loadOverview();
            if (state.activeTab === 'clients') await loadClients();
          } catch (err) {
            showToast(err.message, 'error');
          }
        }
      });
    });
  }

  async function loadClients() {
    const params = new URLSearchParams();
    if (state.clientFilter) params.set('filter', state.clientFilter);
    if (state.clientSearch) params.set('search', state.clientSearch);

    try {
      const data = await api(`/api/admin/clients?${params.toString()}`);
      state.clients = data.clients || [];
      const stats = data.stats || {};
      updateBirthdayBadge(stats.birthdays_month || 0);

      const next = stats.next_birthday;
      const nextName = next ? String(next.name || 'Cliente').trim().split(/\s+/)[0] : '—';
      let nextSub = 'Sem datas cadastradas';
      if (next) {
        if (next.is_birthday_today) {
          nextSub = `Hoje (${formatBirthDayMonth(next.birth_date)})!`;
        } else {
          const dayLabel = next.days_until_birthday === 1 ? 'dia' : 'dias';
          nextSub = `${formatBirthDayMonth(next.birth_date)} · em ${next.days_until_birthday} ${dayLabel}`;
        }
      }

      const kpis = document.getElementById('clients-kpis');
      kpis.innerHTML = `
        <div class="kpi-card">
          <div class="kpi-label">Total de clientes</div>
          <div class="kpi-value">${stats.total_clients || 0}</div>
          <div class="kpi-sub">Cadastradas no sistema</div>
        </div>
        <div class="kpi-card ${stats.birthdays_today > 0 ? 'kpi-highlight' : ''}">
          <div class="kpi-label">Aniversariantes hoje</div>
          <div class="kpi-value">${stats.birthdays_today || 0}</div>
          <div class="kpi-sub">Envie parabéns no WhatsApp</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Aniversariantes do mês</div>
          <div class="kpi-value">${stats.birthdays_month || 0}</div>
          <div class="kpi-sub">No mês atual</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Próximo aniversário</div>
          <div class="kpi-value" style="font-size: 1.55rem;">${escapeHtml(nextName)}</div>
          <div class="kpi-sub">${escapeHtml(nextSub)}</div>
        </div>
      `;

      const listBox = document.getElementById('clients-list');
      if (!state.clients.length) {
        listBox.innerHTML =
          '<div class="empty-state">Nenhuma cliente encontrada com os filtros atuais.</div>';
        return;
      }
      listBox.innerHTML = state.clients.map((c) => renderClientCard(c, false)).join('');
      bindClientActions(listBox, state.clients);
    } catch (err) {
      if (err.status === 401 || err.status === 403) showLogin(err.message);
      else showToast(err.message, 'error');
    }
  }

  function openEditAppointmentModal(appt, presetStatus = null) {
    document.getElementById('edit-appt-error').classList.add('hidden');
    document.getElementById('edit-appt-title').textContent =
      presetStatus === 'rejected'
        ? `Recusar agendamento ${appt.code}`
        : `Gerenciar ${appt.code} — ${appt.client_name}`;
    document.getElementById('e-id').value = appt.id;
    document.getElementById('e-status').value = presetStatus || appt.status;
    document.getElementById('e-date').value = appt.date;
    document.getElementById('e-time').value = appt.start_time;
    document.getElementById('e-force').checked = false;
    document.getElementById('e-admin-notes').value = appt.admin_notes || '';
    openModal('edit-appt-modal');
  }

  async function openManualApptModal() {
    if (!state.services.length) {
      await loadServices(false);
    }
    document.getElementById('manual-appt-error').classList.add('hidden');
    document.getElementById('manual-appt-form').reset();
    document.getElementById('m-date').value = state.overview?.today || new Date().toISOString().slice(0, 10);
    document.getElementById('m-time').value = '10:00';

    const list = document.getElementById('manual-services-list');
    list.innerHTML = state.services
      .map(
        (s) => `
        <label class="quick-service-option">
          <input type="checkbox" name="m_service_ids" value="${escapeHtml(s.id)}" />
          <div class="quick-service-info">
            <strong>${escapeHtml(s.name)}</strong>
            <span>${formatDuration(s.duration_minutes)} · ${formatBRL(s.price_cents)}</span>
          </div>
        </label>`
      )
      .join('');
    openModal('manual-appt-modal');
  }

  // --- SERVICES ---
  async function loadServices(render = true) {
    try {
      const { services } = await api('/api/admin/services');
      state.services = services;
      if (!render) return;

      const grid = document.getElementById('admin-services-grid');
      if (!services.length) {
        grid.innerHTML = '<div class="empty-state">Nenhum serviço cadastrado ainda.</div>';
        return;
      }

      grid.innerHTML = services
        .map(
          (s) => `
          <article class="service-card" style="${s.active ? '' : 'opacity: 0.65;'}">
            <div>
              <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
                <div class="service-category">${escapeHtml(s.category)}</div>
                <span class="badge ${s.active ? 'badge-confirmed' : 'badge-cancelled'}">
                  ${s.active ? 'Ativo' : 'Oculto'}
                </span>
              </div>
              <h3>${escapeHtml(s.name)}</h3>
              <p>${escapeHtml(s.description)}</p>
            </div>
            <div class="service-footer">
              <div class="service-meta">
                <span class="service-price">${formatBRL(s.price_cents)}</span>
                <span class="service-duration">${formatDuration(s.duration_minutes)}</span>
              </div>
              <div style="display:flex; gap:6px;">
                <button type="button" class="btn btn-outline btn-xs" data-edit-svc="${escapeHtml(s.id)}">Editar</button>
                <button type="button" class="btn btn-danger-outline btn-xs" data-del-svc="${escapeHtml(s.id)}">Excluir</button>
              </div>
            </div>
          </article>`
        )
        .join('');

      grid.querySelectorAll('[data-edit-svc]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const svc = state.services.find((x) => x.id === btn.dataset.editSvc);
          if (svc) openServiceModal(svc);
        });
      });

      grid.querySelectorAll('[data-del-svc]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const svc = state.services.find((x) => x.id === btn.dataset.delSvc);
          if (!svc) return;
          if (!window.confirm(`Excluir o serviço "${svc.name}"?`)) return;
          try {
            await api(`/api/admin/services/${encodeURIComponent(svc.id)}`, { method: 'DELETE' });
            showToast('Serviço excluído.');
            await loadServices();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      });
    } catch (err) {
      if (err.status === 401 || err.status === 403) showLogin(err.message);
      else showToast(err.message, 'error');
    }
  }

  function openServiceModal(svc = null) {
    document.getElementById('service-modal-error').classList.add('hidden');
    document.getElementById('service-modal-title').textContent = svc ? 'Editar serviço' : 'Novo serviço';
    document.getElementById('s-id').value = svc ? svc.id : '';
    document.getElementById('s-name').value = svc ? svc.name : '';
    document.getElementById('s-category').value = svc ? svc.category : 'Cabelos';
    document.getElementById('s-duration').value = svc ? svc.duration_minutes : 60;
    document.getElementById('s-price').value = svc ? (svc.price_cents / 100).toFixed(2) : '80.00';
    document.getElementById('s-active').checked = svc ? Boolean(svc.active) : true;
    document.getElementById('s-desc').value = svc ? svc.description : '';
    openModal('service-modal');
  }

  // --- SCHEDULE & BLOCKS ---
  async function loadSchedule() {
    try {
      const data = await api('/api/admin/schedule');
      state.schedule = data;
      document.getElementById('slot-interval-select').value = String(data.slot_interval_minutes || 30);

      const tbody = document.getElementById('hours-table-body');
      const ordered = [1, 2, 3, 4, 5, 6, 0].map((dow) =>
        data.hours.find((h) => Number(h.day_of_week) === dow)
      );

      tbody.innerHTML = ordered
        .filter(Boolean)
        .map(
          (h) => `
          <tr data-dow="${h.day_of_week}">
            <td><strong>${DAYS_PT[h.day_of_week]}</strong></td>
            <td><input type="checkbox" class="h-open" ${h.is_open ? 'checked' : ''} style="accent-color:var(--accent); width:18px; height:18px;" /></td>
            <td><input type="time" class="input h-start" value="${h.open_time || '09:00'}" style="padding:6px 10px; width:125px;" /></td>
            <td><input type="time" class="input h-end" value="${h.close_time || '19:00'}" style="padding:6px 10px; width:125px;" /></td>
            <td><input type="time" class="input h-bstart" value="${h.break_start || ''}" style="padding:6px 10px; width:125px;" /></td>
            <td><input type="time" class="input h-bend" value="${h.break_end || ''}" style="padding:6px 10px; width:125px;" /></td>
          </tr>`
        )
        .join('');

      const blocksBox = document.getElementById('blocks-list');
      if (!data.blocks.length) {
        blocksBox.innerHTML = '<div class="empty-state">Nenhum bloqueio pontual cadastrado.</div>';
      } else {
        blocksBox.innerHTML = data.blocks
          .map(
            (b) => `
            <div class="appt-card" style="flex-direction: row; justify-content: space-between; align-items: center;">
              <div>
                <strong>${formatDateCompact(b.date)}</strong> —
                ${b.all_day ? 'Dia inteiro bloqueado' : `Bloqueado das ${b.start_time} às ${b.end_time}`}
                ${b.reason ? `<div style="font-size:0.84rem; color:var(--ink-muted);">${escapeHtml(b.reason)}</div>` : ''}
              </div>
              <button type="button" class="btn btn-danger-outline btn-xs" data-del-block="${escapeHtml(b.id)}">Remover</button>
            </div>`
          )
          .join('');

        blocksBox.querySelectorAll('[data-del-block]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            try {
              await api(`/api/admin/schedule/blocks/${encodeURIComponent(btn.dataset.delBlock)}`, {
                method: 'DELETE'
              });
              showToast('Bloqueio removido.');
              await loadSchedule();
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        });
      }
    } catch (err) {
      if (err.status === 401 || err.status === 403) showLogin(err.message);
      else showToast(err.message, 'error');
    }
  }

  // --- SETTINGS ---
  async function loadSettings() {
    try {
      const { settings, admin_emails } = await api('/api/admin/settings');
      state.settings = settings;
      state.adminEmails = admin_emails || [];
      document.getElementById('sidebar-salon-name').textContent = settings.salon_name || 'Salão da Josy';
      document.getElementById('set-name').value = settings.salon_name || '';
      document.getElementById('set-phone').value = settings.salon_phone || '';
      document.getElementById('set-whatsapp').value = settings.salon_whatsapp || '';
      document.getElementById('set-instagram').value = settings.salon_instagram || '';
      document.getElementById('set-address').value = settings.salon_address || '';
      document.getElementById('set-tagline').value = settings.salon_tagline || '';
      document.getElementById('set-bio').value = settings.salon_bio || '';
      document.getElementById('set-policy').value = settings.cancellation_policy || '';
      document.getElementById('set-require-approval').checked = settings.require_approval !== false;
      document.getElementById('set-admin-emails').value = state.adminEmails.join('\n');
    } catch (err) {
      if (err.status === 401 || err.status === 403) showLogin(err.message);
      else showToast(err.message, 'error');
    }
  }

  // --- TV TAB ---
  function refreshTvPreview() {
    const iframe = document.getElementById('tv-preview-iframe');
    if (iframe) {
      iframe.src = `./tv.html?preview=1&t=${Date.now()}`;
    }
  }

  async function loadTvTab() {
    try {
      const { settings } = await api('/api/admin/settings');
      state.settings = settings;
      document.getElementById('tv-cfg-theme').value = settings.tv_theme || 'light';
      document.getElementById('tv-cfg-density').value = settings.tv_density || 'compact';
      document.getElementById('tv-cfg-scope').value = settings.tv_scope || 'upcoming';
      document.getElementById('tv-cfg-rotate').value = String(settings.tv_rotate_seconds || 12);
      document.getElementById('tv-cfg-message').value = settings.tv_message || '';
      document.getElementById('tv-cfg-show-pending').checked = settings.tv_show_pending !== false;
      refreshTvPreview();
    } catch (err) {
      if (err.status === 401 || err.status === 403) showLogin(err.message);
      else showToast(err.message, 'error');
    }
  }

  // --- AUTH VIEWS ---
  function showLogin(errorMsg = '') {
    state.admin = null;
    document.getElementById('admin-shell').classList.add('hidden');
    document.getElementById('login-view').classList.remove('hidden');

    const errBox = document.getElementById('login-error');
    if (errorMsg) {
      errBox.textContent = errorMsg;
      errBox.classList.remove('hidden');
    } else {
      errBox.classList.add('hidden');
    }

    const switchBtn = document.getElementById('switch-account-btn');
    if (switchBtn) {
      switchBtn.classList.toggle('hidden', !fb.auth.currentUser);
    }

    if (fb.isEmbeddedIframe()) {
      const fbBox = document.getElementById('login-standalone-fallback');
      const fbLink = document.getElementById('login-standalone-link');
      fbLink.href = fb.getStandaloneUrl();
      fbBox.classList.remove('hidden');
    }
  }

  function showDashboard(admin) {
    state.admin = admin;
    document.getElementById('sidebar-admin-name').textContent = `${admin.name || admin.email} · Gestão`;
    document.getElementById('login-view').classList.add('hidden');
    document.getElementById('admin-shell').classList.remove('hidden');
    switchTab('overview');
  }

  async function verifyAdminSession() {
    try {
      const me = await api('/api/admin/me');
      if (me.authenticated && me.isAdmin) {
        showDashboard(me.admin);
        return;
      }
      if (me.authenticated && !me.isAdmin) {
        showLogin(
          `A conta ${me.admin?.email || ''} não tem permissão de administradora. Entre com a conta autorizada da Josy.`
        );
        return;
      }
    } catch (err) {
      showLogin(err.message);
      return;
    }
    showLogin();
  }

  async function init() {
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
    });

    document.getElementById('m-phone').addEventListener('input', (e) => {
      e.target.value = maskPhone(e.target.value);
    });

    document.getElementById('google-login-btn').addEventListener('click', async () => {
      const errBox = document.getElementById('login-error');
      errBox.classList.add('hidden');
      try {
        const res = await fb.signInWithGoogle();
        if (res?.redirected) return;
        await verifyAdminSession();
      } catch (err) {
        errBox.textContent = err.message;
        errBox.classList.remove('hidden');
        if (err.needsStandaloneBrowser) {
          document.getElementById('login-standalone-link').href =
            err.standaloneUrl || fb.getStandaloneUrl();
          document.getElementById('login-standalone-fallback').classList.remove('hidden');
        }
      }
    });

    document.getElementById('switch-account-btn').addEventListener('click', async () => {
      await fb.signOutUser();
      showLogin();
    });

    document.getElementById('logout-btn').addEventListener('click', async () => {
      await fb.signOutUser();
      showToast('Sessão encerrada.');
      showLogin();
    });

    document.querySelectorAll('.admin-nav-btn[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    document.getElementById('overview-refresh-btn').addEventListener('click', loadOverview);
    document.getElementById('overview-new-appt-btn').addEventListener('click', openManualApptModal);
    document.getElementById('appt-new-btn').addEventListener('click', openManualApptModal);
    document.getElementById('goto-pending-btn').addEventListener('click', () => {
      state.filters.status = 'pending';
      syncStatusFilterPills();
      switchTab('appointments');
    });
    document.getElementById('goto-confirmed-btn').addEventListener('click', () => {
      state.filters.status = 'confirmed';
      syncStatusFilterPills();
      switchTab('appointments');
    });

    function syncStatusFilterPills() {
      document.querySelectorAll('#appt-status-filters .pill').forEach((p) => {
        p.classList.toggle('active', p.dataset.status === state.filters.status);
      });
    }

    document.querySelectorAll('#appt-status-filters .pill').forEach((pill) => {
      pill.addEventListener('click', () => {
        state.filters.status = pill.dataset.status;
        syncStatusFilterPills();
        loadAppointments();
      });
    });

    document.getElementById('appt-date-filter').addEventListener('change', (e) => {
      state.filters.date = e.target.value;
      loadAppointments();
    });

    let searchTimer;
    document.getElementById('appt-search-filter').addEventListener('input', (e) => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        state.filters.search = e.target.value.trim();
        loadAppointments();
      }, 220);
    });

    document.getElementById('appt-clear-filters').addEventListener('click', () => {
      state.filters = { status: 'all', date: '', search: '' };
      document.getElementById('appt-date-filter').value = '';
      document.getElementById('appt-search-filter').value = '';
      syncStatusFilterPills();
      loadAppointments();
    });

    document.getElementById('goto-clients-btn')?.addEventListener('click', () => {
      switchTab('clients');
    });
    document.getElementById('overview-new-client-btn')?.addEventListener('click', () => {
      openClientModal(null);
    });
    document.getElementById('clients-new-btn')?.addEventListener('click', () => {
      openClientModal(null);
    });
    document.getElementById('c-phone')?.addEventListener('input', (e) => {
      e.target.value = maskPhone(e.target.value);
    });
    document.getElementById('client-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const errBox = document.getElementById('client-modal-error');
      errBox.classList.add('hidden');
      const id = document.getElementById('c-id').value;
      const payload = {
        name: document.getElementById('c-name').value.trim(),
        phone: document.getElementById('c-phone').value.trim(),
        birth_date: document.getElementById('c-birth-date').value.trim(),
        email: document.getElementById('c-email').value.trim()
      };

      try {
        if (id) {
          await api(`/api/admin/clients/${encodeURIComponent(id)}`, {
            method: 'PUT',
            body: JSON.stringify(payload)
          });
          showToast('Cadastro da cliente atualizado!');
        } else {
          await api('/api/admin/clients', {
            method: 'POST',
            body: JSON.stringify(payload)
          });
          showToast('Cliente cadastrada com sucesso!');
        }
        closeModal('client-modal');
        await loadOverview();
        if (state.activeTab === 'clients') await loadClients();
      } catch (err) {
        errBox.textContent = err.message;
        errBox.classList.remove('hidden');
      }
    });

    document.getElementById('clients-refresh-btn')?.addEventListener('click', loadClients);

    document.querySelectorAll('#clients-filter-pills .pill').forEach((pill) => {
      pill.addEventListener('click', () => {
        state.clientFilter = pill.dataset.clientFilter || 'all';
        document.querySelectorAll('#clients-filter-pills .pill').forEach((p) => {
          p.classList.toggle('active', p === pill);
        });
        loadClients();
      });
    });

    let clientsSearchTimer;
    document.getElementById('clients-search-filter')?.addEventListener('input', (e) => {
      clearTimeout(clientsSearchTimer);
      clientsSearchTimer = setTimeout(() => {
        state.clientSearch = e.target.value.trim();
        loadClients();
      }, 220);
    });

    document.getElementById('manual-appt-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errBox = document.getElementById('manual-appt-error');
      errBox.classList.add('hidden');
      const serviceIds = Array.from(
        document.querySelectorAll('input[name="m_service_ids"]:checked')
      ).map((el) => el.value);

      try {
        await api('/api/admin/appointments', {
          method: 'POST',
          body: JSON.stringify({
            client_name: document.getElementById('m-name').value.trim(),
            client_phone: document.getElementById('m-phone').value.trim(),
            date: document.getElementById('m-date').value,
            start_time: document.getElementById('m-time').value,
            service_ids: serviceIds,
            force: document.getElementById('m-force').checked,
            admin_notes: document.getElementById('m-notes').value.trim(),
            status: 'confirmed'
          })
        });
        showToast('Agendamento manual confirmado!');
        closeModal('manual-appt-modal');
        refreshCurrentViews();
      } catch (err) {
        errBox.textContent = err.message;
        errBox.classList.remove('hidden');
      }
    });

    document.getElementById('edit-appt-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errBox = document.getElementById('edit-appt-error');
      errBox.classList.add('hidden');
      const id = document.getElementById('e-id').value;

      try {
        await api(`/api/admin/appointments/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          body: JSON.stringify({
            status: document.getElementById('e-status').value,
            date: document.getElementById('e-date').value,
            start_time: document.getElementById('e-time').value,
            force: document.getElementById('e-force').checked,
            admin_notes: document.getElementById('e-admin-notes').value.trim()
          })
        });
        showToast('Agendamento atualizado!');
        closeModal('edit-appt-modal');
        refreshCurrentViews();
      } catch (err) {
        errBox.textContent = err.message;
        errBox.classList.remove('hidden');
      }
    });

    document.getElementById('add-service-btn').addEventListener('click', () => openServiceModal(null));
    document.getElementById('service-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errBox = document.getElementById('service-modal-error');
      errBox.classList.add('hidden');
      const id = document.getElementById('s-id').value;
      const payload = {
        name: document.getElementById('s-name').value.trim(),
        category: document.getElementById('s-category').value.trim(),
        duration_minutes: Number(document.getElementById('s-duration').value),
        price_cents: Math.round(Number(document.getElementById('s-price').value) * 100),
        active: document.getElementById('s-active').checked,
        description: document.getElementById('s-desc').value.trim()
      };

      try {
        if (id) {
          await api(`/api/admin/services/${encodeURIComponent(id)}`, {
            method: 'PUT',
            body: JSON.stringify(payload)
          });
          showToast('Serviço atualizado!');
        } else {
          await api('/api/admin/services', { method: 'POST', body: JSON.stringify(payload) });
          showToast('Novo serviço criado!');
        }
        closeModal('service-modal');
        await loadServices();
      } catch (err) {
        errBox.textContent = err.message;
        errBox.classList.remove('hidden');
      }
    });

    document.getElementById('save-hours-btn').addEventListener('click', async () => {
      const rows = Array.from(document.querySelectorAll('#hours-table-body tr')).map((tr) => ({
        day_of_week: Number(tr.dataset.dow),
        is_open: tr.querySelector('.h-open').checked,
        open_time: tr.querySelector('.h-start').value,
        close_time: tr.querySelector('.h-end').value,
        break_start: tr.querySelector('.h-bstart').value || '',
        break_end: tr.querySelector('.h-bend').value || ''
      }));
      const slot_interval_minutes = Number(document.getElementById('slot-interval-select').value);

      try {
        await api('/api/admin/schedule/hours', {
          method: 'PUT',
          body: JSON.stringify({ hours: rows, slot_interval_minutes })
        });
        showToast('Horários de funcionamento salvos!');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    document.getElementById('block-type').addEventListener('change', (e) => {
      const partial = e.target.value === 'partial';
      document.getElementById('block-start-wrap').classList.toggle('hidden', !partial);
      document.getElementById('block-end-wrap').classList.toggle('hidden', !partial);
    });

    document.getElementById('add-block-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const allDay = document.getElementById('block-type').value === 'all_day';
      try {
        await api('/api/admin/schedule/blocks', {
          method: 'POST',
          body: JSON.stringify({
            date: document.getElementById('block-date').value,
            all_day: allDay,
            start_time: allDay ? '' : document.getElementById('block-start').value,
            end_time: allDay ? '' : document.getElementById('block-end').value,
            reason: document.getElementById('block-reason').value.trim()
          })
        });
        showToast('Bloqueio adicionado à agenda!');
        document.getElementById('add-block-form').reset();
        document.getElementById('block-start-wrap').classList.add('hidden');
        document.getElementById('block-end-wrap').classList.add('hidden');
        await loadSchedule();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    document.getElementById('settings-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const adminEmails = document
        .getElementById('set-admin-emails')
        .value.split(/[\n,;]+/)
        .map((s) => s.trim().toLowerCase())
        .filter((s) => s.includes('@'));

      try {
        await api('/api/admin/settings', {
          method: 'PUT',
          body: JSON.stringify({
            salon_name: document.getElementById('set-name').value.trim(),
            salon_phone: document.getElementById('set-phone').value.trim(),
            salon_whatsapp: document.getElementById('set-whatsapp').value.trim(),
            salon_instagram: document.getElementById('set-instagram').value.trim(),
            salon_address: document.getElementById('set-address').value.trim(),
            salon_tagline: document.getElementById('set-tagline').value.trim(),
            salon_bio: document.getElementById('set-bio').value.trim(),
            cancellation_policy: document.getElementById('set-policy').value.trim(),
            require_approval: document.getElementById('set-require-approval').checked,
            admin_emails: adminEmails
          })
        });
        showToast('Configurações salvas!');
        await loadSettings();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    document.getElementById('refresh-tv-preview-btn').addEventListener('click', () => {
      refreshTvPreview();
      showToast('Prévia da TV atualizada!');
    });

    document.getElementById('copy-tv-link-btn').addEventListener('click', async () => {
      const tvUrl = new URL('./tv.html', window.location.href).href;
      try {
        await navigator.clipboard.writeText(tvUrl);
        showToast('Link do Painel TV copiado! Cole no navegador da TV.');
      } catch {
        showToast(`Link da TV: ${tvUrl}`);
      }
    });

    document.getElementById('tv-settings-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api('/api/admin/settings', {
          method: 'PUT',
          body: JSON.stringify({
            tv_theme: document.getElementById('tv-cfg-theme').value,
            tv_density: document.getElementById('tv-cfg-density').value,
            tv_scope: document.getElementById('tv-cfg-scope').value,
            tv_rotate_seconds: Math.max(
              5,
              Math.min(60, Number(document.getElementById('tv-cfg-rotate').value) || 12)
            ),
            tv_message: document.getElementById('tv-cfg-message').value.trim(),
            tv_show_pending: document.getElementById('tv-cfg-show-pending').checked
          })
        });
        showToast('Configurações do Painel TV salvas!');
        refreshTvPreview();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    fb.onAuthStateChanged(async (user) => {
      if (user) {
        await verifyAdminSession();
      } else {
        showLogin();
      }
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
