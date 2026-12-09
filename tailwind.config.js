/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: ['./src/renderer/index.html', './src/renderer/src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        app: 'rgb(var(--c-app) / <alpha-value>)',
        card: 'rgb(var(--c-card) / <alpha-value>)',
        sidebar: 'rgb(var(--c-sidebar) / <alpha-value>)',
        raised: 'rgb(var(--c-raised) / <alpha-value>)',
        input: 'rgb(var(--c-input) / <alpha-value>)',
        border: 'rgb(var(--c-border) / <alpha-value>)',
        'border-strong': 'rgb(var(--c-border-strong) / <alpha-value>)',
        text: 'rgb(var(--c-text) / <alpha-value>)',
        muted: 'rgb(var(--c-muted) / <alpha-value>)',
        faint: 'rgb(var(--c-faint) / <alpha-value>)',
        accent: 'rgb(var(--c-accent) / <alpha-value>)',
        'accent-2': 'rgb(var(--c-accent-2) / <alpha-value>)',
        success: 'rgb(var(--c-success) / <alpha-value>)',
        warning: 'rgb(var(--c-warning) / <alpha-value>)',
        danger: 'rgb(var(--c-danger) / <alpha-value>)',
        info: 'rgb(var(--c-info) / <alpha-value>)'
      },
      fontFamily: {
        sans: ['"Be Vietnam Pro"', 'Segoe UI', 'system-ui', 'sans-serif']
      },
      borderRadius: {
        card: '16px',
        control: '11px',
        image: '12px'
      },
      boxShadow: {
        float: '0 8px 24px rgba(0,0,0,.4)',
        focus: '0 0 0 3px rgba(255,122,26,.18)'
      },
      backgroundImage: {
        'accent-gradient': 'linear-gradient(135deg, #FF7A1A 0%, #FF3D6E 100%)',
        'accent-soft': 'linear-gradient(135deg, rgba(255,122,26,.16) 0%, rgba(255,61,110,.16) 100%)'
      },
      transitionTimingFunction: {
        smooth: 'cubic-bezier(.2,.8,.2,1)'
      }
    }
  },
  plugins: []
}
