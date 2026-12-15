/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        /*
         * Orkestr palette.
         *
         *   brand  → deep teal #0B6358: identity, trust, primary actions
         *   ink    → ink navy #1B2A4A: headings and depth, used sparingly
         *   accent → warm amber #E8A33D: positive action and highlights
         *   alert  → red #D64545, reserved for compliance violations/errors
         *
         * Neutrals are warm, not the default cool slate: #F7F6F2 light,
         * #13141A dark, white/#1E1F24 cards, #E4E1D8/#2C2D33 borders.
         * Existing pages use `brand-*` and `surface-*`, so they inherit the
         * identity without being rewritten.
         */
        brand: {
          50: "#e9f5f2",
          100: "#cfe9e3",
          200: "#a2d3c9",
          300: "#6fb7a9",
          400: "#3d9888",
          500: "#14806f",
          600: "#0B6358",
          700: "#095247",
          800: "#08423a",
          900: "#07352f",
          950: "#03211d",
        },
        ink: {
          50: "#f1f4f9",
          100: "#dfe5ef",
          200: "#c3cddf",
          300: "#9aaac7",
          400: "#6d82a8",
          500: "#4f648b",
          600: "#3c4e6f",
          700: "#2c3a55",
          800: "#1B2A4A",
          900: "#141f38",
          950: "#0b1222",
        },
        accent: {
          50: "#fdf6ea",
          100: "#faecd0",
          200: "#f5d79c",
          300: "#eec067",
          400: "#eab153",
          500: "#E8A33D",
          600: "#c9862a",
          700: "#a06820",
          800: "#7c4f1a",
          900: "#5c3a14",
        },
        alert: {
          50: "#fdecec",
          100: "#fbd5d5",
          200: "#f6adad",
          300: "#ee8080",
          400: "#e25c5c",
          500: "#D64545",
          600: "#bd3232",
          700: "#9c2626",
          800: "#7d2020",
          900: "#5f1b1b",
          950: "#3f1212",
        },
        surface: {
          light: "#F7F6F2",
          dark: "#13141A",
          raised: "#FFFFFF",
          "dark-raised": "#1E1F24",
        },
        /* Border tokens. Tailwind reads them as `border-edge-light`. */
        edge: {
          light: "#E4E1D8",
          dark: "#2C2D33",
        },
      },
      fontFamily: {
        sans: [
          "Space Grotesk", "Inter", "system-ui", "-apple-system", "Segoe UI",
          "Roboto", "Helvetica Neue", "Arial", "Noto Sans", "sans-serif",
        ],
        display: [
          "Space Grotesk", "Inter", "system-ui", "sans-serif",
        ],
      },
      boxShadow: {
        soft: "0 1px 2px rgba(27, 42, 74, 0.05), 0 10px 30px -18px rgba(27, 42, 74, 0.25)",
        lift: "0 2px 4px rgba(27, 42, 74, 0.05), 0 18px 40px -20px rgba(27, 42, 74, 0.35)",
      },
      keyframes: {
        "fade-up": {
          "0%": { opacity: "0", transform: "translateY(6px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        "fade-in": {
          "0%": { opacity: "0" },
          "100%": { opacity: "1" },
        },
        "pulse-alert": {
          "0%, 100%": { boxShadow: "0 0 0 0 rgba(214, 69, 69, 0.55)" },
          "50%": { boxShadow: "0 0 0 10px rgba(214, 69, 69, 0)" },
        },
        "draw-route": {
          "0%": { strokeDashoffset: "1" },
          "100%": { strokeDashoffset: "0" },
        },
        "float-y": {
          "0%, 100%": { transform: "translateY(0)" },
          "50%": { transform: "translateY(-6px)" },
        },
      },
      animation: {
        "fade-up": "fade-up 260ms ease-out both",
        "fade-in": "fade-in 300ms ease-out both",
        "pulse-alert": "pulse-alert 1.8s ease-out infinite",
        "draw-route": "draw-route 1.4s ease-out both",
        "float-y": "float-y 5s ease-in-out infinite",
      },
    },
  },
  plugins: [],
};
