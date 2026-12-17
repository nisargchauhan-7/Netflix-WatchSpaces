import { Component } from 'react';

// Stops one broken component from turning the whole app into a blank white page.
export default class ErrorBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() { return { failed: true }; }

  componentDidCatch(error) { console.error('UI error:', error); }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="page" style={{ textAlign: 'center', paddingTop: '4rem' }}>
        <h1>Something went wrong</h1>
        <p className="muted">The page hit an unexpected error. Your room is still running on the server.</p>
        <button className="btn" onClick={() => { window.location.href = '/'; }}>Back to home</button>
      </main>
    );
  }
}
