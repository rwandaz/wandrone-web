/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        display: ['"Barlow Semi Condensed"', "sans-serif"],
        sans: ['"IBM Plex Sans"', "system-ui", "sans-serif"],
        mono: ['"JetBrains Mono"', "ui-monospace", "monospace"],
      },
      colors: {
        ink: "#0A0E16",
        surface: "#111827",
        slatePanel: "#1E293B",
        tealAccent: "#2DD4BF",
        tealDeep: "#0F766E",
      },
    },
  },
  plugins: [],
};
