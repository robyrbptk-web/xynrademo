/**
 * XYNRA SYSTEM - Modal Manager
 */

export class Modal {
    constructor() {
        this.activeModals = [];
        this.container = null;
    }

    async init(app) {
        this.app = app;
        this.container = document.getElementById('modal-container');
        this._inlineModals = new Map();

        // Close on Escape key
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                if (this.activeModals.length > 0) {
                    this.close();
                } else {
                    const openInline = this.container?.querySelector('.modal[id]');
                    if (openInline) this.close(openInline.id);
                }
            }
        });

        // Close on backdrop click
        if (this.container) {
            this.container.addEventListener('click', (e) => {
                if (e.target === this.container) {
                    this.close();
                } else if (e.target.classList?.contains('modal-backdrop')) {
                    if (e.target.dataset.inlineModal) {
                        this.close(e.target.dataset.inlineModal);
                    } else {
                        this.close();
                    }
                }
            });
        }

        // Inline modal close buttons (data-modal / data-modal-close)
        document.addEventListener('click', (e) => {
            const target = e.target instanceof Element ? e.target : null;
            if (!target) return;
            const closer = target.closest('[data-modal-close], .modal-close[data-modal]');
            if (closer) {
                const id = closer.dataset.modalClose || closer.dataset.modal;
                e.preventDefault();
                if (id) {
                    this.close(id);
                } else {
                    // Bare data-modal-close button inside a dynamically shown modal
                    this.close();
                }
            }
        });
    }

    /**
     * Open an inline modal that is rendered inside a page (id="...-modal").
     */
    open(id) {
        const el = document.getElementById(id);
        if (!el || !this.container) return null;
        if (this._inlineModals.has(id)) return el;

        const placeholder = document.createComment(`inline-modal-${id}`);
        el.parentNode?.insertBefore(placeholder, el);

        const backdrop = document.createElement('div');
        backdrop.className = 'modal-backdrop';
        backdrop.dataset.inlineModal = id;

        this.container.appendChild(backdrop);
        this.container.appendChild(el);
        this.container.hidden = false;
        this._inlineModals.set(id, { el, placeholder, backdrop });
        requestAnimationFrame(() => el.classList.add('open'));
        return el;
    }

    _closeInline(id) {
        const entry = this._inlineModals.get(id);
        if (!entry) {
            const el = document.getElementById(id);
            if (el) el.classList.remove('open');
            return;
        }
        const { el, placeholder, backdrop } = entry;
        el.classList.remove('open');
        backdrop.remove();
        if (placeholder.parentNode) {
            placeholder.parentNode.insertBefore(el, placeholder);
            placeholder.remove();
        } else {
            el.remove();
        }
        this._inlineModals.delete(id);
        if (this.container && this.activeModals.length === 0 && this.container.querySelectorAll('.modal').length === 0) {
            this.container.hidden = true;
        }
    }

    show(options) {
        return new Promise((resolve) => {
            const {
                title = '',
                content = '',
                footer = '',
                size = 'md',
                closable = true,
                onClose,
                destroyOnClose = true
            } = options;

            const modal = this.createModal({
                title,
                content,
                footer,
                size,
                closable,
                onClose: (result) => {
                    if (onClose) onClose(result);
                    resolve(result);
                },
                destroyOnClose
            });

            this.activeModals.push(modal);
            this.container.appendChild(modal);
            this.container.hidden = false;

            // Animate in
            requestAnimationFrame(() => {
                modal.classList.add('open');
                this.focusFirstElement(modal);
            });

            // Trap focus
            this.trapFocus(modal);
        });
    }

    createModal(options) {
        const modal = document.createElement('div');
        modal.className = `modal modal-${options.size}`;
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.setAttribute('aria-labelledby', 'modal-title');

        const closeBtn = options.closable ? `
            <button class="modal-close" aria-label="Tutup modal">
                <svg viewBox="0 0 24 24" width="20" height="20"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
        ` : '';

        modal.innerHTML = `
            <div class="modal-backdrop"></div>
            <div class="modal-content">
                ${options.title ? `
                    <div class="modal-header">
                        <h2 id="modal-title" class="modal-title">${this.escapeHtml(options.title)}</h2>
                        ${closeBtn}
                    </div>
                ` : ''}
                <div class="modal-body">${options.content}</div>
                ${options.footer ? `<div class="modal-footer">${options.footer}</div>` : ''}
            </div>
        `;

        // Close button handler
        const closeBtnEl = modal.querySelector('.modal-close');
        if (closeBtnEl) {
            closeBtnEl.addEventListener('click', () => this.closeModal(modal, 'close'));
        }

        // Footer button handlers
        modal.querySelectorAll('[data-result]').forEach(btn => {
            btn.addEventListener('click', () => this.closeModal(modal, btn.dataset.result));
        });

        // Store options for cleanup
        modal._options = options;

        return modal;
    }

    closeModal(modal, result, immediate = false) {
        if (modal._closeFinished) return;
        modal.classList.add('removing');
        modal.classList.remove('open');

        const finish = () => {
            if (modal._closeFinished) return;
            modal._closeFinished = true;
            const index = this.activeModals.indexOf(modal);
            if (index >= 0) this.activeModals.splice(index, 1);

            if (modal._options?.destroyOnClose !== false) {
                modal.remove();
            }

            if (this.container && this._inlineModals.size === 0 &&
                this.container.querySelectorAll('.modal').length === 0) {
                this.container.hidden = true;
            }

            if (modal._options?.onClose) {
                modal._options.onClose(result, modal);
            }
        };

        if (immediate) {
            finish();
        } else {
            setTimeout(finish, 200);
        }
    }

    close(arg) {
        // close('modal-id') closes an inline page modal
        if (typeof arg === 'string' && !['confirm', 'cancel', 'close', 'ok', 'selected'].includes(arg)) {
            if (this._inlineModals?.has(arg) || document.getElementById(arg)?.classList.contains('modal')) {
                this._closeInline(arg);
                return;
            }
        }
        if (this.activeModals.length > 0) {
            const modal = this.activeModals[this.activeModals.length - 1];
            this.closeModal(modal, arg || 'close');
        }
    }

    closeAll() {
        for (const id of [...(this._inlineModals?.keys() || [])]) {
            this._closeInline(id);
        }
        // Close immediately (not via the 200ms animation timer) so navigation
        // can never spin forever waiting for activeModals to drain.
        for (const modal of [...this.activeModals]) {
            try {
                this.closeModal(modal, 'close', true);
            } catch (error) {
                console.warn('Modal cleanup failed:', error);
            }
        }
        this.activeModals = [];
        if (this.container) this.container.hidden = true;
    }

    updateContent(modal, content) {
        const body = modal.querySelector('.modal-body');
        if (body) body.innerHTML = content;
    }

    updateTitle(modal, title) {
        const titleEl = modal.querySelector('.modal-title');
        if (titleEl) titleEl.textContent = title;
    }

    // Focus management
    focusFirstElement(modal) {
        const focusable = modal.querySelector(
            'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'
        );
        if (focusable) focusable.focus();
    }

    trapFocus(modal) {
        const focusableElements = modal.querySelectorAll(
            'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'
        );

        const firstElement = focusableElements[0];
        const lastElement = focusableElements[focusableElements.length - 1];

        modal.addEventListener('keydown', (e) => {
            if (e.key !== 'Tab') return;

            if (e.shiftKey) {
                if (document.activeElement === firstElement) {
                    e.preventDefault();
                    lastElement.focus();
                }
            } else {
                if (document.activeElement === lastElement) {
                    e.preventDefault();
                    firstElement.focus();
                }
            }
        });
    }

    // Alert/confirm/prompt shortcuts (callback style used by feature modules)
    alert(title, message) {
        if (message === undefined) {
            message = title;
            title = 'Informasi';
        }
        return this.show({
            title,
            content: `<p style="color: var(--color-text-secondary);">${this.escapeHtml(message)}</p>`,
            footer: '<button class="btn btn-primary" data-result="ok">OK</button>'
        });
    }

    confirm(title, message, callbackOrDanger = null, onCancel = null) {
        if (message === undefined) {
            message = title;
            title = 'Konfirmasi';
        }
        const callback = typeof callbackOrDanger === 'function' ? callbackOrDanger : null;
        const danger = callbackOrDanger === true;

        return this.show({
            title,
            content: `<p style="color: var(--color-text-secondary); margin-bottom: var(--space-4);">${this.escapeHtml(message)}</p>`,
            footer: `
                <button class="btn btn-secondary" data-result="cancel">Batal</button>
                <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-result="confirm">${danger ? 'Hapus' : 'Ya'}</button>
            `
        }).then(result => {
            const confirmed = result === 'confirm';
            if (confirmed && callback) {
                try {
                    Promise.resolve(callback()).catch(err => console.error('Confirm callback failed:', err));
                } catch (err) {
                    console.error('Confirm callback failed:', err);
                }
            } else if (!confirmed && typeof onCancel === 'function') {
                onCancel();
            }
            return confirmed;
        });
    }

    prompt(title, message, defaultValue = '', callbackOrType = 'text') {
        if (message === undefined) {
            message = title;
            title = 'Input';
        }
        const callback = typeof callbackOrType === 'function' ? callbackOrType : null;
        const type = typeof callbackOrType === 'string' ? callbackOrType : 'text';

        return this.show({
            title,
            content: `
                <p style="color: var(--color-text-secondary); margin-bottom: var(--space-4);">${this.escapeHtml(message)}</p>
                <input type="${this.escapeAttr(type)}" id="modal-prompt-input" class="form-input" value="${this.escapeAttr(defaultValue ?? '')}" autofocus>
            `,
            footer: `
                <button class="btn btn-secondary" data-result="cancel">Batal</button>
                <button class="btn btn-primary" data-result="confirm">OK</button>
            `,
            onClose: (result, modalEl) => {
                // Capture the input value before the modal DOM is removed
                this._lastPromptValue = modalEl?.querySelector('#modal-prompt-input')?.value ?? '';
            }
        }).then(result => {
            const value = result === 'confirm' ? (this._lastPromptValue ?? '') : null;
            if (value !== null && callback) {
                try {
                    Promise.resolve(callback(value)).catch(err => console.error('Prompt callback failed:', err));
                } catch (err) {
                    console.error('Prompt callback failed:', err);
                }
            }
            return value;
        });
    }

    select(title, options = [], callback = null) {
        const content = `
            <div class="modal-select-list" style="display:flex;flex-direction:column;gap:var(--space-2);">
                ${options.map((opt, i) => `
                    <button type="button" class="btn btn-secondary modal-select-option" data-index="${i}"
                            style="width:100%;justify-content:flex-start;text-align:left;">
                        ${this.escapeHtml(opt.label ?? String(opt))}
                    </button>
                `).join('')}
            </div>
        `;
        this.show({
            title,
            content,
            onClose: (result) => {
                if (typeof result === 'number' && callback) {
                    try {
                        Promise.resolve(callback(result, options[result])).catch(err => console.error('Select callback failed:', err));
                    } catch (err) {
                        console.error('Select callback failed:', err);
                    }
                }
            }
        });
        // Attach handlers synchronously after show() appended the modal
        const buttons = this.container?.querySelectorAll('.modal-select-option') || [];
        buttons.forEach(btn => {
            btn.addEventListener('click', () => {
                const index = Number(btn.dataset.index);
                this.close(index);
            });
        });
    }

    escapeAttr(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/"/g, '&quot;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
    }

    escapeHtml(text) {
        if (text === null || text === undefined) return '';
        const div = document.createElement('div');
        div.textContent = String(text);
        return div.innerHTML;
    }
}