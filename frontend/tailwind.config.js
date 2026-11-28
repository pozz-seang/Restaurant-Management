/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        khmer: {
          navy: '#152246',
          navyDark: '#0d1630',
          navyLight: '#213366',
          gold: '#e5a91b',
          goldBright: '#f4c44e',
          goldDeep: '#b88310',
          cream: '#faf8f3',
        },
      },
      fontFamily: {
        sans: ['"Kantumruy Pro"', 'system-ui', '-apple-system', 'sans-serif'],
        serif: ['"Cinzel"', '"Kantumruy Pro"', 'Georgia', 'serif'],
        khmer: ['"Moul"', '"Kantumruy Pro"', 'serif'],
      },
    },
  },
  plugins: [],
};
