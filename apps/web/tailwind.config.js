/*
 * Configuration Tailwind du web : couleurs liées aux variables CSS du thème (index.css), animations de clignotement,
 * typographie des textes riches (plugin @tailwindcss/typography, classes prose — titres H1 à H3 en bleu).
 * Toute couleur de thème passe par une variable CSS ; ne pas recopier ces valeurs dans les composants.
 * content inclut packages/shared/src : les classes portées par un registre partagé (PRIORITY_REGISTRY) sont générées.
 */
/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  // packages/shared : les registres (priorités…) portent leurs classes de couleur (2026-12-02)
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}', '../../packages/shared/src/**/*.ts'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"IBM Plex Sans"', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))',
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))',
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))',
        },
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))',
        },
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
      },
      keyframes: {
        'urgent-blink': {
          '0%, 100%': { backgroundColor: 'transparent' },
          '50%': { backgroundColor: 'rgb(254 226 226 / 0.6)' }, // red-100/60
        },
        'unseen-blink': {
          '0%, 100%': { backgroundColor: 'transparent' },
          '50%': { backgroundColor: 'rgb(219 234 254 / 0.6)' }, // blue-100/60
        },
      },
      animation: {
        'urgent-blink': 'urgent-blink 1.2s ease-in-out infinite',
        'unseen-blink': 'unseen-blink 2s ease-in-out infinite',
      },
      // Titres H1, H2, H3 des textes riches (classe prose : éditeur, descriptions, articles) en bleu, pour les
      // distinguer d'un texte gras en grande police (demande Thomas 2026-12-02). Un seul endroit pour toute l'appli.
      typography: {
        DEFAULT: { css: { 'h1, h2, h3': { color: '#2563eb' } } }, // blue-600
        invert: { css: { 'h1, h2, h3': { color: '#60a5fa' } } }, // blue-400 (thème sombre)
      },
    },
  },
  plugins: [require('@tailwindcss/typography')],
};
