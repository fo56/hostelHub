import React from 'react'

/** Shows a refresh prompt when a page fails; reloads if its code chunk is out of date. */
export default class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean }> {
  state = { hasError: false };
  static getDerivedStateFromError() { return { hasError: true }; }
  componentDidCatch(error: any) {
    if (error?.message?.includes('dynamically imported module') || error?.name === 'ChunkLoadError' || error?.message?.includes('fetch')) {
      window.location.reload();
    }
  }
  render() {
    if (this.state.hasError) return <div className="p-8 text-center text-muted">Failed to load page content. Please <button onClick={() => window.location.reload()} className="underline text-ink hover:text-muted transition-colors">refresh</button>.</div>;
    return this.props.children;
  }
}
