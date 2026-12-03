/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          950: '#050811',
          900: '#070B14',
          800: '#0D1424',
          700: '#131C31',
          600: '#1C2842',
        },
        turf: {
          400: '#34D399',
          500: '#10B981',
          600: '#059669',
        },
        pitch: {
          800: '#0B281E',
          700: '#0F3B2B',
        },
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      boxShadow: {
        glow: '0 0 24px -6px rgba(16, 185, 129, 0.3)',
        card: '0 8px 30px rgba(0, 0, 0, 0.35)',
      },
      keyframes: {
        fadeUp: {
          '0%': { opacity: '0', transform: 'translateY(8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        'fade-up': 'fadeUp 0.25s ease-out',
      },
    },
  },
  plugins: [],
};
