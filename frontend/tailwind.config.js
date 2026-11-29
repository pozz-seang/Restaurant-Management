/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        khmer: {
          forest: '#164B3B',
          forestDark: '#0F352A',
          forestLight: '#1E634E',
          cream: '#F8F5EE',
          ivory: '#FAF9F5',
          gold: '#C9A45C',
          goldBright: '#DFC180',
          goldDeep: '#A6833E',
          charcoal: '#202824',
          darkBg: '#111714',
          darkCard: '#18211D',
          darkBorder: '#27352E',
        },
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', '"Kantumruy Pro"', 'system-ui', '-apple-system', 'sans-serif'],
        khmer: ['"Kantumruy Pro"', '"Plus Jakarta Sans"', 'sans-serif'],
        serif: ['"Plus Jakarta Sans"', '"Kantumruy Pro"', 'Georgia', 'serif'],
        moul: ['"Moul"', '"Kantumruy Pro"', 'serif'],
      },
    },
  },
  plugins: [],
};
