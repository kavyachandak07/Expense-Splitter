import { Component } from "react";

export default class ErrorBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error) {
    console.error("Screen crashed:", error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="auth-page">
        <div className="auth-card center">
          <h1>Something went wrong</h1>
          <p className="subtitle">The page hit an unexpected problem. Your data is safe.</p>
          <button className="btn primary" onClick={() => window.location.assign("/")}>
            Back to home
          </button>
        </div>
      </main>
    );
  }
}