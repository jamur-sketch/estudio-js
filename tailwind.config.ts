import type { Config } from "tailwindcss";

// Identidade visual Estúdio JS: fundo grafite, verde-limão de destaque.
// A escala "slate" é escura→clara (50 = fundo, 900 = texto principal) e
// "white" é a superfície dos cartões, para o tema escuro valer no app todo.
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        white: "#1b1b1b",
        ink: "#ffffff",
        slate: {
          50: "#121212",
          100: "#242424",
          200: "#2c2c2c",
          300: "#3d3d3d",
          400: "#7c7c7c",
          500: "#9b9b9b",
          600: "#b8b8b8",
          700: "#d4d4d4",
          800: "#ececec",
          900: "#ffffff",
        },
        brand: {
          50: "#1e2410",
          100: "#2d3713",
          200: "#4d6119",
          500: "#c6f22e",
          600: "#c6f22e",
          700: "#d4ff4d",
        },
        emerald: { 50: "#132619", 600: "#5ee08a", 700: "#5ee08a" },
        red: { 50: "#2b1515", 600: "#ff7a7a", 700: "#ff8f8f" },
        amber: { 50: "#2a2210", 200: "#4f3f12", 600: "#fbbf24", 700: "#fbbf24", 800: "#fcd34d" },
      },
      fontFamily: { sans: ["Outfit", "system-ui", "sans-serif"] },
    },
  },
  plugins: [],
} satisfies Config;
