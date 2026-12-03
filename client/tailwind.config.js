/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        pixel: ['"Pixelify Sans"', 'monospace'],
        display: ['"Silkscreen"', 'monospace'],
      },
      colors: {
        maroon: { 900: '#3d0f17', 800: '#5a1622', 700: '#7a1f2e', 600: '#962a3a', 500: '#b23a48' },
        cream: { 50: '#fff9ec', 100: '#f6ecd4', 200: '#eadbb6', 300: '#d9c493' },
        mustard: { 400: '#f2c14e', 500: '#e0a82e' },
        ink: { 900: '#1c1722', 800: '#2b2530', 700: '#3b3342' },
      },
    },
  },
  plugins: [],
};
