/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        display: ['"Cinzel"', '"Cormorant Garamond"', 'Georgia', 'serif'],
        serif: ['"Cormorant Garamond"', 'Georgia', 'serif'],
        sans: ['"Inter"', 'system-ui', '-apple-system', 'sans-serif'],
      },
      colors: {
        obsidian: '#020605',
        emeraldDeep: '#042a1e',
        emeraldRoyal: '#0b5d40',
        goldLight: '#fff0c2',
        goldPure: '#e8c15a',
        goldBurnished: '#b98b2e',
      },
      boxShadow: {
        goldGlow: '0 0 32px rgba(232, 193, 90, 0.28), inset 0 1px 0 rgba(255, 240, 194, 0.25)',
        goldGlowStrong: '0 0 48px rgba(232, 193, 90, 0.45), inset 0 1px 0 rgba(255, 245, 210, 0.45)',
      },
    },
  },
  plugins: [],
};
