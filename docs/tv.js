(() => {
  const { escapeHtml, api } = window.JosyUtils;

  const params = new URLSearchParams(window.location.search);
  const isPreview = params.get('preview') === '1';

  const TV_STATUS = {
    in_progress: 'Em atendimento',
    confirmed: 'Confirmado',
    pending: 'Aguardando',
    completed: 'Concluído'
  };

  const state = {
    today: '',
    salon: { name: 'Salão da Josy' },
    tv: {
      theme: 'light',
      density: 'compact',
      scope: 'upcoming',
      show_pending: true,
      rotate_seconds: 12,
      message: ''
    },
    localOverride: {
      theme: params.get('theme') || null,
      density: params.get('density') || null
    },
    appointments: [],
    currentPage: 0,
    pageStartAt: Date.now()
  };

  function getPageSize() {
    const density = state.localOverride.density || state.tv.density || 'compact';
    if (isPreview) {
      return density === 'comfortable' ? 6 : 9;
    }
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (density === 'comfortable') {
      if (w >= 1280 && h >= 720) return 12;
      if (w >= 900) return 9;
      return 8;
    }
    // Compact mode: fits many clients cleanly on TV
    if (w >= 1500 && h >= 820) return 24;
    if (w >= 1200 && h >= 680) return 20;
    if (w >= 900) return 15;
    return 12;
  }

  function applyThemeAndDensity() {
    const theme = state.localOverride.theme || state.tv.theme || 'light';
    const density = state.localOverride.density || state.tv.density || 'compact';
    document.body.classList.toggle('theme-dark', theme === 'dark');
    document.body.classList.toggle('theme-light', theme !== 'dark');
    document.body.classList.toggle('density-compact', density !== 'comfortable');
    document.body.classList.toggle('density-comfortable', density === 'comfortable');

    const themeBtn = document.getElementById('tv-theme-toggle');
    if (themeBtn) themeBtn.textContent = theme === 'dark' ? 'Tema Claro' : 'Tema Escuro';
    const densBtn = document.getElementById('tv-density-toggle');
    if (densBtn) densBtn.textContent = density === 'compact' ? 'Modo Amplo' : 'Mais Clientes';
  }

  function formatShortDateBadge(dateStr) {
    if (!dateStr || dateStr === state.today) return 'Hoje';
    const [, m, d] = dateStr.split('-');
    return `${d}/${m}`;
  }

  function updateClock() {
    const now = new Date();
    const clockEl = document.getElementById('tv-clock');
    const dateEl = document.getElementById('tv-date');
    if (clockEl) {
      clockEl.textContent = now.toLocaleTimeString('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      });
    }
    if (dateEl) {
      dateEl.textContent = now.toLocaleDateString('pt-BR', {
        weekday: 'long',
        day: '2-digit',
        month: 'long'
      });
    }
  }

  function render() {
    applyThemeAndDensity();

    document.getElementById('tv-salon-name').textContent = state.salon.name || 'Salão da Josy';
    document.getElementById('tv-message').textContent =
      state.tv.message || `Bem-vinda ao ${state.salon.name || 'Salão da Josy'}`;

    const scopeLabel = document.getElementById('tv-scope-label');
    if (params.get('date')) {
      const [y, m, d] = params.get('date').split('-');
      scopeLabel.textContent = `Agenda de ${d}/${m}/${y}`;
    } else if (state.tv.scope === 'today') {
      scopeLabel.textContent = 'Agenda de Hoje';
    } else {
      scopeLabel.textContent = 'Agenda de Atendimentos';
    }

    const appts = state.appointments || [];
    const inProgress = appts.filter((a) => a.status === 'in_progress');
    const confirmed = appts.filter((a) => a.status === 'confirmed');
    const pending = appts.filter((a) => a.status === 'pending');

    // Header stats
    document.getElementById('tv-stats').innerHTML = `
      <span class="tv-stat-chip"><span class="tv-stat-dot" style="background: var(--tv-accent);"></span>Em atendimento: <strong>${inProgress.length}</strong></span>
      <span class="tv-stat-chip"><span class="tv-stat-dot" style="background: var(--st-confirmed-fg);"></span>Confirmados: <strong>${confirmed.length}</strong></span>
      ${state.tv.show_pending ? `<span class="tv-stat-chip"><span class="tv-stat-dot" style="background: var(--st-pending-fg);"></span>Aguardando: <strong>${pending.length}</strong></span>` : ''}
      <span class="tv-stat-chip">Total: <strong>${appts.length}</strong></span>
    `;

    // Spotlight
    const spotlightEl = document.getElementById('tv-spotlight');
    const featured = inProgress[0] || confirmed[0] || pending[0] || null;
    if (!featured) {
      spotlightEl.style.display = 'none';
    } else {
      spotlightEl.style.display = 'flex';
      const isLive = featured.status === 'in_progress';
      const dayPrefix = featured.date !== state.today ? `${formatShortDateBadge(featured.date)} · ` : '';
      spotlightEl.innerHTML = `
        <div class="tv-spotlight-left">
          <span class="tv-spotlight-tag">
            ${isLive ? '<span class="tv-pulse"></span>Atendendo agora' : 'Próximo atendimento'}
          </span>
          <div class="tv-spotlight-info">
            <div class="tv-spotlight-name">${escapeHtml(featured.client_name)}</div>
            <div class="tv-spotlight-service">${escapeHtml((featured.services || []).join(' · '))}</div>
          </div>
        </div>
        <div class="tv-spotlight-time">${dayPrefix}${featured.start_time} – ${featured.end_time}</div>
      `;
    }

    // Main Grid + Pagination
    const gridEl = document.getElementById('tv-grid');
    const emptyEl = document.getElementById('tv-empty');
    const dotsEl = document.getElementById('tv-dots');
    const pageLabelEl = document.getElementById('tv-page-label');

    if (!appts.length) {
      gridEl.style.display = 'none';
      emptyEl.style.display = 'grid';
      dotsEl.innerHTML = '';
      pageLabelEl.textContent = '';
      return;
    }

    gridEl.style.display = 'grid';
    emptyEl.style.display = 'none';

    const pageSize = getPageSize();
    const totalPages = Math.max(1, Math.ceil(appts.length / pageSize));
    if (state.currentPage >= totalPages) state.currentPage = 0;

    const slice = appts.slice(state.currentPage * pageSize, (state.currentPage + 1) * pageSize);
    const hasMultipleDays = new Set(appts.map((a) => a.date)).size > 1 || appts.some((a) => a.date !== state.today);

    gridEl.innerHTML = slice
      .map((a) => {
        const servicesText = (a.services || []).join(' · ');
        const statusLabel = TV_STATUS[a.status] || a.status;
        return `
          <article class="tv-card status-${escapeHtml(a.status)}">
            <div class="tv-time-col">
              <span class="tv-time-main">${escapeHtml(a.start_time)}</span>
              ${hasMultipleDays ? `<span class="tv-time-day">${escapeHtml(formatShortDateBadge(a.date))}</span>` : ''}
            </div>
            <div class="tv-card-body">
              <div class="tv-card-top">
                <div class="tv-client-name">${escapeHtml(a.client_name)}</div>
                <span class="tv-badge tv-badge-${escapeHtml(a.status)}">${escapeHtml(statusLabel)}</span>
              </div>
              <div class="tv-client-service">${escapeHtml(servicesText)}</div>
            </div>
          </article>
        `;
      })
      .join('');

    if (totalPages > 1) {
      pageLabelEl.textContent = `Página ${state.currentPage + 1} de ${totalPages} · ${appts.length} clientes`;
      dotsEl.innerHTML = Array.from({ length: totalPages })
        .map(
          (_, i) =>
            `<button type="button" class="tv-dot ${i === state.currentPage ? 'active' : ''}" data-page="${i}" aria-label="Página ${i + 1}"></button>`
        )
        .join('');
      dotsEl.querySelectorAll('.tv-dot').forEach((dot) => {
        dot.addEventListener('click', () => {
          state.currentPage = Number(dot.dataset.page);
          state.pageStartAt = Date.now();
          render();
        });
      });
    } else {
      dotsEl.innerHTML = '';
      pageLabelEl.textContent = `${appts.length} ${appts.length === 1 ? 'cliente na agenda' : 'clientes na agenda'}`;
    }
  }

  async function fetchBoard() {
    try {
      const qs = new URLSearchParams();
      if (params.get('date')) qs.set('date', params.get('date'));
      if (params.get('scope')) qs.set('scope', params.get('scope'));
      const url = qs.toString() ? `/api/public/tv?${qs.toString()}` : '/api/public/tv';
      const data = await api(url);
      state.today = data.today || '';
      state.salon = data.salon || state.salon;
      state.tv = data.tv || state.tv;
      state.appointments = data.appointments || [];
      render();
    } catch (err) {
      console.error('TV refresh error:', err);
    }
  }

  function tickRotation() {
    const pageSize = getPageSize();
    const totalPages = Math.max(1, Math.ceil((state.appointments || []).length / pageSize));
    const bar = document.getElementById('tv-progress');

    if (totalPages <= 1) {
      if (bar) bar.style.width = '0%';
      return;
    }

    const durationMs = Math.max(5, Number(state.tv.rotate_seconds) || 12) * 1000;
    const elapsed = Date.now() - state.pageStartAt;
    const pct = Math.min(100, (elapsed / durationMs) * 100);
    if (bar) bar.style.width = `${pct}%`;

    if (elapsed >= durationMs) {
      state.currentPage = (state.currentPage + 1) % totalPages;
      state.pageStartAt = Date.now();
      render();
    }
  }

  function setupControls() {
    if (isPreview) {
      document.body.classList.add('is-preview');
      const controls = document.getElementById('tv-controls');
      if (controls) controls.style.display = 'none';
      return;
    }

    document.getElementById('tv-theme-toggle').addEventListener('click', () => {
      const cur = state.localOverride.theme || state.tv.theme || 'light';
      state.localOverride.theme = cur === 'dark' ? 'light' : 'dark';
      render();
    });

    document.getElementById('tv-density-toggle').addEventListener('click', () => {
      const cur = state.localOverride.density || state.tv.density || 'compact';
      state.localOverride.density = cur === 'compact' ? 'comfortable' : 'compact';
      state.currentPage = 0;
      state.pageStartAt = Date.now();
      render();
    });

    document.getElementById('tv-fullscreen-btn').addEventListener('click', () => {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.().catch(() => {});
      } else {
        document.exitFullscreen?.().catch(() => {});
      }
    });

    // Auto-hide controls after 5s of mouse inactivity on TV
    let idleTimer;
    const wake = () => {
      document.body.classList.remove('tv-idle');
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => document.body.classList.add('tv-idle'), 5000);
    };
    window.addEventListener('mousemove', wake);
    window.addEventListener('click', wake);
    wake();
  }

  function getTodayLocalStr() {
    const now = new Date();
    const br = new Date(now.toLocaleString('en-US', { timeZone: 'America/Sao_Paulo' }));
    const y = br.getFullYear();
    const m = String(br.getMonth() + 1).padStart(2, '0');
    const d = String(br.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function applyLiveSnapshot(settings, entries) {
    const todayStr = getTodayLocalStr();
    const dateParam = params.get('date') || '';
    const scope = params.get('scope') || settings.tv_scope || 'upcoming';
    const showPending =
      params.get('show_pending') !== null
        ? params.get('show_pending') !== 'false'
        : settings.tv_show_pending !== false;
    const allowed = showPending
      ? ['in_progress', 'confirmed', 'pending', 'completed']
      : ['in_progress', 'confirmed', 'completed'];
    const order = { in_progress: 0, confirmed: 1, pending: 2, completed: 3 };

    state.today = todayStr;
    state.salon = {
      name: settings.salon_name || 'Salão da Josy',
      instagram: settings.salon_instagram || '',
      phone: settings.salon_phone || ''
    };
    state.tv = {
      theme: settings.tv_theme || 'light',
      density: settings.tv_density || 'compact',
      scope,
      show_pending: showPending,
      rotate_seconds: Math.max(5, Number(settings.tv_rotate_seconds) || 12),
      message: settings.tv_message || ''
    };
    state.appointments = (entries || [])
      .filter((a) => {
        if (!allowed.includes(a.status)) return false;
        if (dateParam) return a.date === dateParam;
        if (scope === 'today') return a.date === todayStr;
        return a.date >= todayStr;
      })
      .sort(
        (a, b) =>
          (order[a.status] ?? 9) - (order[b.status] ?? 9) ||
          (a.date + a.start_time).localeCompare(b.date + b.start_time)
      )
      .slice(0, 80);

    render();
  }

  async function init() {
    setupControls();
    updateClock();
    setInterval(updateClock, 1000);
    setInterval(tickRotation, 250);

    // Initial load via API (also triggers initial seed on brand-new database)
    await fetchBoard();

    // Real-time Firestore listener for instant waiting-room TV updates
    if (window.JosyFirebase?.subscribeTvBoard) {
      window.JosyFirebase.subscribeTvBoard(
        ({ settings, entries }) => applyLiveSnapshot(settings, entries),
        () => {
          // Fallback periodic refresh if real-time listener encounters an error
          setInterval(fetchBoard, 15000);
        }
      );
    } else {
      setInterval(fetchBoard, 10000);
    }

    window.addEventListener('resize', () => render());
  }

  document.addEventListener('DOMContentLoaded', init);
})();
