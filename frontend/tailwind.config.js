/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Inter Variable"', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono Variable"', '"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        ink: {
          950: '#05080f',
          900: '#080d18',
          850: '#0b1220',
          800: '#0f1829',
          750: '#131e33',
          700: '#1a2842',
          600: '#243554',
          500: '#33486d',
        },
        accent: {
          50: '#ecfeff',
          100: '#cffafe',
          200: '#a5f3fc',
          300: '#67e8f9',
          400: '#22d3ee',
          500: '#06b6d4',
          600: '#0891b2',
          700: '#0e7490',
        },
      },
      boxShadow: {
        glow: '0 0 40px -12px rgba(34, 211, 238, 0.35)',
        'glow-rose': '0 0 34px -12px rgba(251, 113, 133, 0.55)',
        panel: '0 18px 50px -24px rgba(0, 0, 0, 0.8)',
      },
      keyframes: {
        'fade-up': {
          '0%': { opacity: '0', transform: 'translateY(8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'pulse-line': {
          '0%, 100%': { opacity: '0.45' },
          '50%': { opacity: '1' },
        },
        'dash-flow': {
          to: { strokeDashoffset: '-28' },
        },
        shimmer: {
          '100%': { transform: 'translateX(100%)' },
        },
      },
      animation: {
        'fade-up': 'fade-up 0.45s ease-out both',
        'pulse-line': 'pulse-line 2.4s ease-in-out infinite',
        'dash-flow': 'dash-flow 0.8s linear infinite',
      },
    },
  },
  plugins: [],
};
