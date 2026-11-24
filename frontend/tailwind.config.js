/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./src/**/*.{js,jsx}", "./public/index.html"],
  theme: {
    extend: {
      fontFamily: {
        display: ["Bungee", "Impact", "system-ui", "sans-serif"],
        body: ["Rubik", "system-ui", "-apple-system", "Segoe UI", "sans-serif"],
      },
      colors: {
        stage: { 950: "#07051a", 900: "#0d0a2b", 800: "#161146", 700: "#221a63" },
        neon: { pink: "#ff2e88", red: "#ff3b3b", cyan: "#2ee6ff", gold: "#ffd23f", lime: "#7dff6b" },
      },
      keyframes: {
        fadeIn: { from: { opacity: 0, transform: "translateY(8px)" }, to: { opacity: 1, transform: "none" } },
        pop: { "0%": { transform: "scale(.6)", opacity: 0 }, "70%": { transform: "scale(1.08)", opacity: 1 }, "100%": { transform: "scale(1)" } },
        stamp: { "0%": { transform: "scale(2.4) rotate(-14deg)", opacity: 0 }, "60%": { transform: "scale(.92) rotate(-8deg)", opacity: 1 }, "100%": { transform: "scale(1) rotate(-8deg)", opacity: 1 } },
        shake: { "0%,100%": { transform: "translateX(0)" }, "20%,60%": { transform: "translateX(-6px)" }, "40%,80%": { transform: "translateX(6px)" } },
        floatUp: { "0%": { transform: "translateY(0) scale(.8)", opacity: 0 }, "15%": { opacity: 1, transform: "translateY(-20px) scale(1.1)" }, "100%": { transform: "translateY(-220px) scale(1)", opacity: 0 } },
        glow: { "0%,100%": { boxShadow: "0 0 12px rgba(255,46,136,.45)" }, "50%": { boxShadow: "0 0 32px rgba(255,46,136,.9)" } },
        sweep: { "0%": { transform: "rotate(-18deg)" }, "50%": { transform: "rotate(18deg)" }, "100%": { transform: "rotate(-18deg)" } },
      },
      animation: {
        fadeIn: "fadeIn .35s ease-out both",
        pop: "pop .45s cubic-bezier(.2,.9,.3,1.3) both",
        stamp: "stamp .5s cubic-bezier(.2,.9,.3,1.2) both",
        shake: "shake .45s ease-in-out",
        floatUp: "floatUp 2.4s ease-out forwards",
        glow: "glow 1.6s ease-in-out infinite",
        sweep: "sweep 9s ease-in-out infinite",
      },
    },
  },
  plugins: [],
};
