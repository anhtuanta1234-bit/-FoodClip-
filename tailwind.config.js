/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: ['./src/renderer/index.html', './src/renderer/src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        app: '#0E1014',
        card: '#161A21',
        raised: '#1C212A',
        input: '#12151B',
        border: '#242A33',
        'border-strong': '#323A46',
        text: '#F2F4F7',
        muted: '#98A2B3',
        faint: '#667085',
        accent: '#FF7A1A',
        'accent-2': '#FF3D6E',
        success: '#22C55E',
        warning: '#F59E0B',
        danger: '#EF4444',
        info: '#38BDF8'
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
