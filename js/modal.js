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

        // Close on Escape key
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && this.activeModals.length > 0) {
                this.close();
            }
        });

        // Close on backdrop click
        this.container.addEventListener('click', (e) => {
            if (e.target === this.container || e.target.classList.contains('modal-backdrop')) {
                this.close();
            }
        });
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

    closeModal(modal, result) {
        modal.classList.add('removing');
        modal.classList.remove('open');

        setTimeout(() => {
            const index = this.activeModals.indexOf(modal);
            if (index >= 0) this.activeModals.splice(index, 1);

            if (modal._options?.destroyOnClose !== false) {
                modal.remove();
            }

            if (this.activeModals.length === 0) {
                this.container.hidden = true;
            }

            if (modal._options?.onClose) {
                modal._options.onClose(result);
            }
        }, 200);
    }

    close(result) {
        if (this.activeModals.length > 0) {
            const modal = this.activeModals[this.activeModals.length - 1];
            this.closeModal(modal, result || 'close');
        }
    }

    closeAll() {
        while (this.activeModals.length > 0) {
            this.close();
        }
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

    // Alert shortcuts
    alert(message, title = 'Informasi') {
        return this.show({
            title,
            content: `<p style="color: var(--color-text-secondary);">${this.escapeHtml(message)}</p>`,
            footer: '<button class="btn btn-primary" data-result="ok">OK</button>'
        });
    }

    confirm(message, title = 'Konfirmasi', danger = false) {
        return this.show({
            title,
            content: `<p style="color: var(--color-text-secondary); margin-bottom: var(--space-4);">${this.escapeHtml(message)}</p>`,
            footer: `
                <button class="btn btn-secondary" data-result="cancel">Batal</button>
                <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-result="confirm">${danger ? 'Hapus' : 'Ya'}</button>
            `
        }).then(result => result === 'confirm');
    }

    prompt(message, title = 'Input', defaultValue = '', type = 'text') {
        return this.show({
            title,
            content: `
                <p style="color: var(--color-text-secondary); margin-bottom: var(--space-4);">${this.escapeHtml(message)}</p>
                <input type="${type}" id="modal-prompt-input" class="form-input" value="${this.escapeHtml(defaultValue)}" autofocus>
            `,
            footer: `
                <button class="btn btn-secondary" data-result="cancel">Batal</button>
                <button class="btn btn-primary" data-result="confirm">OK</button>
            `
        }).then(result => {
            if (result === 'confirm') {
                const input = document.getElementById('modal-prompt-input');
                return input?.value || '';
            }
            return null;
        });
    }

    escapeHtml(text) {
        if (text === null || text === undefined) return '';
        const div = document.createElement('div');
        div.textContent = String(text);
        return div.innerHTML;
    }
}