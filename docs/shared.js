window.JosyUtils = (() => {
  const DAYS_PT = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
  const DAYS_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  const MONTHS_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

  const STATUS_META = {
    pending: { label: 'Aguardando liberação', badgeClass: 'badge-pending' },
    confirmed: { label: 'Liberado / Confirmado', badgeClass: 'badge-confirmed' },
    in_progress: { label: 'Em atendimento', badgeClass: 'badge-in-progress' },
    completed: { label: 'Concluído', badgeClass: 'badge-completed' },
    rejected: { label: 'Recusado', badgeClass: 'badge-rejected' },
    cancelled: { label: 'Cancelado', badgeClass: 'badge-cancelled' }
  };

  function formatBRL(cents) {
    return (Number(cents || 0) / 100).toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'BRL'
    });
  }

  function formatDuration(minutes) {
    const m = Number(minutes || 0);
    if (m < 60) return `${m} min`;
    const h = Math.floor(m / 60);
    const rem = m % 60;
    return rem ? `${h}h ${rem}min` : `${h}h`;
  }

  function formatDateBR(dateStr) {
    if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr || '';
    const d = new Date(`${dateStr}T12:00:00`);
    const dow = DAYS_PT[d.getDay()];
    const day = String(d.getDate()).padStart(2, '0');
    const month = MONTHS_SHORT[d.getMonth()];
    return `${dow}, ${day} de ${month}`;
  }

  function formatDateCompact(dateStr) {
    if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr || '';
    const [y, m, d] = dateStr.split('-');
    return `${d}/${m}/${y}`;
  }

  function maskPhone(raw) {
    const digits = String(raw || '').replace(/\D/g, '').slice(0, 11);
    if (digits.length <= 2) return digits;
    if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
    if (digits.length <= 10) return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function statusBadge(status) {
    const meta = STATUS_META[status] || { label: status, badgeClass: 'badge-pending' };
    return `<span class="badge ${meta.badgeClass}">${escapeHtml(meta.label)}</span>`;
  }

  function buildWhatsAppUrl(phoneDigits, message) {
    const clean = String(phoneDigits || '').replace(/\D/g, '');
    const withCountry = clean.startsWith('55') ? clean : `55${clean}`;
    return `https://wa.me/${withCountry}?text=${encodeURIComponent(message)}`;
  }

  function showToast(message, type = 'info') {
    let stack = document.getElementById('toast-stack');
    if (!stack) {
      stack = document.createElement('div');
      stack.id = 'toast-stack';
      stack.className = 'toast-stack';
      document.body.appendChild(stack);
    }
    const el = document.createElement('div');
    el.className = `toast ${type === 'error' ? 'toast-error' : ''}`;
    el.textContent = message;
    stack.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(8px)';
      el.style.transition = 'all 0.2s ease';
      setTimeout(() => el.remove(), 220);
    }, 3400);
  }

  let memoryToken = '';

  function getAuthToken() {
    if (memoryToken) return memoryToken;
    try {
      return window.sessionStorage.getItem('josy_admin_token') || '';
    } catch {
      return '';
    }
  }

  function setAuthToken(token) {
    memoryToken = token || '';
    try {
      if (token) window.sessionStorage.setItem('josy_admin_token', token);
      else window.sessionStorage.removeItem('josy_admin_token');
    } catch {
      // ignore storage errors in restricted iframes
    }
  }

  function resolveApiUrl(url) {
    if (/^https?:\/\//.test(url)) return url;
    return url.startsWith('/') ? `.${url}` : url;
  }

  let staticMode =
    window.location.protocol === 'file:' ||
    window.location.hostname.endsWith('github.io');

  async function api(url, options = {}) {
    if (staticMode && window.JosyStaticApi) {
      return window.JosyStaticApi.request(url, options);
    }

    const headers = {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    };
    const token = getAuthToken();
    if (token && !headers.Authorization) {
      headers.Authorization = `Bearer ${token}`;
    }

    let res;
    try {
      res = await fetch(resolveApiUrl(url), {
        credentials: 'same-origin',
        ...options,
        headers
      });
    } catch (networkErr) {
      if (window.JosyStaticApi) {
        staticMode = true;
        return window.JosyStaticApi.request(url, options);
      }
      throw networkErr;
    }

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json') && window.JosyStaticApi) {
      staticMode = true;
      return window.JosyStaticApi.request(url, options);
    }

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || 'Erro ao processar solicitação.');
      err.status = res.status;
      throw err;
    }
    return data;
  }

  return {
    DAYS_PT,
    DAYS_SHORT,
    MONTHS_SHORT,
    STATUS_META,
    formatBRL,
    formatDuration,
    formatDateBR,
    formatDateCompact,
    maskPhone,
    escapeHtml,
    statusBadge,
    buildWhatsAppUrl,
    showToast,
    getAuthToken,
    setAuthToken,
    api
  };
})();
