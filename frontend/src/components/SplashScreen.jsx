import { useEffect, useState } from "react";

export default function SplashScreen({ onFinish, theme = "dark" }) {
  const [fadingOut, setFadingOut] = useState(false);
  const isLight = theme === "light";

  useEffect(() => {
    const fadeTimer = setTimeout(() => setFadingOut(true), 2800);
    const doneTimer = setTimeout(() => onFinish(), 3400);

    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(doneTimer);
    };
  }, [onFinish]);

  return (
    <div
      onClick={() => {
        setFadingOut(true);
        setTimeout(onFinish, 300);
      }}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: isLight ? "#F7F4EE" : "#141210",
        color: isLight ? "#1F1B18" : "#F5F0E8",
        cursor: "pointer",
        opacity: fadingOut ? 0 : 1,
        transition: "opacity 600ms ease-out",
        userSelect: "none",
      }}
    >
      <style>{`
        @keyframes splashFadeUp {
          0% { opacity: 0; transform: translateY(16px); }
          100% { opacity: 1; transform: translateY(0); }
        }
        @keyframes splashExpandLine {
          0% { width: 0; opacity: 0; }
          100% { width: 84px; opacity: 1; }
        }
      `}</style>

      <div
        style={{
          fontSize: "0.75rem",
          letterSpacing: "0.28em",
          textTransform: "uppercase",
          color: isLight ? "#9A7432" : "#D4A373",
          marginBottom: "14px",
          opacity: 0,
          animation: "splashFadeUp 700ms ease-out 200ms forwards",
        }}
      >
        Private Ledger
      </div>

      <h1
        style={{
          fontFamily: "Georgia, 'Times New Roman', serif",
          fontSize: "clamp(2.2rem, 5vw, 3.2rem)",
          fontWeight: 600,
          letterSpacing: "-0.01em",
          margin: 0,
          opacity: 0,
          animation: "splashFadeUp 800ms ease-out 450ms forwards",
        }}
      >
        Expense Splitter
      </h1>

      <div
        style={{
          height: "1px",
          backgroundColor: isLight ? "#B68D40" : "#D4A373",
          margin: "20px 0",
          animation: "splashExpandLine 800ms ease-out 800ms forwards",
        }}
      />

      <p
        style={{
          fontSize: "0.85rem",
          letterSpacing: "0.18em",
          textTransform: "uppercase",
          color: isLight ? "#6E645A" : "#A89F91",
          margin: 0,
          opacity: 0,
          animation: "splashFadeUp 700ms ease-out 1100ms forwards",
        }}
      >
        by Akshansh Jain
      </p>
    </div>
  );
}