import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
    errorInfo: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error, errorInfo: null };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error caught by ErrorBoundary:', error, errorInfo);
    this.setState({ errorInfo });
  }

  private handleResetState = () => {
    try {
      localStorage.removeItem('market_active_tab');
      localStorage.removeItem('market_active_symbol');
      localStorage.removeItem('market_timeframe');
      localStorage.removeItem('market_active_watchlist_id');
    } catch (e) {}
    window.location.href = window.location.pathname;
  };

  private handleRetry = () => {
    this.setState({ hasError: false, error: null, errorInfo: null });
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="app-error-container">
          <div className="app-error-card">
            <div className="app-error-icon">
              <AlertTriangle size={36} color="#f23645" />
            </div>

            <h2 className="app-error-title">Se produjo un error en la aplicación</h2>
            <p className="app-error-subtitle">
              Ha ocurrido una excepción inesperada durante la carga o renderizado de los componentes.
            </p>

            {this.state.error && (
              <div className="app-error-details">
                <div className="error-message font-mono">
                  {this.state.error.name}: {this.state.error.message}
                </div>
                {this.state.error.stack && (
                  <pre className="error-stack font-mono">
                    {this.state.error.stack.split('\n').slice(0, 5).join('\n')}
                  </pre>
                )}
              </div>
            )}

            <div className="app-error-actions">
              <button className="error-action-btn primary" onClick={this.handleRetry}>
                <RefreshCw size={14} />
                <span>Reintentar</span>
              </button>
              <button className="error-action-btn secondary" onClick={this.handleResetState}>
                <RotateCcw size={14} />
                <span>Restablecer y Recargar</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
