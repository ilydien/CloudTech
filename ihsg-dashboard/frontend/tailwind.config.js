/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        // Warna identitas dashboard (biru finansial).
        brand: {
          50: "#eef4ff",
          100: "#dbe7ff",
          200: "#bed3ff",
          300: "#91b4ff",
          400: "#5d8cff",
          500: "#3b6bff",
          600: "#2549f5",
          700: "#1d3ae2",
          800: "#1e33b6",
          900: "#1e318f",
        },
      },
      fontFamily: {
        sans: [
          "Inter",
          "ui-sans-serif",
          "system-ui",
          "-apple-system",
          "Segoe UI",
          "Roboto",
          "Helvetica Neue",
          "Arial",
          "sans-serif",
        ],
      },
      boxShadow: {
        card: "0 1px 2px 0 rgb(15 23 42 / 0.04), 0 1px 3px 0 rgb(15 23 42 / 0.06)",
      },
    },
  },
  plugins: [],
};
