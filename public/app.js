(() => {
  'use strict';

  const CATEGORIES = [
    'Food',
    'Travel',
    'Utilities',
    'Shopping',
    'Entertainment',
    'Health',
    'Education',
    'Other',
  ];

  // Monochrome 14x14 SVG icon per category (replaces multi-color dots)
  const CATEGORY_ICONS = {
    Food: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2v0a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/></svg>',
    Travel: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/></svg>',
    Utilities: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>',
    Shopping: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>',
    Entertainment: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M7 3v18"/><path d="M3 7.5h4"/><path d="M3 12h18"/><path d="M3 16.5h4"/><path d="M17 3v18"/><path d="M17 7.5h4"/><path d="M17 16.5h4"/></svg>',
    Health: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>',
    Education: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>',
    Other: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2H2v10l9.29 9.29c.94.94 2.48.94 3.42 0l6.58-6.58c.94-.94.94-2.48 0-3.42L12 2Z"/><path d="M7 7h.01"/></svg>',
  };

  // Glacier Blue tonal ramp matching the uploaded reference photo
  const GLACIER_CHART_SHADES = [
    '#3A5B6C',
    '#527688',
    '#6B94A8',
    '#82ACC0',
    '#98C3D6',
    '#A9D6E5',
    '#C4E0EE',
    '#DDEBF2',
  ];

  function getCategoryIcon(category) {
    return CATEGORY_ICONS[category] || CATEGORY_ICONS.Other;
  }

  function getCategoryChartColor(category, index = 0) {
    const catIdx = CATEGORIES.indexOf(category);
    const idx = catIdx >= 0 ? catIdx : index;
    return GLACIER_CHART_SHADES[idx % GLACIER_CHART_SHADES.length];
  }

  function getChartThemeTokens() {
    const isDark = state.theme === 'dark';
    return {
      textPrimary: isDark ? '#F5F8FB' : '#0B1F33',
      textMuted: isDark ? '#9CB3C4' : '#4A6275',
      gridLine: isDark ? '#1E364B' : '#DCE6EE',
      axisLine: isDark ? '#2B4B66' : '#B8D4E3',
      trackBg: isDark ? '#152A3C' : '#E5EFF5',
      linePrimary: isDark ? '#6B94A8' : '#527688',
      lineArea: isDark ? 'rgba(107, 148, 168, 0.2)' : 'rgba(107, 148, 168, 0.22)',
      linePointStroke: isDark ? '#101E2C' : '#FFFFFF',
      prevMonthBar: isDark ? '#2B4B66' : '#B8D4E3',
      curMonthBar: isDark ? '#6B94A8' : '#527688',
    };
  }

  const CURRENCY_CONFIG = {
    INR: { locale: 'en-IN', currency: 'INR', symbol: '₹' },
    USD: { locale: 'en-US', currency: 'USD', symbol: '$' },
    EUR: { locale: 'de-DE', currency: 'EUR', symbol: '€' },
  };

  function getTodayISO() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function getCurrentMonthISO() {
    return getTodayISO().slice(0, 7);
  }

  const state = {
    user: null,
    googleOAuthEnabled: false,
    authMode: 'login',
    expenses: [],
    filteredTotal: 0,
    summary: {
      total: 0,
      count: 0,
      topCategory: null,
      byCategory: [],
      byMonth: [],
      dailyTrend: [],
      trendMonth: getCurrentMonthISO(),
      monthComparison: null,
      availableMonths: [],
    },
    currentMonthSummary: { total: 0, count: 0 },
    budgets: {
      month: getCurrentMonthISO(),
      totalBudget: null,
      totalSpent: 0,
      totalRemaining: null,
      totalUsedPct: null,
      totalAlert: 'unset',
      categories: [],
      alerts: [],
    },
    budgetMonth: getCurrentMonthISO(),
    editingBudgets: false,
    filters: {
      category: 'All',
      month: '',
      search: '',
    },
    editingId: null,
    pendingDeleteId: null,
    pendingReceipt: {
      url: '',
      name: '',
    },
    currency: localStorage.getItem('expense_currency') || 'INR',
    theme: localStorage.getItem('expense_theme') || 'light',
  };

  const els = {
    themeToggleBtn: document.getElementById('theme-toggle-btn'),
    themeToggleIcon: document.getElementById('theme-toggle-icon'),
    themeToggleLabel: document.getElementById('theme-toggle-label'),
    authView: document.getElementById('auth-view'),
    appView: document.getElementById('app-view'),
    tabLogin: document.getElementById('tab-login'),
    tabSignup: document.getElementById('tab-signup'),
    authForm: document.getElementById('auth-form'),
    authNameGroup: document.getElementById('auth-name-group'),
    authName: document.getElementById('auth-name'),
    authEmail: document.getElementById('auth-email'),
    authPassword: document.getElementById('auth-password'),
    authError: document.getElementById('auth-error'),
    authSubmitBtn: document.getElementById('auth-submit-btn'),
    googleAuthBtn: document.getElementById('google-auth-btn'),
    demoLoginBtn: document.getElementById('demo-login-btn'),

    currencySelect: document.getElementById('currency-select'),
    amountPrefix: document.getElementById('amount-currency-prefix'),
    userAvatar: document.getElementById('user-avatar'),
    userDisplayName: document.getElementById('user-display-name'),
    userDisplayEmail: document.getElementById('user-display-email'),
    logoutBtn: document.getElementById('logout-btn'),

    budgetAlertsBanner: document.getElementById('budget-alerts-banner'),
    kpiTotalLabel: document.getElementById('kpi-total-label'),
    kpiTotalValue: document.getElementById('kpi-total-value'),
    kpiTotalMeta: document.getElementById('kpi-total-meta'),
    kpiMonthLabel: document.getElementById('kpi-month-label'),
    kpiMonthValue: document.getElementById('kpi-month-value'),
    kpiMonthMeta: document.getElementById('kpi-month-meta'),
    kpiTopCategory: document.getElementById('kpi-top-category'),
    kpiTopMeta: document.getElementById('kpi-top-meta'),
    kpiBudgetLabel: document.getElementById('kpi-budget-label'),
    kpiBudgetValue: document.getElementById('kpi-budget-value'),
    kpiBudgetMeta: document.getElementById('kpi-budget-meta'),

    form: document.getElementById('expense-form'),
    formHeading: document.getElementById('form-heading'),
    formModeBadge: document.getElementById('form-mode-badge'),
    expenseIdInput: document.getElementById('expense-id'),
    nameInput: document.getElementById('name-input'),
    amountInput: document.getElementById('amount-input'),
    categoryInput: document.getElementById('category-input'),
    dateInput: document.getElementById('date-input'),
    noteInput: document.getElementById('note-input'),
    noteCharCount: document.getElementById('note-char-count'),
    receiptFileInput: document.getElementById('receipt-file-input'),
    receiptAttachedBar: document.getElementById('receipt-attached-bar'),
    receiptAttachedName: document.getElementById('receipt-attached-name'),
    receiptPreviewBtn: document.getElementById('receipt-preview-btn'),
    receiptRemoveBtn: document.getElementById('receipt-remove-btn'),
    receiptUploadStatus: document.getElementById('receipt-upload-status'),
    formError: document.getElementById('form-error'),
    submitBtn: document.getElementById('submit-btn'),
    cancelEditBtn: document.getElementById('cancel-edit-btn'),

    categoryPills: document.getElementById('category-pills'),
    monthFilter: document.getElementById('month-filter'),
    searchInput: document.getElementById('search-input'),
    clearFiltersBtn: document.getElementById('clear-filters-btn'),
    listSubtitle: document.getElementById('list-subtitle'),
    listFilteredTotal: document.getElementById('list-filtered-total'),
    exportCsvBtn: document.getElementById('export-csv-btn'),
    expenseList: document.getElementById('expense-list'),
    emptyState: document.getElementById('empty-state'),
    emptyTitle: document.getElementById('empty-title'),
    emptyDesc: document.getElementById('empty-desc'),

    budgetMonthInput: document.getElementById('budget-month-input'),
    copyPrevBudgetBtn: document.getElementById('copy-prev-budget-btn'),
    toggleEditBudgetsBtn: document.getElementById('toggle-edit-budgets-btn'),
    budgetsForm: document.getElementById('budgets-form'),
    budgetsEditGrid: document.getElementById('budgets-edit-grid'),
    cancelBudgetsBtn: document.getElementById('cancel-budgets-btn'),
    budgetsOverview: document.getElementById('budgets-overview'),

    categoryChartSubtitle: document.getElementById('category-chart-subtitle'),
    categoryDonutBody: document.getElementById('category-donut-body'),
    categoryBarBody: document.getElementById('category-bar-body'),
    dailyTrendSubtitle: document.getElementById('daily-trend-subtitle'),
    dailyLineBody: document.getElementById('daily-line-body'),
    comparisonSubtitle: document.getElementById('comparison-subtitle'),
    comparisonChartBody: document.getElementById('comparison-chart-body'),
    monthlyChartBody: document.getElementById('monthly-chart-body'),

    receiptModal: document.getElementById('receipt-modal'),
    modalTitle: document.getElementById('modal-title'),
    modalOpenLink: document.getElementById('modal-open-link'),
    modalCloseBtn: document.getElementById('modal-close-btn'),
    modalBody: document.getElementById('modal-body'),

    toastRegion: document.getElementById('toast-region'),
  };

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatMoney(value) {
    const cfg = CURRENCY_CONFIG[state.currency] || CURRENCY_CONFIG.INR;
    return new Intl.NumberFormat(cfg.locale, {
      style: 'currency',
      currency: cfg.currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(Number(value || 0));
  }

  function formatCompactMoney(value) {
    const cfg = CURRENCY_CONFIG[state.currency] || CURRENCY_CONFIG.INR;
    return new Intl.NumberFormat(cfg.locale, {
      style: 'currency',
      currency: cfg.currency,
      maximumFractionDigits: 0,
    }).format(Number(value || 0));
  }

  function formatDisplayDate(isoDate) {
    const [y, m, d] = isoDate.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(dt);
  }

  function formatMonthLabel(ym) {
    const [y, m] = ym.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, 1));
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(dt);
  }

  function showToast(message, isError = false) {
    const toast = document.createElement('div');
    toast.className = isError ? 'toast toast--error' : 'toast';
    toast.textContent = message;
    els.toastRegion.appendChild(toast);
    setTimeout(() => toast.remove(), 3200);
  }

  function setAuthError(msg) {
    if (!msg) {
      els.authError.textContent = '';
      els.authError.classList.add('hidden');
      return;
    }
    els.authError.textContent = msg;
    els.authError.classList.remove('hidden');
  }

  function setFormError(msg) {
    if (!msg) {
      els.formError.textContent = '';
      els.formError.classList.add('hidden');
      return;
    }
    els.formError.textContent = msg;
    els.formError.classList.remove('hidden');
  }

  async function apiFetch(url, options = {}) {
    const headers = options.body instanceof File || options.rawBody
      ? options.headers || {}
      : { 'Content-Type': 'application/json', ...(options.headers || {}) };

    const res = await fetch(url, { ...options, headers });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && state.user) {
      state.user = null;
      renderAuthGate();
    }
    if (!res.ok) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
  }

  function renderAuthGate() {
    if (state.user) {
      els.authView.classList.add('hidden');
      els.appView.classList.remove('hidden');
      els.userDisplayName.textContent = state.user.name;
      els.userDisplayEmail.textContent = state.user.email;
      els.userAvatar.textContent = (state.user.name || 'U').charAt(0).toUpperCase();
    } else {
      els.appView.classList.add('hidden');
      els.authView.classList.remove('hidden');
    }
  }

  function setAuthMode(mode) {
    state.authMode = mode;
    const isSignup = mode === 'signup';
    els.tabLogin.classList.toggle('active', !isSignup);
    els.tabSignup.classList.toggle('active', isSignup);
    els.authNameGroup.classList.toggle('hidden', !isSignup);
    els.authSubmitBtn.textContent = isSignup ? 'Create Account' : 'Log In';
    els.authPassword.setAttribute(
      'autocomplete',
      isSignup ? 'new-password' : 'current-password'
    );
    setAuthError('');
  }

  async function refreshAllData() {
    if (!state.user) return;

    const params = new URLSearchParams();
    if (state.filters.category && state.filters.category !== 'All') {
      params.set('category', state.filters.category);
    }
    if (state.filters.month) {
      params.set('month', state.filters.month);
    }
    if (state.filters.search.trim()) {
      params.set('search', state.filters.search.trim());
    }

    const summaryParams = new URLSearchParams();
    if (state.filters.category && state.filters.category !== 'All') {
      summaryParams.set('category', state.filters.category);
    }
    if (state.filters.month) {
      summaryParams.set('month', state.filters.month);
    }

    const currentMonth = getCurrentMonthISO();

    const [listRes, summaryRes, monthRes, budgetsRes] = await Promise.all([
      apiFetch(`/api/expenses?${params.toString()}`),
      apiFetch(`/api/expenses/summary?${summaryParams.toString()}`),
      apiFetch(`/api/expenses/summary?month=${encodeURIComponent(currentMonth)}`),
      apiFetch(`/api/budgets?month=${encodeURIComponent(state.budgetMonth)}`),
    ]);

    state.expenses = listRes.expenses || [];
    state.filteredTotal = listRes.total || 0;
    state.summary = summaryRes;
    state.currentMonthSummary = {
      total: monthRes.total || 0,
      count: monthRes.count || 0,
    };
    state.budgets = budgetsRes;

    renderAll();
  }

  function renderThemeUI() {
    const isDark = state.theme === 'dark';
    document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
    if (els.themeToggleIcon && els.themeToggleLabel) {
      els.themeToggleIcon.textContent = isDark ? '☀' : '☾';
      els.themeToggleLabel.textContent = isDark ? 'Light' : 'Dark';
    }
  }

  function renderCurrencyUI() {
    const cfg = CURRENCY_CONFIG[state.currency] || CURRENCY_CONFIG.INR;
    els.currencySelect.value = state.currency;
    els.amountPrefix.textContent = cfg.symbol;
  }

  function renderBudgetAlertsBanner() {
    const alerts = state.budgets.alerts || [];
    if (alerts.length === 0) {
      els.budgetAlertsBanner.innerHTML = '';
      els.budgetAlertsBanner.classList.add('hidden');
      return;
    }

    els.budgetAlertsBanner.classList.remove('hidden');
    els.budgetAlertsBanner.innerHTML = alerts
      .map((a) => {
        const isExceeded = a.level === 'exceeded';
        const cls = isExceeded ? 'alert-pill--exceeded' : 'alert-pill--warning';
        const label = isExceeded
          ? `${escapeHtml(a.scope)} exceeded (${a.usedPct}% used · ${formatMoney(Math.abs(a.remaining))} over)`
          : `${escapeHtml(a.scope)} at ${a.usedPct}% (${formatMoney(a.remaining)} left)`;
        return `<div class="alert-pill ${cls}">${isExceeded ? '🚨' : '⚠️'} ${label}</div>`;
      })
      .join('');
  }

  function renderKpis() {
    const count = state.expenses.length;
    const isFiltered =
      state.filters.category !== 'All' ||
      Boolean(state.filters.month) ||
      Boolean(state.filters.search.trim());

    els.kpiTotalLabel.textContent = isFiltered ? 'Filtered Total' : 'Total Spending';
    els.kpiTotalValue.textContent = formatMoney(state.filteredTotal);
    els.kpiTotalMeta.textContent = `${count} ${count === 1 ? 'expense' : 'expenses'}`;

    const curMonthLabel = formatMonthLabel(getCurrentMonthISO());
    els.kpiMonthLabel.textContent = `This Month (${curMonthLabel})`;
    els.kpiMonthValue.textContent = formatMoney(state.currentMonthSummary.total);
    els.kpiMonthMeta.textContent = `${state.currentMonthSummary.count} ${
      state.currentMonthSummary.count === 1 ? 'expense' : 'expenses'
    } this month`;

    const top = state.summary.topCategory;
    if (top && state.summary.total > 0) {
      const share = Math.round((top.total / state.summary.total) * 100);
      els.kpiTopCategory.textContent = top.category;
      els.kpiTopMeta.textContent = `${formatMoney(top.total)} (${share}% of view)`;
    } else {
      els.kpiTopCategory.textContent = '—';
      els.kpiTopMeta.textContent = 'No spending recorded';
    }

    const b = state.budgets;
    els.kpiBudgetLabel.textContent = `Budget Remaining (${formatMonthLabel(b.month)})`;
    if (b.totalBudget && b.totalBudget > 0) {
      els.kpiBudgetValue.textContent = formatMoney(b.totalRemaining);
      els.kpiBudgetMeta.textContent = `${b.totalUsedPct}% of ${formatMoney(b.totalBudget)} used`;
    } else {
      els.kpiBudgetValue.textContent = 'Not set';
      els.kpiBudgetMeta.textContent = 'Set a monthly limit below';
    }
  }

  function renderFilters() {
    const allCats = ['All', ...CATEGORIES];
    els.categoryPills.innerHTML = '';
    for (const cat of allCats) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `cat-pill${state.filters.category === cat ? ' active' : ''}`;
      if (cat === 'All') {
        btn.textContent = 'All';
      } else {
        btn.innerHTML = `<span class="cat-icon">${getCategoryIcon(cat)}</span><span>${escapeHtml(cat)}</span>`;
      }
      btn.addEventListener('click', () => {
        state.filters.category = cat;
        refreshAllData().catch((e) => showToast(e.message, true));
      });
      els.categoryPills.appendChild(btn);
    }

    const currentSelected = state.filters.month;
    const monthsSet = new Set(state.summary.availableMonths || []);
    monthsSet.add(getCurrentMonthISO());
    const sortedMonths = Array.from(monthsSet).sort().reverse();

    els.monthFilter.innerHTML = '<option value="">All Months</option>';
    for (const ym of sortedMonths) {
      const opt = document.createElement('option');
      opt.value = ym;
      opt.textContent = formatMonthLabel(ym);
      if (ym === currentSelected) opt.selected = true;
      els.monthFilter.appendChild(opt);
    }

    const hasFilters =
      state.filters.category !== 'All' ||
      Boolean(state.filters.month) ||
      Boolean(state.filters.search.trim());
    els.clearFiltersBtn.classList.toggle('hidden', !hasFilters);

    const parts = [];
    if (state.filters.category !== 'All') parts.push(state.filters.category);
    if (state.filters.month) parts.push(formatMonthLabel(state.filters.month));
    if (state.filters.search.trim()) parts.push(`"${state.filters.search.trim()}"`);

    els.listSubtitle.textContent =
      parts.length > 0 ? `Filtered by ${parts.join(' • ')}` : 'Showing all recorded expenses';
    els.listFilteredTotal.textContent = formatMoney(state.filteredTotal);
  }

  function renderExpenseList() {
    els.expenseList.innerHTML = '';

    if (state.expenses.length === 0) {
      els.emptyState.classList.remove('hidden');
      const hasFilters =
        state.filters.category !== 'All' ||
        Boolean(state.filters.month) ||
        Boolean(state.filters.search.trim());
      if (hasFilters) {
        els.emptyTitle.textContent = 'No matching expenses';
        els.emptyDesc.textContent = 'Try changing or resetting your category, month, or search filters.';
      } else {
        els.emptyTitle.textContent = 'No expenses yet';
        els.emptyDesc.textContent = 'Add your first daily expense using the form on the left.';
      }
      return;
    }

    els.emptyState.classList.add('hidden');

    for (const item of state.expenses) {
      const li = document.createElement('li');
      li.className = `expense-item${state.editingId === item.id ? ' is-editing' : ''}`;

      const mainDiv = document.createElement('div');
      mainDiv.className = 'expense-main';

      const topLine = document.createElement('div');
      topLine.className = 'expense-top-line';

      const nameSpan = document.createElement('span');
      nameSpan.className = 'expense-name';
      nameSpan.textContent = item.name || item.category;

      const badge = document.createElement('span');
      badge.className = 'category-badge';

      const iconWrap = document.createElement('span');
      iconWrap.className = 'cat-icon';
      iconWrap.innerHTML = getCategoryIcon(item.category);
      badge.appendChild(iconWrap);
      badge.appendChild(document.createTextNode(item.category));

      const dateSpan = document.createElement('span');
      dateSpan.className = 'expense-date';
      dateSpan.textContent = formatDisplayDate(item.date);

      topLine.appendChild(nameSpan);
      topLine.appendChild(badge);
      topLine.appendChild(dateSpan);
      mainDiv.appendChild(topLine);

      if (item.note) {
        const noteP = document.createElement('p');
        noteP.className = 'expense-note';
        noteP.textContent = item.note;
        mainDiv.appendChild(noteP);
      }

      if (item.receipt_url) {
        const receiptBtn = document.createElement('button');
        receiptBtn.type = 'button';
        receiptBtn.className = 'receipt-link-btn';
        receiptBtn.textContent = `📎 ${item.receipt_name || 'View Receipt'}`;
        receiptBtn.addEventListener('click', () =>
          openReceiptModal(item.receipt_url, item.receipt_name || item.name)
        );
        mainDiv.appendChild(receiptBtn);
      }

      const amountDiv = document.createElement('div');
      amountDiv.className = 'expense-amount';
      amountDiv.textContent = formatMoney(item.amount);

      const actionsDiv = document.createElement('div');
      actionsDiv.className = 'expense-actions';

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'icon-btn';
      editBtn.textContent = state.editingId === item.id ? 'Editing' : 'Edit';
      editBtn.addEventListener('click', () => startEdit(item));
      actionsDiv.appendChild(editBtn);

      if (state.pendingDeleteId === item.id) {
        const confirmBtn = document.createElement('button');
        confirmBtn.type = 'button';
        confirmBtn.className = 'icon-btn icon-btn--confirm';
        confirmBtn.textContent = 'Confirm';
        confirmBtn.addEventListener('click', () => handleDelete(item.id));

        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'icon-btn';
        cancelBtn.textContent = 'Cancel';
        cancelBtn.addEventListener('click', () => {
          state.pendingDeleteId = null;
          renderExpenseList();
        });

        actionsDiv.appendChild(confirmBtn);
        actionsDiv.appendChild(cancelBtn);
      } else {
        const deleteBtn = document.createElement('button');
        deleteBtn.type = 'button';
        deleteBtn.className = 'icon-btn icon-btn--danger';
        deleteBtn.textContent = 'Delete';
        deleteBtn.addEventListener('click', () => {
          state.pendingDeleteId = item.id;
          renderExpenseList();
        });
        actionsDiv.appendChild(deleteBtn);
      }

      li.appendChild(mainDiv);
      li.appendChild(amountDiv);
      li.appendChild(actionsDiv);
      els.expenseList.appendChild(li);
    }
  }

  function renderBudgetsSection() {
    els.budgetMonthInput.value = state.budgetMonth;
    const b = state.budgets;

    if (state.editingBudgets) {
      els.budgetsForm.classList.remove('hidden');
      els.budgetsEditGrid.innerHTML = '';

      const totalField = document.createElement('div');
      totalField.className = 'field-group';
      totalField.innerHTML = `
        <label for="budget-limit-TOTAL">Total Monthly Budget</label>
        <input id="budget-limit-TOTAL" data-budget-cat="TOTAL" type="number" min="0" step="1"
          placeholder="Unset" value="${b.totalBudget !== null ? b.totalBudget : ''}" />
      `;
      els.budgetsEditGrid.appendChild(totalField);

      for (const catObj of b.categories) {
        const div = document.createElement('div');
        div.className = 'field-group';
        div.innerHTML = `
          <label for="budget-limit-${catObj.category}">${catObj.category}</label>
          <input id="budget-limit-${catObj.category}" data-budget-cat="${catObj.category}" type="number" min="0" step="1"
            placeholder="Unset" value="${catObj.limit !== null ? catObj.limit : ''}" />
        `;
        els.budgetsEditGrid.appendChild(div);
      }
    } else {
      els.budgetsForm.classList.add('hidden');
    }

    const cards = [];
    cards.push({
      title: 'Total Monthly Budget',
      isTotal: true,
      iconHtml:
        '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="20" height="14" x="2" y="5" rx="2"/><line x1="2" x2="22" y1="10" y2="10"/></svg>',
      limit: b.totalBudget,
      spent: b.totalSpent,
      remaining: b.totalRemaining,
      usedPct: b.totalUsedPct,
      alert: b.totalAlert,
    });

    for (const c of b.categories) {
      if (c.limit !== null || c.spent > 0) {
        cards.push({
          title: c.category,
          isTotal: false,
          iconHtml: getCategoryIcon(c.category),
          limit: c.limit,
          spent: c.spent,
          remaining: c.remaining,
          usedPct: c.usedPct,
          alert: c.alert,
        });
      }
    }

    els.budgetsOverview.innerHTML = cards
      .map((card) => {
        const pillMap = {
          ok: ['Within Budget', 'budget-status-pill--ok', 'var(--teal-bar)'],
          warning: [`${card.usedPct}% · 80%+ Warning`, 'budget-status-pill--warning', 'var(--warn-bar)'],
          exceeded: [`${card.usedPct}% · Exceeded`, 'budget-status-pill--exceeded', 'var(--racing-red)'],
          unset: ['No Limit Set', 'budget-status-pill--unset', 'var(--glacier-500)'],
        };
        const [pillLabel, pillCls, barColor] = pillMap[card.alert] || pillMap.unset;
        const pctWidth = card.usedPct !== null ? Math.min(100, Math.max(0, card.usedPct)) : 0;

        return `
          <article class="budget-card${card.isTotal ? ' budget-card--total' : ''}">
            <div class="budget-card-top">
              <span class="budget-card-title">
                <span class="cat-icon">${card.iconHtml}</span>
                ${escapeHtml(card.title)}
              </span>
              <span class="budget-status-pill ${pillCls}">${pillLabel}</span>
            </div>
            <div class="budget-progress-track">
              <div class="budget-progress-fill" style="width:${pctWidth}%;background:${barColor}"></div>
            </div>
            <div class="budget-metrics">
              <span>Spent: <strong>${formatMoney(card.spent)}</strong></span>
              <span>${
                card.limit !== null
                  ? `Left: <strong>${formatMoney(card.remaining)}</strong> / ${formatCompactMoney(card.limit)}`
                  : 'Limit: <strong>—</strong>'
              }</span>
            </div>
          </article>
        `;
      })
      .join('');
  }

  function renderCategoryDonut() {
    const byCategory = state.summary.byCategory || [];
    const total = state.summary.total || 0;
    const t = getChartThemeTokens();

    els.categoryChartSubtitle.textContent = state.filters.month
      ? `Share for ${formatMonthLabel(state.filters.month)}`
      : 'Across all recorded months';

    if (byCategory.length === 0 || total <= 0) {
      els.categoryDonutBody.innerHTML =
        '<p class="chart-empty" style="grid-column: 1 / -1;">Add expenses to view category share.</p>';
      return;
    }

    const size = 180;
    const strokeWidth = 26;
    const radius = (size - strokeWidth) / 2;
    const circumference = 2 * Math.PI * radius;

    let offset = 0;
    const circles = byCategory
      .map((entry, idx) => {
        const fraction = entry.total / total;
        const dash = fraction * circumference;
        const shade = getCategoryChartColor(entry.category, idx);
        const el = `
          <circle cx="${size / 2}" cy="${size / 2}" r="${radius}" fill="transparent"
            stroke="${shade}" stroke-width="${strokeWidth}"
            stroke-dasharray="${dash} ${circumference - dash}"
            stroke-dashoffset="${-offset}">
            <title>${entry.category}: ${formatMoney(entry.total)} (${Math.round(fraction * 100)}%)</title>
          </circle>
        `;
        offset += dash;
        return el;
      })
      .join('');

    const legend = byCategory
      .map((entry, idx) => {
        const pct = Math.round((entry.total / total) * 100);
        const shade = getCategoryChartColor(entry.category, idx);
        return `
          <li class="legend-item">
            <div class="legend-row">
              <span class="legend-name">
                <span class="legend-swatch" style="background:${shade}"></span>
                <span class="cat-icon">${getCategoryIcon(entry.category)}</span>
                ${escapeHtml(entry.category)}
              </span>
              <span class="legend-amount">${formatMoney(entry.total)} (${pct}%)</span>
            </div>
            <div class="legend-bar-track">
              <div class="legend-bar-fill" style="width:${pct}%;background:${shade}"></div>
            </div>
          </li>
        `;
      })
      .join('');

    els.categoryDonutBody.innerHTML = `
      <div class="donut-wrap">
        <svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" style="transform: rotate(-90deg);">
          <circle cx="${size / 2}" cy="${size / 2}" r="${radius}" fill="transparent" stroke="${t.trackBg}" stroke-width="${strokeWidth}"></circle>
          ${circles}
        </svg>
        <div class="donut-center">
          <span>Total</span>
          <strong>${formatCompactMoney(total)}</strong>
        </div>
      </div>
      <ul class="legend-list">${legend}</ul>
    `;
  }

  function renderCategoryBarChart() {
    const byCategory = state.summary.byCategory || [];
    if (byCategory.length === 0) {
      els.categoryBarBody.innerHTML = '<p class="chart-empty">No category spending to chart yet.</p>';
      return;
    }

    const t = getChartThemeTokens();
    const maxVal = Math.max(...byCategory.map((c) => c.total), 1);
    const width = 520;
    const height = 220;
    const padLeft = 18;
    const padRight = 18;
    const padTop = 26;
    const padBottom = 40;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;
    const slotW = plotW / byCategory.length;
    const barW = Math.min(44, slotW * 0.58);

    const barsSvg = byCategory
      .map((item, idx) => {
        const barH = Math.max(4, (item.total / maxVal) * plotH);
        const x = padLeft + idx * slotW + (slotW - barW) / 2;
        const y = padTop + (plotH - barH);
        const shade = getCategoryChartColor(item.category, idx);
        const shortCat = item.category.length > 9 ? `${item.category.slice(0, 8)}…` : item.category;

        return `
          <g>
            <rect x="${x}" y="${y}" width="${barW}" height="${barH}" rx="6" fill="${shade}">
              <title>${item.category}: ${formatMoney(item.total)}</title>
            </rect>
            <text x="${x + barW / 2}" y="${y - 6}" text-anchor="middle" font-size="10" font-weight="700" fill="${t.textPrimary}">
              ${escapeHtml(formatCompactMoney(item.total))}
            </text>
            <text x="${x + barW / 2}" y="${height - 14}" text-anchor="middle" font-size="10.5" font-weight="600" fill="${t.textMuted}">
              ${escapeHtml(shortCat)}
            </text>
          </g>
        `;
      })
      .join('');

    els.categoryBarBody.innerHTML = `
      <svg viewBox="0 0 ${width} ${height}" width="100%" style="max-height:240px;">
        <line x1="${padLeft}" y1="${padTop + plotH}" x2="${width - padRight}" y2="${padTop + plotH}" stroke="${t.axisLine}" stroke-width="1" />
        ${barsSvg}
      </svg>
    `;
  }

  function renderDailyLineChart() {
    const trend = state.summary.dailyTrend || [];
    const trendMonth = state.summary.trendMonth || getCurrentMonthISO();
    els.dailyTrendSubtitle.textContent = `Daily spending trend for ${formatMonthLabel(trendMonth)}`;

    if (trend.length === 0) {
      els.dailyLineBody.innerHTML = `<p class="chart-empty">No expenses recorded in ${formatMonthLabel(trendMonth)}.</p>`;
      return;
    }

    const t = getChartThemeTokens();
    const width = 520;
    const height = 220;
    const padL = 44;
    const padR = 20;
    const padT = 22;
    const padB = 34;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;
    const maxVal = Math.max(...trend.map((d) => d.total), 1);

    const pts = trend.map((d, i) => {
      const x = trend.length === 1 ? padL + plotW / 2 : padL + (i / (trend.length - 1)) * plotW;
      const y = padT + plotH - (d.total / maxVal) * plotH;
      return { x, y, ...d };
    });

    const polyline = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const areaPath =
      pts.length > 1
        ? `M ${pts[0].x.toFixed(1)} ${padT + plotH} L ${pts
            .map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
            .join(' L ')} L ${pts[pts.length - 1].x.toFixed(1)} ${padT + plotH} Z`
        : '';

    const dots = pts
      .map((p) => {
        const dayNum = p.date.slice(-2);
        return `
          <g>
            <circle cx="${p.x}" cy="${p.y}" r="4.5" fill="${t.linePrimary}" stroke="${t.linePointStroke}" stroke-width="2">
              <title>${p.date}: ${formatMoney(p.total)} (${p.count} items)</title>
            </circle>
            <text x="${p.x}" y="${p.y - 9}" text-anchor="middle" font-size="9.5" font-weight="700" fill="${t.textPrimary}">
              ${escapeHtml(formatCompactMoney(p.total))}
            </text>
            <text x="${p.x}" y="${height - 12}" text-anchor="middle" font-size="10" fill="${t.textMuted}">
              ${dayNum}
            </text>
          </g>
        `;
      })
      .join('');

    els.dailyLineBody.innerHTML = `
      <svg viewBox="0 0 ${width} ${height}" width="100%" style="max-height:240px;">
        <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + plotH}" stroke="${t.gridLine}" />
        <line x1="${padL}" y1="${padT + plotH}" x2="${width - padR}" y2="${padT + plotH}" stroke="${t.axisLine}" />
        <text x="${padL - 6}" y="${padT + 8}" text-anchor="end" font-size="9.5" fill="${t.textMuted}">${escapeHtml(formatCompactMoney(maxVal))}</text>
        <text x="${padL - 6}" y="${padT + plotH}" text-anchor="end" font-size="9.5" fill="${t.textMuted}">0</text>
        ${areaPath ? `<path d="${areaPath}" fill="${t.lineArea}" />` : ''}
        ${pts.length > 1 ? `<polyline fill="none" stroke="${t.linePrimary}" stroke-width="2.5" points="${polyline}" />` : ''}
        ${dots}
      </svg>
    `;
  }

  function renderComparisonChart() {
    const comp = state.summary.monthComparison;
    if (!comp) {
      els.comparisonChartBody.innerHTML = '<p class="chart-empty">No comparison data yet.</p>';
      return;
    }

    const t = getChartThemeTokens();
    const curLabel = formatMonthLabel(comp.currentMonth);
    const prevLabel = formatMonthLabel(comp.previousMonth);
    els.comparisonSubtitle.textContent = `${curLabel} vs. ${prevLabel}`;

    const deltaSign = comp.delta > 0 ? '+' : '';
    const deltaPctText = comp.deltaPct !== null ? ` (${deltaSign}${comp.deltaPct}%)` : '';
    const cats = comp.byCategory || [];

    if (cats.length === 0 && comp.currentTotal === 0 && comp.previousTotal === 0) {
      els.comparisonChartBody.innerHTML = `<p class="chart-empty">No expenses in ${curLabel} or ${prevLabel}.</p>`;
      return;
    }

    const maxVal = Math.max(
      ...cats.map((c) => Math.max(c.current, c.previous)),
      1
    );

    const width = 520;
    const height = 195;
    const padL = 16;
    const padR = 16;
    const padT = 18;
    const padB = 34;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;
    const slotW = plotW / Math.max(cats.length, 1);
    const singleBarW = Math.min(18, slotW * 0.32);

    const groups = cats
      .map((c, idx) => {
        const cx = padL + idx * slotW + slotW / 2;
        const prevH = c.previous > 0 ? Math.max(3, (c.previous / maxVal) * plotH) : 0;
        const curH = c.current > 0 ? Math.max(3, (c.current / maxVal) * plotH) : 0;
        const shortCat = c.category.length > 8 ? `${c.category.slice(0, 7)}…` : c.category;

        return `
          <g>
            <rect x="${cx - singleBarW - 2}" y="${padT + plotH - prevH}" width="${singleBarW}" height="${prevH}" rx="4" fill="${t.prevMonthBar}">
              <title>${c.category} (${prevLabel}): ${formatMoney(c.previous)}</title>
            </rect>
            <rect x="${cx + 2}" y="${padT + plotH - curH}" width="${singleBarW}" height="${curH}" rx="4" fill="${t.curMonthBar}">
              <title>${c.category} (${curLabel}): ${formatMoney(c.current)}</title>
            </rect>
            <text x="${cx}" y="${height - 12}" text-anchor="middle" font-size="10" font-weight="600" fill="${t.textMuted}">
              ${escapeHtml(shortCat)}
            </text>
          </g>
        `;
      })
      .join('');

    els.comparisonChartBody.innerHTML = `
      <div class="comparison-header-stats">
        <span class="comparison-stat">${curLabel}: <strong>${formatMoney(comp.currentTotal)}</strong></span>
        <span class="comparison-stat">${prevLabel}: <strong>${formatMoney(comp.previousTotal)}</strong></span>
        <span class="comparison-stat">Change: <strong>${deltaSign}${formatMoney(comp.delta)}${deltaPctText}</strong></span>
      </div>
      <div class="comparison-legend">
        <span class="comparison-legend-item"><span class="legend-swatch" style="background:${t.prevMonthBar}"></span> ${prevLabel}</span>
        <span class="comparison-legend-item"><span class="legend-swatch" style="background:${t.curMonthBar}"></span> ${curLabel}</span>
      </div>
      <svg viewBox="0 0 ${width} ${height}" width="100%" style="max-height:200px;">
        <line x1="${padL}" y1="${padT + plotH}" x2="${width - padR}" y2="${padT + plotH}" stroke="${t.axisLine}" />
        ${groups}
      </svg>
    `;
  }

  function renderMonthlyChart() {
    const byMonth = state.summary.byMonth || [];
    if (byMonth.length === 0) {
      els.monthlyChartBody.innerHTML =
        '<p class="chart-empty">Monthly totals will appear here once expenses are logged.</p>';
      return;
    }

    const maxTotal = Math.max(...byMonth.map((m) => m.total), 1);
    const container = document.createElement('div');
    container.className = 'monthly-bars';

    for (const entry of byMonth) {
      const row = document.createElement('div');
      row.className = `monthly-bar-row${state.filters.month === entry.month ? ' active' : ''}`;
      row.title = `Click to filter ${formatMonthLabel(entry.month)}`;

      row.addEventListener('click', () => {
        const nextMonth = state.filters.month === entry.month ? '' : entry.month;
        state.filters.month = nextMonth;
        if (nextMonth) {
          state.budgetMonth = nextMonth;
        }
        refreshAllData().catch((e) => showToast(e.message, true));
      });

      const label = document.createElement('span');
      label.className = 'monthly-bar-label';
      label.textContent = formatMonthLabel(entry.month);

      const track = document.createElement('div');
      track.className = 'monthly-bar-track';

      const fill = document.createElement('div');
      fill.className = 'monthly-bar-fill';
      fill.style.width = `${Math.max(4, Math.round((entry.total / maxTotal) * 100))}%`;
      track.appendChild(fill);

      const val = document.createElement('span');
      val.className = 'monthly-bar-value';
      val.textContent = `${formatMoney(entry.total)} (${entry.count})`;

      row.appendChild(label);
      row.appendChild(track);
      row.appendChild(val);
      container.appendChild(row);
    }

    els.monthlyChartBody.innerHTML = '';
    els.monthlyChartBody.appendChild(container);
  }

  function renderPendingReceiptUI() {
    if (state.pendingReceipt.url) {
      els.receiptAttachedBar.classList.remove('hidden');
      els.receiptAttachedName.textContent =
        state.pendingReceipt.name || 'Attached receipt';
    } else {
      els.receiptAttachedBar.classList.add('hidden');
      els.receiptAttachedName.textContent = '';
    }
  }

  function renderAll() {
    renderThemeUI();
    renderAuthGate();
    renderCurrencyUI();
    renderBudgetAlertsBanner();
    renderKpis();
    renderFilters();
    renderExpenseList();
    renderBudgetsSection();
    renderCategoryDonut();
    renderCategoryBarChart();
    renderDailyLineChart();
    renderComparisonChart();
    renderMonthlyChart();
    renderPendingReceiptUI();
  }

  function resetFormToAddMode() {
    state.editingId = null;
    state.pendingReceipt = { url: '', name: '' };
    els.expenseIdInput.value = '';
    els.formHeading.textContent = 'Add Expense';
    els.formModeBadge.classList.add('hidden');
    els.submitBtn.textContent = 'Add Expense';
    els.cancelEditBtn.classList.add('hidden');
    els.nameInput.value = '';
    els.amountInput.value = '';
    els.categoryInput.value = 'Food';
    els.dateInput.value = getTodayISO();
    els.noteInput.value = '';
    els.noteCharCount.textContent = '0 / 200';
    els.receiptFileInput.value = '';
    els.receiptUploadStatus.classList.add('hidden');
    setFormError('');
    renderPendingReceiptUI();
    renderExpenseList();
  }

  function startEdit(item) {
    state.editingId = item.id;
    state.pendingDeleteId = null;
    state.pendingReceipt = {
      url: item.receipt_url || '',
      name: item.receipt_name || (item.receipt_url ? 'Uploaded receipt' : ''),
    };
    els.expenseIdInput.value = String(item.id);
    els.formHeading.textContent = 'Edit Expense';
    els.formModeBadge.classList.remove('hidden');
    els.submitBtn.textContent = 'Save Changes';
    els.cancelEditBtn.classList.remove('hidden');
    els.nameInput.value = item.name || '';
    els.amountInput.value = String(item.amount);
    els.categoryInput.value = item.category;
    els.dateInput.value = item.date;
    els.noteInput.value = item.note || '';
    els.noteCharCount.textContent = `${(item.note || '').length} / 200`;
    els.receiptFileInput.value = '';
    setFormError('');
    renderPendingReceiptUI();
    renderExpenseList();
    els.nameInput.focus();
  }

  function openReceiptModal(url, title) {
    els.modalTitle.textContent = `Receipt: ${title || 'Attachment'}`;
    els.modalOpenLink.href = url;
    const isPdf = url.toLowerCase().endsWith('.pdf');
    els.modalBody.innerHTML = isPdf
      ? `<iframe src="${escapeHtml(url)}" title="Receipt PDF"></iframe>`
      : `<img src="${escapeHtml(url)}" alt="Expense receipt" />`;
    els.receiptModal.classList.remove('hidden');
  }

  function closeReceiptModal() {
    els.receiptModal.classList.add('hidden');
    els.modalBody.innerHTML = '';
  }

  // Receipt upload handler
  els.receiptFileInput.addEventListener('change', async () => {
    const file = els.receiptFileInput.files[0];
    if (!file) return;

    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
    if (!allowed.includes(file.type)) {
      setFormError('Receipt must be JPG, PNG, WEBP, or PDF.');
      els.receiptFileInput.value = '';
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setFormError('Receipt file size cannot exceed 5 MB.');
      els.receiptFileInput.value = '';
      return;
    }

    setFormError('');
    els.receiptUploadStatus.textContent = 'Uploading receipt...';
    els.receiptUploadStatus.classList.remove('hidden');

    try {
      const uploaded = await apiFetch('/api/receipts', {
        method: 'POST',
        rawBody: true,
        headers: {
          'Content-Type': file.type,
          'X-File-Name': encodeURIComponent(file.name),
        },
        body: file,
      });

      state.pendingReceipt = {
        url: uploaded.receipt_url,
        name: uploaded.receipt_name || file.name,
      };
      renderPendingReceiptUI();
      showToast('Receipt uploaded.');
    } catch (err) {
      setFormError(err.message);
      els.receiptFileInput.value = '';
    } finally {
      els.receiptUploadStatus.classList.add('hidden');
    }
  });

  els.receiptPreviewBtn.addEventListener('click', () => {
    if (state.pendingReceipt.url) {
      openReceiptModal(state.pendingReceipt.url, state.pendingReceipt.name);
    }
  });

  els.receiptRemoveBtn.addEventListener('click', async () => {
    if (state.editingId) {
      try {
        await apiFetch(`/api/expenses/${state.editingId}/receipt`, {
          method: 'DELETE',
        });
        showToast('Receipt removed.');
        await refreshAllData();
      } catch (err) {
        showToast(err.message, true);
        return;
      }
    }
    state.pendingReceipt = { url: '', name: '' };
    els.receiptFileInput.value = '';
    renderPendingReceiptUI();
  });

  // Form submit (Add / Edit Expense)
  els.form.addEventListener('submit', async (event) => {
    event.preventDefault();
    setFormError('');

    const name = els.nameInput.value.trim();
    const amount = Number(els.amountInput.value);
    const category = els.categoryInput.value;
    const date = els.dateInput.value;
    const note = els.noteInput.value.trim();

    if (!name) {
      setFormError('Please enter an expense name.');
      els.nameInput.focus();
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setFormError('Please enter an amount greater than 0.');
      els.amountInput.focus();
      return;
    }
    if (!date) {
      setFormError('Please select a valid date.');
      els.dateInput.focus();
      return;
    }

    const payload = {
      name,
      amount,
      category,
      date,
      note,
      receipt_url: state.pendingReceipt.url,
      receipt_name: state.pendingReceipt.name,
    };

    els.submitBtn.disabled = true;

    try {
      if (state.editingId) {
        await apiFetch(`/api/expenses/${state.editingId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        showToast('Expense updated.');
      } else {
        await apiFetch('/api/expenses', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showToast('Expense added.');
      }
      resetFormToAddMode();
      await refreshAllData();
    } catch (err) {
      setFormError(err.message);
    } finally {
      els.submitBtn.disabled = false;
    }
  });

  async function handleDelete(id) {
    try {
      await apiFetch(`/api/expenses/${id}`, { method: 'DELETE' });
      state.pendingDeleteId = null;
      if (state.editingId === id) {
        resetFormToAddMode();
      }
      showToast('Expense deleted.');
      await refreshAllData();
    } catch (err) {
      showToast(err.message, true);
    }
  }

  // Auth event handlers
  els.tabLogin.addEventListener('click', () => setAuthMode('login'));
  els.tabSignup.addEventListener('click', () => setAuthMode('signup'));

  els.authForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    setAuthError('');

    const name = els.authName.value.trim();
    const email = els.authEmail.value.trim();
    const password = els.authPassword.value;

    const endpoint =
      state.authMode === 'signup' ? '/api/auth/signup' : '/api/auth/login';
    const body =
      state.authMode === 'signup' ? { name, email, password } : { email, password };

    els.authSubmitBtn.disabled = true;
    try {
      const res = await apiFetch(endpoint, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      state.user = res.user;
      els.authPassword.value = '';
      renderAuthGate();
      await refreshAllData();
      showToast(`Welcome, ${state.user.name}!`);
    } catch (err) {
      setAuthError(err.message);
    } finally {
      els.authSubmitBtn.disabled = false;
    }
  });

  els.demoLoginBtn.addEventListener('click', async () => {
    setAuthError('');
    els.demoLoginBtn.disabled = true;
    try {
      const res = await apiFetch('/api/auth/demo', { method: 'POST' });
      state.user = res.user;
      renderAuthGate();
      await refreshAllData();
      showToast('Signed in to Demo Account.');
    } catch (err) {
      setAuthError(err.message);
    } finally {
      els.demoLoginBtn.disabled = false;
    }
  });

  els.googleAuthBtn.addEventListener('click', () => {
    if (!state.googleOAuthEnabled) {
      setAuthError(
        'Google OAuth requires GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET env vars on the server. Use Email/Password or Demo Account below.'
      );
      return;
    }
    window.location.href = '/api/auth/google';
  });

  els.logoutBtn.addEventListener('click', async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } finally {
      state.user = null;
      resetFormToAddMode();
      renderAuthGate();
      showToast('Logged out.');
    }
  });

  // Budgets handlers
  els.budgetMonthInput.addEventListener('change', () => {
    if (els.budgetMonthInput.value) {
      state.budgetMonth = els.budgetMonthInput.value;
      refreshAllData().catch((e) => showToast(e.message, true));
    }
  });

  els.toggleEditBudgetsBtn.addEventListener('click', () => {
    state.editingBudgets = !state.editingBudgets;
    renderBudgetsSection();
  });

  els.cancelBudgetsBtn.addEventListener('click', () => {
    state.editingBudgets = false;
    renderBudgetsSection();
  });

  els.budgetsForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const inputs = els.budgetsEditGrid.querySelectorAll('input[data-budget-cat]');
    let totalBudget = null;
    const categoryLimits = {};

    inputs.forEach((inp) => {
      const cat = inp.dataset.budgetCat;
      const val = inp.value.trim() === '' ? null : Number(inp.value);
      if (cat === 'TOTAL') {
        totalBudget = val;
      } else {
        categoryLimits[cat] = val;
      }
    });

    try {
      await apiFetch('/api/budgets', {
        method: 'PUT',
        body: JSON.stringify({
          month: state.budgetMonth,
          totalBudget,
          categoryLimits,
        }),
      });
      state.editingBudgets = false;
      showToast(`Budgets saved for ${formatMonthLabel(state.budgetMonth)}.`);
      await refreshAllData();
    } catch (err) {
      showToast(err.message, true);
    }
  });

  els.copyPrevBudgetBtn.addEventListener('click', async () => {
    try {
      await apiFetch('/api/budgets/copy-previous', {
        method: 'POST',
        body: JSON.stringify({ month: state.budgetMonth }),
      });
      showToast('Copied budget limits from previous month.');
      await refreshAllData();
    } catch (err) {
      showToast(err.message, true);
    }
  });

  // Miscellaneous UI listeners
  els.cancelEditBtn.addEventListener('click', resetFormToAddMode);
  els.noteInput.addEventListener('input', () => {
    els.noteCharCount.textContent = `${els.noteInput.value.length} / 200`;
  });

  if (els.themeToggleBtn) {
    els.themeToggleBtn.addEventListener('click', () => {
      state.theme = state.theme === 'dark' ? 'light' : 'dark';
      localStorage.setItem('expense_theme', state.theme);
      renderThemeUI();
      if (state.user) {
        renderCategoryDonut();
        renderCategoryBarChart();
        renderDailyLineChart();
        renderComparisonChart();
      }
    });
  }

  els.monthFilter.addEventListener('change', () => {
    state.filters.month = els.monthFilter.value;
    if (state.filters.month) {
      state.budgetMonth = state.filters.month;
    }
    refreshAllData().catch((e) => showToast(e.message, true));
  });

  let searchTimer = null;
  els.searchInput.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.filters.search = els.searchInput.value;
      refreshAllData().catch((e) => showToast(e.message, true));
    }, 180);
  });

  els.clearFiltersBtn.addEventListener('click', () => {
    state.filters.category = 'All';
    state.filters.month = '';
    state.filters.search = '';
    els.searchInput.value = '';
    refreshAllData().catch((e) => showToast(e.message, true));
  });

  function sanitizeCsvCell(val) {
    const str = String(val ?? '');
    const safe = /^[=+\-@]/.test(str) ? `'${str}` : str;
    return `"${safe.replace(/"/g, '""')}"`;
  }

  function exportFilteredCsv() {
    if (!state.expenses || state.expenses.length === 0) {
      showToast('No expenses to export for the current filter.', true);
      return;
    }
    const headers = ['Date', 'Expense Name', 'Category', 'Amount', 'Currency', 'Note', 'Receipt URL'];
    const rows = state.expenses.map((item) =>
      [
        item.date,
        item.name || item.category,
        item.category,
        Number(item.amount).toFixed(2),
        state.currency,
        item.note || '',
        item.receipt_url || '',
      ]
        .map(sanitizeCsvCell)
        .join(',')
    );
    const csv = '\uFEFF' + [headers.join(','), ...rows].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `expenses-${state.filters.month || getTodayISO()}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast(`Exported ${state.expenses.length} expenses to CSV.`);
  }

  if (els.exportCsvBtn) {
    els.exportCsvBtn.addEventListener('click', exportFilteredCsv);
  }

  els.currencySelect.addEventListener('change', () => {
    state.currency = els.currencySelect.value;
    localStorage.setItem('expense_currency', state.currency);
    renderAll();
  });

  els.modalCloseBtn.addEventListener('click', closeReceiptModal);
  els.receiptModal.addEventListener('click', (e) => {
    if (e.target === els.receiptModal) {
      closeReceiptModal();
    }
  });

  // Boot
  els.dateInput.value = getTodayISO();
  renderThemeUI();
  renderCurrencyUI();

  (async function init() {
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const authError = urlParams.get('authError');
      if (authError) {
        setAuthError(authError);
        urlParams.delete('authError');
        const nextUrl =
          window.location.pathname +
          (urlParams.toString() ? `?${urlParams.toString()}` : '');
        window.history.replaceState({}, '', nextUrl);
      }

      const me = await apiFetch('/api/auth/me');
      state.user = me.user;
      state.googleOAuthEnabled = Boolean(me.googleOAuthEnabled);
      if (els.demoLoginBtn) {
        els.demoLoginBtn.classList.toggle('hidden', me.demoEnabled === false);
      }
      renderAuthGate();
      if (state.user) {
        await refreshAllData();
      }
    } catch (err) {
      showToast(`Initialization failed: ${err.message}`, true);
    }
  })();
})();
