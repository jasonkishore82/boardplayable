import { Component, type ReactNode } from 'react'

// Catches a crash inside one 3D preview (bad geometry, WebGL lost, a module that failed to load) and shows the error
// in its place, so the rest of the asset library keeps working.

type State = { error: Error | null }

export class PreviewBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error) {
    console.error('[assets] preview failed:', error)
  }

  render() {
    if (this.state.error) {
      return (
        <div style={{ padding: 12, fontSize: 12, color: 'var(--text-muted)', textAlign: 'center' }}>
          Preview failed: {this.state.error.message}
        </div>
      )
    }
    return this.props.children
  }
}
