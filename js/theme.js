/**
 * XYNRA SYSTEM - Theme Manager
 */

export class Theme {
    constructor() {
        this.currentTheme = 'system';
        this.mediaQuery = null;
    }

    /**
     * Accepts the canonical raw values ('light' | 'dark' | 'system') and
     * legacy values that were JSON-encoded (e.g. '"dark"') by older builds.
     */
    static normalizeTheme(value) {
        let theme = value;
        for (let i = 0; i < 2 && typeof theme === 'string'; i++) {
            const trimmed = theme.trim();
            if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
                try {
                    theme = JSON.parse(trimmed);
                } catch (_) {
                    theme = trimmed.slice(1, -1);
                }
            } else {
                theme = trimmed;
                break;
            }
        }
        return ['light', 'dark', 'system'].includes(theme) ? theme : 'system';
    }

    async init(app) {
        this.app = app;

        // Load saved theme (normalize legacy quoted values and heal storage)
        const stored = localStorage.getItem('xynra_theme');
        const savedTheme = Theme.normalizeTheme(stored);
        if (stored !== null && stored !== savedTheme) {
            try { localStorage.setItem('xynra_theme', savedTheme); } catch (_) { /* ignore */ }
        }
        this.setTheme(savedTheme, false);

        // Listen for system theme changes
        this.mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
        this.mediaQuery.addEventListener('change', () => {
            if (this.currentTheme === 'system') {
                this.applySystemTheme();
            }
        });

        // Apply initial theme
        this.applyTheme();
    }

    getTheme() {
        return this.currentTheme;
    }

    getResolvedTheme() {
        if (this.currentTheme === 'system') {
            return this.mediaQuery?.matches ? 'dark' : 'light';
        }
        return this.currentTheme;
    }

    setTheme(theme, persist = true) {
        const validThemes = ['light', 'dark', 'system'];
        if (!validThemes.includes(theme)) {
            console.warn(`Invalid theme: ${theme}`);
            return;
        }

        this.currentTheme = theme;

        if (persist) {
            localStorage.setItem('xynra_theme', theme);
        }

        // Keep the in-memory app state in sync (StateManager no longer writes
        // the xynra_theme storage key; Theme owns it).
        try {
            const state = this.app?.modules?.state;
            if (state?.state instanceof Map) state.set('theme', theme);
        } catch (_) { /* ignore */ }

        this.applyTheme();
        this.app.emit('theme:change', { theme: this.currentTheme, resolved: this.getResolvedTheme() });
    }

    toggle() {
        const themes = ['light', 'dark', 'system'];
        const currentIndex = themes.indexOf(this.currentTheme);
        const nextIndex = (currentIndex + 1) % themes.length;
        this.setTheme(themes[nextIndex]);
    }

    applyTheme() {
        const resolved = this.getResolvedTheme();
        document.documentElement.classList.remove('light', 'dark');
        document.documentElement.classList.add(resolved);

        // Update theme toggle icon
        this.updateThemeToggleIcon(resolved);

        // Update meta theme-color
        this.updateMetaThemeColor(resolved);
    }

    applySystemTheme() {
        const resolved = this.mediaQuery?.matches ? 'dark' : 'light';
        document.documentElement.classList.remove('light', 'dark');
        document.documentElement.classList.add(resolved);
        this.updateThemeToggleIcon(resolved);
        this.updateMetaThemeColor(resolved);
    }

    updateThemeToggleIcon(resolvedTheme) {
        const themeToggle = document.getElementById('theme-toggle');
        if (!themeToggle) return;

        const sunIcon = themeToggle.querySelector('.sun-icon');
        const moonIcon = themeToggle.querySelector('.moon-icon');

        if (resolvedTheme === 'dark') {
            sunIcon.style.display = 'none';
            moonIcon.style.display = 'block';
            themeToggle.setAttribute('aria-label', 'Beralih ke tema terang');
        } else {
            sunIcon.style.display = 'block';
            moonIcon.style.display = 'none';
            themeToggle.setAttribute('aria-label', 'Beralih ke tema gelap');
        }
    }

    updateMetaThemeColor(resolvedTheme) {
        let metaThemeColor = document.querySelector('meta[name="theme-color"]');
        if (!metaThemeColor) {
            metaThemeColor = document.createElement('meta');
            metaThemeColor.name = 'theme-color';
            document.head.appendChild(metaThemeColor);
        }

        const colors = {
            light: '#ffffff',
            dark: '#0a0a0a'
        };

        metaThemeColor.content = colors[resolvedTheme] || colors.light;
    }

    // Theme-aware color helpers
    getColor(colorName) {
        const rootStyles = getComputedStyle(document.documentElement);
        return rootStyles.getPropertyValue(`--color-${colorName}`).trim();
    }

    // CSS custom property helpers
    setProperty(name, value) {
        document.documentElement.style.setProperty(name, value);
    }

    getProperty(name) {
        return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    }

    // Generate theme-aware chart colors
    getChartColors(count = 10) {
        const baseColors = [
            '--color-primary-500',
            '--color-accent-500',
            '--color-success-500',
            '--color-warning-500',
            '--color-error-500',
            '--color-info-500',
            '--color-primary-400',
            '--color-accent-400',
            '--color-success-400',
            '--color-warning-400'
        ];

        return baseColors.slice(0, count).map(c => this.getColor(c.replace('--color-', '')));
    }

    // Theme-specific styles for export/print
    getPrintStyles() {
        return `
            @media print {
                :root {
                    --color-bg-primary: #ffffff !important;
                    --color-bg-secondary: #f5f5f5 !important;
                    --color-bg-tertiary: #e5e5e5 !important;
                    --color-text-primary: #000000 !important;
                    --color-text-secondary: #333333 !important;
                    --color-text-tertiary: #666666 !important;
                    --color-border-light: #cccccc !important;
                    --color-border-default: #999999 !important;
                    --color-shadow-sm: none !important;
                    --color-shadow-md: none !important;
                    --color-shadow-lg: none !important;
                }
            }
        `;
    }
}