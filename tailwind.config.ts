import type { Config } from 'tailwindcss';
import animate from 'tailwindcss-animate';

export default {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: { DEFAULT: '#6b21a8', light: '#f3e8ff' },
        link: { DEFAULT: '#0000ee', visited: '#551a8b' },
      },
    },
  },
  plugins: [animate],
} satisfies Config;
