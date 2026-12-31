/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Inter Variable"', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        // The workbench is sans-only; keep the alias so legacy `font-serif` usages stay on Inter.
        serif: ['"Inter Variable"', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono Variable"', '"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        // Obsidian / slate workbench surfaces
        canvas: '#090B0F',
        paper: '#0F131A',
        raised: '#161B26',
        mist: '#1C2330',
        inset: '#0B0E14',
        line: {
          DEFAULT: '#222938',
          strong: '#2F3A4D',
        },
        // Text ramp (high-contrast slate at 950 down to quiet metadata at 400)
        ink: {
          950: '#F8FAFC',
          900: '#E5EAF2',
          800: '#CBD5E1',
          700: '#A7B4C8',
          600: '#8B99AE',
          500: '#7A899F',
          400: '#68778D',
          300: '#465366',
          200: '#2C3648',
          100: '#1F2735',
        },
        // Chrome accent: high-contrast white primary actions and light focus rings
        accent: {
          50: '#1A2130',
          100: '#222B3D',
          200: '#2D384E',
          300: '#3D4A63',
          400: '#64748B',
          500: '#94A3B8',
          600: '#F1F5F9',
          700: '#E2E8F0',
          800: '#CBD5E1',
          900: '#94A3B8',
        },
        // Semantic status colors — the only saturated hues in the chrome
        critical: '#EF4444',
        high: '#F59E0B',
        safe: '#10B981',
        info: '#38BDF8',
        // Node-type identity colors (muted, domain-specific)
        'node-user': '#7AA2D6',
        'node-group': '#9B8FD6',
        'node-role': '#2EB8D0',
        'node-policy': '#7C8DA6',
        'node-resource': '#8FA3BA',
      },
      borderRadius: {
        panel: '8px',
      },
      keyframes: {
        'dash-flow': {
          to: { strokeDashoffset: '-28' },
        },
        shimmer: {
          '100%': { transform: 'translateX(100%)' },
        },
        'fade-in': {
          from: { opacity: '0' },
          to: { opacity: '1' },
        },
        'slide-in-right': {
          from: { opacity: '0', transform: 'translateX(10px)' },
          to: { opacity: '1', transform: 'translateX(0)' },
        },
        'slide-up': {
          from: { opacity: '0', transform: 'translateY(6px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        'dash-flow': 'dash-flow 0.8s linear infinite',
        'fade-in': 'fade-in 160ms ease-out',
        'slide-in-right': 'slide-in-right 180ms ease-out',
        'slide-up': 'slide-up 160ms ease-out',
      },
    },
  },
  plugins: [],
};
