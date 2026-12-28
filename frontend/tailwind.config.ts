import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        gold: {
          DEFAULT: '#D4A843',
          light: '#E4BE6A',
          dark: '#B08930',
          muted: '#D4A843',
        },
        bg: '#09090b',
        surface: {
          DEFAULT: '#111113',
          2: '#1a1a1d',
          3: '#222225',
        },
        border: {
          DEFAULT: '#27272a',
          light: '#3f3f46',
        },
        muted: '#b5b7c2',
      },
      fontFamily: {
        sans: [
          'Inter Variable',
          'Inter',
          '-apple-system',
          'BlinkMacSystemFont',
          'Segoe UI',
          'sans-serif',
        ],
        mono: ['ui-monospace', 'Cascadia Mono', 'Consolas', 'Menlo', 'monospace'],
      },
      fontSize: {
        '2xs': ['0.75rem', { lineHeight: '1.125rem' }],
        xs: ['0.8125rem', { lineHeight: '1.2rem' }],
        base: ['0.9375rem', { lineHeight: '1.5rem' }],
      },
      // Bold is the heaviest weight in the interface.
      fontWeight: {
        extrabold: '700',
        black: '700',
      },
      maxWidth: {
        '8xl': '88rem',
      },
      boxShadow: {
        glow: '0 0 20px rgba(212, 168, 67, 0.08)',
        'glow-lg': '0 0 40px rgba(212, 168, 67, 0.12)',
        card: '0 1px 3px rgba(0, 0, 0, 0.3), 0 1px 2px rgba(0, 0, 0, 0.4)',
        'card-hover': '0 4px 12px rgba(0, 0, 0, 0.4), 0 2px 4px rgba(0, 0, 0, 0.3)',
      },
      animation: {
        'fade-in': 'fadeIn 0.2s ease-out',
        'slide-up': 'slideUp 0.2s ease-out',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        slideUp: {
          '0%': { opacity: '0', transform: 'translateY(4px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
    },
  },
  plugins: [],
};
export default config;
