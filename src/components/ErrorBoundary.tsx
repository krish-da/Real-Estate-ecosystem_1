"use client";
import React from "react";

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || "An unexpected workspace error occurred.",
    };
  }

  render() {
    if (this.state.hasError) {
      let friendly = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message);
        if (parsed?.operationType) {
          friendly = `Database access issue (${parsed.operationType} on ${parsed.path ?? "workspace"}). Please verify you are signed in with a verified account.`;
        }
      } catch {
        // plain text error
      }
      return (
        <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-slate-200 rounded-xl p-8">
            <p className="text-xs font-medium tracking-wider text-rose-700 mb-2">
              Workspace Protection
            </p>
            <h2 className="text-xl font-semibold text-slate-900 mb-3">
              Something interrupted this view
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed mb-6">
              {friendly}
            </p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: "" });
                if (typeof window !== "undefined") window.location.reload();
              }}
              className="px-4 py-2 text-sm font-medium bg-teal-800 text-white rounded-lg hover:bg-teal-900 transition-colors"
            >
              Reload Workspace
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
