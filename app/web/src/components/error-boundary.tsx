import { Component, type ReactNode } from "react"

/** Without this, one fault while drawing the page leaves a blank screen. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { message: string | null }> {
  state = { message: null }

  static getDerivedStateFromError(error: unknown) {
    return { message: error instanceof Error ? error.message : String(error) }
  }

  render() {
    if (this.state.message === null) return this.props.children
    return (
      <div role="alert" className="panel mx-auto mt-16 max-w-lg p-5">
        <h1 className="text-base font-semibold">The dashboard stopped working</h1>
        <p className="mt-2 text-ink-secondary">Recorded swings are kept by the app server and are not affected.</p>
        <p className="mt-2 font-mono text-xs text-ink-muted">{this.state.message}</p>
        <button type="button" className="btn btn-primary mt-4" onClick={() => window.location.reload()}>
          Reload
        </button>
      </div>
    )
  }
}
