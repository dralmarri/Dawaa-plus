import { Component, ErrorInfo, ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error?: Error;
}

function prefersArabic(): boolean {
  try {
    const raw = localStorage.getItem("dawaa_settings");
    if (raw) return JSON.parse(raw)?.language === "ar";
  } catch {
    // ignore
  }
  return typeof navigator !== "undefined" && (navigator.language || "").toLowerCase().startsWith("ar");
}

class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("App Error:", error, errorInfo);
  }

  handleReload = () => {
    // Clear potentially corrupted localStorage data
    try {
      const keys = Object.keys(localStorage);
      keys.forEach((key) => {
        if (key.startsWith("dawaa_")) {
          try {
            const data = localStorage.getItem(key);
            if (data) JSON.parse(data); // Test if valid JSON
          } catch {
            localStorage.removeItem(key); // Remove corrupted data
          }
        }
      });
    } catch {
      // localStorage not available
    }
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-gray-50 p-6" dir={prefersArabic() ? "rtl" : "ltr"}>
          <div className="text-center max-w-sm">
            <div className="text-6xl mb-4">💊</div>
            <h1 className="text-2xl font-bold text-gray-900 mb-2" dir="ltr">Dawaa+</h1>
            <p className="text-gray-600 mb-6">{prefersArabic() ? "حدث خطأ غير متوقع" : "An unexpected error occurred"}</p>
            <button
              onClick={this.handleReload}
              className="px-6 py-3 bg-blue-600 text-white rounded-xl font-semibold hover:bg-blue-700 transition-colors"
            >
              {prefersArabic() ? "إعادة التحميل" : "Reload"}
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
