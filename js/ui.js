/**
 * XYNRA SYSTEM - UI Components
 * Reusable UI components and helpers
 */

export class UI {
    constructor(state, notification, modal) {
        this.state = state;
        this.notification = notification;
        this.modal = modal;
        this.components = new Map();
        this.activeToasts = [];
        this.maxToasts = 3;
    }

    async init(app) {
        this.app = app;
    }

    initComponents(container = document) {
        // Initialize tooltips
        this.initTooltips(container);

        // Initialize dropdowns
        this.initDropdowns(container);

        // Initialize tabs
        this.initTabs(container);

        // Initialize accordions
        this.initAccordions(container);

        // Initialize quantity inputs
        this.initQuantityInputs(container);

        // Initialize date pickers
        this.initDatePickers(container);

        // Initialize select2-like selects
        this.initSelects(container);

        // Initialize file uploads
        this.initFileUploads(container);

        // Initialize auto-resize textareas
        this.initAutoResizeTextareas(container);
    }

    // ===== Toast Notifications =====
    // Small, non-blocking and self-dismissing. At most 3 toasts are visible at
    // once, identical tags are de-duplicated, and every toast can be closed
    // manually. No ordinary notification ever opens a modal.
    showToast(type, title, message, duration = 5000, options = {}) {
        const container = document.getElementById('toast-container');
        if (!container) return null;

        if (duration === undefined || duration === null) duration = 5000;
        if (duration <= 0) duration = 0;

        const opts = options && typeof options === 'object' ? options : {};
        const action = typeof opts.action === 'function'
            ? { label: opts.actionLabel || 'Lihat', onClick: opts.action }
            : (opts.action && typeof opts.action === 'object' && typeof opts.action.onClick === 'function' ? opts.action : null);

        const key = opts.tag || opts.key || null;
        if (key) {
            // Replace an existing toast with the same tag instead of stacking duplicates.
            const duplicate = this.activeToasts.find(entry => entry.key === key && entry.el?.isConnected);
            if (duplicate) this.removeToastImmediate(duplicate.el);
        }

        // Keep the queue short: evict the oldest toast before adding a fourth.
        const live = [...container.querySelectorAll('.toast:not(.removing)')];
        while (live.length >= this.maxToasts) {
            const oldest = live.shift();
            if (oldest) this.removeToastImmediate(oldest);
        }

        const toast = document.createElement('div');
        toast.className = `toast ${type}${duration === 0 ? ' persistent' : ''}`;
        if (key) toast.dataset.tag = key;
        if (duration > 0) toast.style.setProperty('--toast-duration', `${duration}ms`);

        const icons = {
            success: '<svg viewBox="0 0 24 24" width="24" height="24"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>',
            error: '<svg viewBox="0 0 24 24" width="24" height="24"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>',
            warning: '<svg viewBox="0 0 24 24" width="24" height="24"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
            info: '<svg viewBox="0 0 24 24" width="24" height="24"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>'
        };

        toast.innerHTML = `
            <div class="toast-icon" aria-hidden="true">${icons[type] || icons.info}</div>
            <div class="toast-content">
                <div class="toast-title">${this.escapeHtml(title)}</div>
                ${message ? `<div class="toast-message">${this.escapeHtml(message)}</div>` : ''}
                ${action ? `<button type="button" class="toast-action">${this.escapeHtml(action.label || 'Lihat')}</button>` : ''}
            </div>
            <button type="button" class="toast-close" aria-label="Tutup notifikasi">
                <svg viewBox="0 0 24 24" width="16" height="16"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
            ${duration > 0 ? '<div class="toast-progress"></div>' : ''}
        `;

        const closeBtn = toast.querySelector('.toast-close');
        closeBtn?.addEventListener('click', (e) => {
            e.stopPropagation();
            this.removeToast(toast);
        });

        const actionBtn = toast.querySelector('.toast-action');
        if (actionBtn && action) {
            actionBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.removeToast(toast);
                try {
                    const result = action.onClick();
                    if (result && typeof result.catch === 'function') {
                        result.catch(err => console.warn('Toast action failed:', err));
                    }
                } catch (err) {
                    console.warn('Toast action failed:', err);
                }
            });
        }

        container.appendChild(toast);
        const entry = { el: toast, key, timer: null };
        this.activeToasts.push(entry);

        // Auto remove (duration <= 0 means persistent until manually closed).
        if (duration > 0) {
            entry.timer = setTimeout(() => this.removeToast(toast), duration);
        }

        // Pause the timer while the user is reading/hovering the toast.
        toast.addEventListener('mouseenter', () => {
            if (entry.timer) {
                clearTimeout(entry.timer);
                entry.timer = null;
            }
        });
        toast.addEventListener('mouseleave', () => {
            if (duration > 0 && !entry.timer && !toast._removed) {
                const remaining = key ? 2500 : 2500;
                entry.timer = setTimeout(() => this.removeToast(toast), remaining);
            }
        });

        return toast;
    }

    removeToastImmediate(toast) {
        if (!toast) return;
        const entry = this.activeToasts.find(item => item.el === toast);
        if (entry?.timer) clearTimeout(entry.timer);
        toast._removed = true;
        this.activeToasts = this.activeToasts.filter(item => item.el !== toast);
        toast.remove();
    }

    removeToast(toast) {
        if (!toast || toast._removed) return;
        toast._removed = true;
        const entry = this.activeToasts.find(item => item.el === toast);
        if (entry?.timer) clearTimeout(entry.timer);
        this.activeToasts = this.activeToasts.filter(item => item.el !== toast);
        toast.classList.add('removing');
        setTimeout(() => toast.remove(), 260);
    }

    success(title, message, duration) {
        return this.showToast('success', title, message, duration);
    }

    error(title, message, duration) {
        return this.showToast('error', title, message, duration);
    }

    warning(title, message, duration) {
        return this.showToast('warning', title, message, duration);
    }

    info(title, message, duration) {
        return this.showToast('info', title, message, duration);
    }

    // ===== Modal =====
    showModal(options) {
        return this.modal.show(options);
    }

    closeModal() {
        return this.modal.close();
    }

    // ===== Confirmation Dialog =====
    confirm(options) {
        return new Promise((resolve) => {
            this.modal.show({
                title: options.title || 'Konfirmasi',
                content: `
                    <p style="margin-bottom: var(--space-4); color: var(--color-text-secondary);">${this.escapeHtml(options.message)}</p>
                    ${options.input ? `
                        <div class="form-group">
                            <input type="${options.input.type || 'text'}" id="confirm-input" class="form-input" placeholder="${this.escapeHtml(options.input.placeholder || '')}" value="${this.escapeHtml(options.input.value || '')}">
                        </div>
                    ` : ''}
                `,
                footer: `
                    <button class="btn btn-secondary" data-result="cancel">${options.cancelText || 'Batal'}</button>
                    <button class="btn btn-${options.danger ? 'danger' : 'primary'}" data-result="confirm">${options.confirmText || 'Ya'}</button>
                `,
                onClose: (result) => {
                    const input = document.getElementById('confirm-input');
                    resolve({
                        confirmed: result === 'confirm',
                        value: input?.value
                    });
                }
            });
        });
    }

    // ===== Prompt Dialog =====
    prompt(options) {
        return new Promise((resolve) => {
            this.modal.show({
                title: options.title || 'Input',
                content: `
                    <p style="margin-bottom: var(--space-4); color: var(--color-text-secondary);">${this.escapeHtml(options.message)}</p>
                    <div class="form-group">
                        <input type="${options.type || 'text'}" id="prompt-input" class="form-input" placeholder="${this.escapeHtml(options.placeholder || '')}" value="${this.escapeHtml(options.value || '')}" ${options.required ? 'required' : ''}>
                    </div>
                `,
                footer: `
                    <button class="btn btn-secondary" data-result="cancel">${options.cancelText || 'Batal'}</button>
                    <button class="btn btn-primary" data-result="confirm">${options.confirmText || 'OK'}</button>
                `,
                onClose: (result) => {
                    const input = document.getElementById('prompt-input');
                    resolve(result === 'confirm' ? input?.value : null);
                }
            });
        });
    }

    // ===== Loading Overlay =====
    showLoading(message = 'Memuat...') {
        const overlay = document.createElement('div');
        overlay.className = 'loading-overlay';
        overlay.innerHTML = `
            <div class="loading-spinner-large"></div>
            <p style="margin-top: var(--space-4); color: var(--color-text-secondary);">${this.escapeHtml(message)}</p>
        `;
        document.body.appendChild(overlay);
        return () => overlay.remove();
    }

    // ===== Form Helpers =====
    createFormField(config) {
        const { type = 'text', name, label, required, placeholder, value, options, help, error } = config;

        const wrapper = document.createElement('div');
        wrapper.className = 'form-group';

        let inputHtml = '';
        switch (type) {
            case 'textarea':
                inputHtml = `<textarea class="form-textarea" name="${name}" placeholder="${this.escapeHtml(placeholder || '')}" ${required ? 'required' : ''}>${this.escapeHtml(value || '')}</textarea>`;
                break;
            case 'select':
                inputHtml = `
                    <select class="form-select" name="${name}" ${required ? 'required' : ''}>
                        ${options?.map(o => `<option value="${this.escapeHtml(o.value)}" ${o.value === value ? 'selected' : ''}>${this.escapeHtml(o.label)}</option>`).join('') || ''}
                    </select>
                `;
                break;
            case 'checkbox':
                inputHtml = `
                    <label class="form-check">
                        <input type="checkbox" class="form-check-input" name="${name}" ${value ? 'checked' : ''} ${required ? 'required' : ''}>
                        <span class="form-check-label">${this.escapeHtml(label)}</span>
                    </label>
                `;
                break;
            case 'switch':
                inputHtml = `
                    <label class="form-switch">
                        <input type="checkbox" class="form-switch-input" name="${name}" ${value ? 'checked' : ''}>
                        <span class="form-switch-label">${this.escapeHtml(label)}</span>
                    </label>
                `;
                break;
            default:
                inputHtml = `
                    <input type="${type}" class="form-input" name="${name}" placeholder="${this.escapeHtml(placeholder || '')}" value="${this.escapeHtml(value || '')}" ${required ? 'required' : ''}>
                `;
        }

        wrapper.innerHTML = `
            ${type !== 'checkbox' && type !== 'switch' && label ? `<label class="form-label" for="${name}">${this.escapeHtml(label)}${required ? ' <span class="required">*</span>' : ''}</label>` : ''}
            ${inputHtml}
            ${help ? `<p class="form-hint">${this.escapeHtml(help)}</p>` : ''}
            ${error ? `<p class="form-error">${this.escapeHtml(error)}</p>` : ''}
        `;

        return wrapper;
    }

    serializeForm(form) {
        const formData = new FormData(form);
        const data = {};
        for (const [key, value] of formData) {
            if (data[key]) {
                if (!Array.isArray(data[key])) data[key] = [data[key]];
                data[key].push(value);
            } else {
                data[key] = value;
            }
        }
        return data;
    }

    populateForm(form, data) {
        for (const [key, value] of Object.entries(data)) {
            const field = form.querySelector(`[name="${key}"]`);
            if (!field) continue;

            if (field.type === 'checkbox') {
                field.checked = Boolean(value);
            } else if (field.type === 'radio') {
                const radio = form.querySelector(`[name="${key}"][value="${value}"]`);
                if (radio) radio.checked = true;
            } else if (field.tagName === 'SELECT') {
                field.value = value;
            } else {
                field.value = value;
            }
        }
    }

    validateForm(form) {
        const errors = [];
        const requiredFields = form.querySelectorAll('[required]');

        for (const field of requiredFields) {
            if (!field.value.trim()) {
                errors.push({
                    field: field.name,
                    message: `${field.labels[0]?.textContent?.replace('*', '') || 'Field'} wajib diisi`
                });
                this.showFieldError(field, 'Field ini wajib diisi');
            } else {
                this.clearFieldError(field);
            }
        }

        // Custom validation
        const customValidators = form.querySelectorAll('[data-validate]');
        for (const field of customValidators) {
            const validator = field.dataset.validate;
            if (validator === 'email' && field.value && !this.isValidEmail(field.value)) {
                errors.push({ field: field.name, message: 'Format email tidak valid' });
                this.showFieldError(field, 'Format email tidak valid');
            } else if (validator === 'number' && field.value && isNaN(field.value)) {
                errors.push({ field: field.name, message: 'Harus berupa angka' });
                this.showFieldError(field, 'Harus berupa angka');
            } else if (validator === 'min' && field.value && parseFloat(field.value) < parseFloat(field.dataset.min)) {
                errors.push({ field: field.name, message: `Minimal ${field.dataset.min}` });
                this.showFieldError(field, `Minimal ${field.dataset.min}`);
            }
        }

        return { valid: errors.length === 0, errors };
    }

    showFieldError(field, message) {
        field.classList.add('error');
        let errorEl = field.parentNode.querySelector('.form-error');
        if (!errorEl) {
            errorEl = document.createElement('p');
            errorEl.className = 'form-error';
            field.parentNode.appendChild(errorEl);
        }
        errorEl.textContent = message;
    }

    clearFieldError(field) {
        field.classList.remove('error');
        const errorEl = field.parentNode.querySelector('.form-error');
        if (errorEl) errorEl.remove();
    }

    isValidEmail(email) {
        return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    }

    // ===== Table Helpers =====
    createTable(config) {
        const { columns, data, keyField = 'id', actions, sortable = true, selectable = false, emptyMessage = 'Tidak ada data' } = config;

        const table = document.createElement('div');
        table.className = 'table-container';

        const thead = columns.map(col => `
            <th style="${col.width ? `width: ${col.width};` : ''}" data-sort="${col.field}">
                ${col.label}
                ${sortable && col.sortable !== false ? '<svg class="sort-icon" viewBox="0 0 24 24" width="14" height="14"><polyline points="6 9 12 15 18 9"/></svg>' : ''}
            </th>
        `).join('');

        const tbody = data.map(row => {
            const cells = columns.map(col => {
                let value = this.getNestedValue(row, col.field);
                if (col.render) value = col.render(value, row);
                return `<td>${this.escapeHtml(String(value ?? ''))}</td>`;
            }).join('');

            const actionHtml = actions ? `
                <td class="actions-cell">
                    ${actions.map(action => `
                        <button class="table-action-btn ${action.class || ''}" data-action="${action.name}" data-id="${row[keyField]}" title="${action.title || action.name}">
                            ${action.icon || ''}
                        </button>
                    `).join('')}
                </td>
            ` : '';

            const selectHtml = selectable ? `
                <td style="width: 40px;">
                    <input type="checkbox" class="form-check-input row-checkbox" value="${row[keyField]}">
                </td>
            ` : '';

            return `<tr data-id="${row[keyField]}">${selectHtml}${cells}${actionHtml}</tr>`;
        }).join('') || `<tr><td colspan="${columns.length + (actions ? 1 : 0) + (selectable ? 1 : 0)}" class="text-center" style="padding: var(--space-8); color: var(--color-text-tertiary);">${this.escapeHtml(emptyMessage)}</td></tr>`;

        table.innerHTML = `
            <table class="table">
                <thead><tr>${selectable ? '<th style="width: 40px;"><input type="checkbox" class="form-check-input" id="select-all"></th>' : ''}${thead}${actions ? '<th style="width: 80px;">Aksi</th>' : ''}</tr></thead>
                <tbody>${tbody}</tbody>
            </table>
        `;

        // Add event listeners
        if (sortable) {
            table.querySelectorAll('th[data-sort]').forEach(th => {
                th.style.cursor = 'pointer';
                th.addEventListener('click', () => this.handleTableSort(table, th.dataset.sort));
            });
        }

        if (selectable) {
            const selectAll = table.querySelector('#select-all');
            const checkboxes = table.querySelectorAll('.row-checkbox');
            selectAll.addEventListener('change', () => {
                checkboxes.forEach(cb => cb.checked = selectAll.checked);
            });
        }

        if (actions) {
            table.querySelectorAll('.table-action-btn').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const action = btn.dataset.action;
                    const id = btn.dataset.id;
                    const actionConfig = actions.find(a => a.name === action);
                    if (actionConfig?.handler) actionConfig.handler(id, btn);
                });
            });
        }

        return table;
    }

    handleTableSort(table, field) {
        const th = table.querySelector(`th[data-sort="${field}"]`);
        const currentDir = th.dataset.sortDir || 'asc';
        const newDir = currentDir === 'asc' ? 'desc' : 'asc';

        // Update sort indicators
        table.querySelectorAll('th[data-sort]').forEach(t => {
            t.dataset.sortDir = '';
            const icon = t.querySelector('.sort-icon');
            if (icon) icon.style.transform = 'rotate(0deg)';
        });
        th.dataset.sortDir = newDir;
        const icon = th.querySelector('.sort-icon');
        if (icon) icon.style.transform = newDir === 'asc' ? 'rotate(0deg)' : 'rotate(180deg)';

        // Sort rows
        const tbody = table.querySelector('tbody');
        const rows = Array.from(tbody.querySelectorAll('tr'));
        rows.sort((a, b) => {
            const aVal = a.querySelector(`td:nth-child(${Array.from(th.parentNode.children).indexOf(th) + 1})`)?.textContent || '';
            const bVal = b.querySelector(`td:nth-child(${Array.from(th.parentNode.children).indexOf(th) + 1})`)?.textContent || '';
            return newDir === 'asc' ? aVal.localeCompare(bVal, undefined, { numeric: true }) : bVal.localeCompare(aVal, undefined, { numeric: true });
        });
        rows.forEach(row => tbody.appendChild(row));
    }

    getNestedValue(obj, path) {
        return path.split('.').reduce((o, k) => (o || {})[k], obj);
    }

    // ===== Pagination =====
    createPagination(config) {
        const { currentPage, totalPages, onPageChange, showFirstLast = true, showPrevNext = true, maxPages = 5 } = config;

        const pagination = document.createElement('nav');
        pagination.className = 'pagination';
        pagination.setAttribute('aria-label', 'Navigasi halaman');

        let html = '';

        if (showFirstLast) {
            html += `<button class="pagination-btn" data-page="1" ${currentPage === 1 ? 'disabled' : ''} title="Halaman pertama"><svg viewBox="0 0 24 24"><polyline points="17 18 11 12 17 6"/></svg></button>`;
        }

        if (showPrevNext) {
            html += `<button class="pagination-btn" data-page="${currentPage - 1}" ${currentPage === 1 ? 'disabled' : ''} title="Halaman sebelumnya"><svg viewBox="0 0 24 24"><polyline points="15 18 9 12 15 6"/></svg></button>`;
        }

        let start = Math.max(1, currentPage - Math.floor(maxPages / 2));
        let end = Math.min(totalPages, start + maxPages - 1);

        if (end - start + 1 < maxPages) {
            start = Math.max(1, end - maxPages + 1);
        }

        if (start > 1) {
            html += `<button class="pagination-btn" data-page="1">1</button>`;
            if (start > 2) html += `<span class="pagination-ellipsis">...</span>`;
        }

        for (let i = start; i <= end; i++) {
            html += `<button class="pagination-btn ${i === currentPage ? 'active' : ''}" data-page="${i}">${i}</button>`;
        }

        if (end < totalPages) {
            if (end < totalPages - 1) html += `<span class="pagination-ellipsis">...</span>`;
            html += `<button class="pagination-btn" data-page="${totalPages}">${totalPages}</button>`;
        }

        if (showPrevNext) {
            html += `<button class="pagination-btn" data-page="${currentPage + 1}" ${currentPage === totalPages ? 'disabled' : ''} title="Halaman selanjutnya"><svg viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg></button>`;
        }

        if (showFirstLast) {
            html += `<button class="pagination-btn" data-page="${totalPages}" ${currentPage === totalPages ? 'disabled' : ''} title="Halaman terakhir"><svg viewBox="0 0 24 24"><polyline points="7 18 13 12 7 6"/></svg></button>`;
        }

        pagination.innerHTML = html;

        pagination.querySelectorAll('.pagination-btn[data-page]').forEach(btn => {
            btn.addEventListener('click', () => {
                const page = parseInt(btn.dataset.page);
                if (page !== currentPage && !btn.disabled) {
                    onPageChange(page);
                }
            });
        });

        return pagination;
    }

    // ===== Component Initializers =====
    initTooltips(container) {
        container.querySelectorAll('[data-tooltip]').forEach(el => {
            if (el.dataset.tooltipInitialized) return;
            el.dataset.tooltipInitialized = 'true';
        });
    }

    initDropdowns(container) {
        container.querySelectorAll('.dropdown').forEach(dropdown => {
            if (dropdown.dataset.uiInitialized) return;
            dropdown.dataset.uiInitialized = 'true';

            const trigger = dropdown.querySelector('[data-dropdown-trigger]');
            const menu = dropdown.querySelector('.dropdown-menu');

            if (trigger && menu) {
                trigger.addEventListener('click', (e) => {
                    e.stopPropagation();
                    document.querySelectorAll('.dropdown-menu.open').forEach(m => {
                        if (m !== menu) m.classList.remove('open');
                    });
                    menu.classList.toggle('open');
                });
            }
        });

        // Close dropdowns on outside click
        document.addEventListener('click', () => {
            document.querySelectorAll('.dropdown-menu.open').forEach(m => m.classList.remove('open'));
        });
    }

    initTabs(container) {
        container.querySelectorAll('.tabs').forEach(tabs => {
            if (tabs.dataset.uiInitialized) return;
            tabs.dataset.uiInitialized = 'true';

            tabs.querySelectorAll('.tab').forEach(tab => {
                tab.addEventListener('click', () => {
                    const target = tab.dataset.tab;
                    tabs.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
                    tabs.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
                    tab.classList.add('active');
                    const panel = tabs.querySelector(`.tab-panel[data-tab="${target}"]`);
                    if (panel) panel.classList.add('active');
                });
            });
        });
    }

    initAccordions(container) {
        container.querySelectorAll('.accordion').forEach(accordion => {
            if (accordion.dataset.uiInitialized) return;
            accordion.dataset.uiInitialized = 'true';

            accordion.querySelectorAll('.accordion-header').forEach(header => {
                header.addEventListener('click', () => {
                    const item = header.closest('.accordion-item');
                    const isOpen = item.classList.contains('open');

                    // Close all if not multi-open
                    if (!accordion.dataset.multiOpen) {
                        accordion.querySelectorAll('.accordion-item').forEach(i => i.classList.remove('open'));
                    }

                    if (!isOpen) {
                        item.classList.add('open');
                    }
                });
            });
        });
    }

    initQuantityInputs(container) {
        container.querySelectorAll('.qty-input-wrapper').forEach(wrapper => {
            if (wrapper.dataset.uiInitialized) return;
            wrapper.dataset.uiInitialized = 'true';

            const input = wrapper.querySelector('input');
            const minusBtn = wrapper.querySelector('[data-qty-minus]');
            const plusBtn = wrapper.querySelector('[data-qty-plus]');
            const min = parseInt(input.min) || 0;
            const max = parseInt(input.max) || Infinity;

            const update = () => {
                const val = parseInt(input.value) || 0;
                minusBtn.disabled = val <= min;
                plusBtn.disabled = val >= max;
            };

            minusBtn.addEventListener('click', () => {
                const val = Math.max(min, (parseInt(input.value) || 0) - 1);
                input.value = val;
                input.dispatchEvent(new Event('change'));
                update();
            });

            plusBtn.addEventListener('click', () => {
                const val = Math.min(max, (parseInt(input.value) || 0) + 1);
                input.value = val;
                input.dispatchEvent(new Event('change'));
                update();
            });

            input.addEventListener('change', update);
            update();
        });
    }

    initDatePickers(container) {
        container.querySelectorAll('.date-picker').forEach(input => {
            if (input.dataset.uiInitialized) return;
            input.dataset.uiInitialized = 'true';
            input.type = 'date';
        });

        container.querySelectorAll('.datetime-picker').forEach(input => {
            if (input.dataset.uiInitialized) return;
            input.dataset.uiInitialized = 'true';
            input.type = 'datetime-local';
        });

        container.querySelectorAll('.month-picker').forEach(input => {
            if (input.dataset.uiInitialized) return;
            input.dataset.uiInitialized = 'true';
            input.type = 'month';
        });
    }

    initSelects(container) {
        container.querySelectorAll('.select-search').forEach(select => {
            if (select.dataset.uiInitialized) return;
            select.dataset.uiInitialized = 'true';
            // Could enhance with searchable select library
        });
    }

    initFileUploads(container) {
        container.querySelectorAll('.file-upload').forEach(upload => {
            if (upload.dataset.uiInitialized) return;
            upload.dataset.uiInitialized = 'true';

            const input = upload.querySelector('input[type="file"]');
            const preview = upload.querySelector('.file-preview');
            const label = upload.querySelector('.file-upload-label');

            if (input && label) {
                input.addEventListener('change', () => {
                    const file = input.files[0];
                    if (file) {
                        label.textContent = file.name;
                        if (preview && file.type.startsWith('image/')) {
                            const reader = new FileReader();
                            reader.onload = (e) => {
                                preview.innerHTML = `<img src="${e.target.result}" alt="Preview">`;
                            };
                            reader.readAsDataURL(file);
                        }
                    }
                });
            }
        });
    }

    initAutoResizeTextareas(container) {
        container.querySelectorAll('textarea[auto-resize]').forEach(textarea => {
            if (textarea.dataset.uiInitialized) return;
            textarea.dataset.uiInitialized = 'true';

            const resize = () => {
                textarea.style.height = 'auto';
                textarea.style.height = textarea.scrollHeight + 'px';
            };

            textarea.addEventListener('input', resize);
            resize();
        });
    }

    // ===== Utility =====
    escapeHtml(text) {
        if (text === null || text === undefined) return '';
        const div = document.createElement('div');
        div.textContent = String(text);
        return div.innerHTML;
    }

    formatCurrency(amount, currency = 'IDR', locale = 'id-ID') {
        return new Intl.NumberFormat(locale, {
            style: 'currency',
            currency: currency,
            minimumFractionDigits: 0,
            maximumFractionDigits: 0
        }).format(amount);
    }

    formatNumber(number, locale = 'id-ID') {
        return new Intl.NumberFormat(locale).format(number);
    }

    formatDate(date, options = {}) {
        const defaultOptions = {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            ...options
        };
        return new Intl.DateTimeFormat('id-ID', defaultOptions).format(new Date(date));
    }

    formatDateTime(date, options = {}) {
        const defaultOptions = {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            ...options
        };
        return new Intl.DateTimeFormat('id-ID', defaultOptions).format(new Date(date));
    }

    formatRelativeTime(date) {
        const now = new Date();
        const then = new Date(date);
        const diff = now - then;

        const seconds = Math.floor(diff / 1000);
        const minutes = Math.floor(seconds / 60);
        const hours = Math.floor(minutes / 60);
        const days = Math.floor(hours / 24);

        if (seconds < 60) return 'Baru saja';
        if (minutes < 60) return `${minutes} menit lalu`;
        if (hours < 24) return `${hours} jam lalu`;
        if (days < 7) return `${days} hari lalu`;
        return this.formatDate(date);
    }

    truncate(text, length = 50) {
        if (!text || text.length <= length) return text;
        return text.substring(0, length) + '...';
    }

    debounce(fn, delay) {
        let timeoutId;
        return (...args) => {
            clearTimeout(timeoutId);
            timeoutId = setTimeout(() => fn.apply(this, args), delay);
        };
    }

    throttle(fn, limit) {
        let inThrottle;
        return (...args) => {
            if (!inThrottle) {
                fn.apply(this, args);
                inThrottle = true;
                setTimeout(() => inThrottle = false, limit);
            }
        };
    }
}