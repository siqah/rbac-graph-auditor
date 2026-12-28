/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Inter Variable"', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        serif: ['"Newsreader Variable"', 'Newsreader', 'Iowan Old Style', 'Georgia', 'serif'],
        mono: ['"JetBrains Mono Variable"', '"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        // Neutral warm-stone surface ramp
        canvas: '#F2F0EA',
        paper: '#FAF9F6',
        raised: '#FFFFFF',
        mist: '#E9E6DD',
        inset: '#E9E6DD',
        line: {
          DEFAULT: '#D8D3C6',
          strong: '#B8B2A3',
        },
        // Single primary text ramp (warm near-black → faint)
        ink: {
          950: '#17150F',
          900: '#211F18',
          800: '#302D24',
          700: '#464136',
          600: '#5C5648',
          500: '#777164',
          400: '#969082',
          300: '#B8B2A4',
          200: '#D5D0C3',
          100: '#E7E3D9',
        },
        // One semantic accent: burnt signal orange — primary actions & active states only
        accent: {
          50: '#FBF1EB',
          100: '#F6E1D5',
          200: '#ECC3AC',
          300: '#DE9C7A',
          400: '#D0744B',
          500: '#C2562A',
          600: '#B23A14',
          700: '#963110',
          800: '#7A2B12',
          900: '#622511',
        },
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
      },
      animation: {
        'dash-flow': 'dash-flow 0.8s linear infinite',
      },
    },
  },
  plugins: [],
};
