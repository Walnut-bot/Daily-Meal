/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./app/**/*.{js,jsx,ts,tsx}', './src/**/*.{js,jsx,ts,tsx}'],
  presets: [require('nativewind/preset')],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        brand: {
          DEFAULT: '#16A34A',
          dark: '#15803D',
          light: '#DCFCE7',
        },
        accent: {
          DEFAULT: '#F97316',
          light: '#FFEDD5',
        },
        ink: {
          DEFAULT: '#1F2937',
          muted: '#4B5563',
        },
      },
    },
  },
  plugins: [],
};
