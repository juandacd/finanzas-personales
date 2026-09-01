/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      // Pila tipográfica del sistema (SF Pro en Apple; degrada con elegancia
      // a la fuente nativa de cada plataforma). HIG · Typography.
      fontFamily: {
        sans: [
          '-apple-system',
          'BlinkMacSystemFont',
          '"SF Pro Text"',
          '"SF Pro Display"',
          'system-ui',
          '"Segoe UI"',
          'Roboto',
          'Helvetica',
          'Arial',
          'sans-serif',
        ],
      },
      colors: {
        // Color de marca (verde) con una escala completa para dar variantes
        // consistentes de fondo, borde y texto. HIG · Color (uso consistente).
        brand: {
          50: '#ecfdf3',
          100: '#d1fadf',
          200: '#a7f0c3',
          300: '#6ee7a3',
          400: '#34d17d',
          500: '#16a34a',
          600: '#15803d',
          700: '#166534',
          800: '#14532d',
          900: '#0f3d22',
        },
        // Superficie/lienzo semánticos al estilo iOS (fondo agrupado gris muy
        // tenue + tarjetas blancas). HIG · Materials, jerarquía de capas.
        canvas: '#f2f2f7',
        surface: '#ffffff',
      },
      // Radios más generosos y continuos (concentricidad de esquinas de Apple).
      borderRadius: {
        md: '0.5rem', // 8px  — campos de formulario
        lg: '0.75rem', // 12px — botones, fichas pequeñas
        xl: '1rem', // 16px — tarjetas
        '2xl': '1.25rem', // 20px — héroes, modales
        '3xl': '1.75rem', // 28px
      },
      // Sombras suaves y de baja opacidad, con la difusión característica de iOS.
      boxShadow: {
        xs: '0 1px 2px 0 rgb(15 23 42 / 0.04)',
        sm: '0 1px 2px 0 rgb(15 23 42 / 0.05), 0 1px 3px 0 rgb(15 23 42 / 0.06)',
        DEFAULT:
          '0 2px 6px -1px rgb(15 23 42 / 0.06), 0 1px 3px -1px rgb(15 23 42 / 0.05)',
        md: '0 6px 16px -4px rgb(15 23 42 / 0.08), 0 2px 6px -2px rgb(15 23 42 / 0.05)',
        lg: '0 14px 32px -10px rgb(15 23 42 / 0.14), 0 4px 12px -6px rgb(15 23 42 / 0.06)',
        card: '0 1px 2px 0 rgb(15 23 42 / 0.04), 0 4px 12px -6px rgb(15 23 42 / 0.06)',
      },
      // Transiciones cortas y naturales para estados interactivos. HIG · Motion.
      transitionTimingFunction: {
        'apple-out': 'cubic-bezier(0.32, 0.72, 0, 1)',
      },
    },
  },
  plugins: [],
}
