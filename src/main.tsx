import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { installProtectedFetchInterceptor } from "./services/accessService";
import "./index.css";

installProtectedFetchInterceptor();

if (typeof window !== "undefined" && "serviceWorker" in navigator) {
  navigator.serviceWorker
    .getRegistrations()
    .then((regs) => {
      for (const r of regs) {
        r.unregister().catch(() => {});
      }
    })
    .catch(() => {});
}

// Global error guards to intercept unhandled promise rejections or script errors safely
if (typeof window !== "undefined") {
  window.addEventListener("unhandledrejection", (event) => {
    console.warn("[Nexa Global Guard] Handled unhandled rejection:", event.reason);
    // Prevent unhandled rejection from bubbling up to browser uncaught exception reporter
    event.preventDefault();
  });

  window.addEventListener("error", (event) => {
    console.warn("[Nexa Global Guard] Handled window error:", event.message);
  });
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);

