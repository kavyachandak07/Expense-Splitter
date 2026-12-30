import { Component, type ErrorInfo, type ReactNode } from "react";

import { Button } from "./ui";

/**
 * The safety net under the whole app. If a component crashes while it is drawn, React removes
 * everything, which leaves a white page. This shows a message and a way out instead.
 *
 * It is a class because React has no hook for this. Failed requests never get here: they are
 * expected, and each part of a page shows its own.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { crashed: boolean }> {
  state = { crashed: false };

  static getDerivedStateFromError() {
    return { crashed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("The page crashed:", error, info.componentStack);
  }

  render() {
    if (!this.state.crashed) return this.props.children;
    return (
      <div role="alert" className="flex min-h-screen flex-col items-center justify-center gap-4 p-4 text-center">
        <h1 className="text-xl font-semibold">Something broke on this page</h1>
        <p className="text-slate-600">Everything you saved is safe on the server.</p>
        {/* A full page load, not a <Link>: it starts the app again from a clean state. */}
        <Button onClick={() => window.location.assign("/")}>Start again</Button>
      </div>
    );
  }
}
