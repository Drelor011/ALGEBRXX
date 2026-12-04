import { Component } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/fonts.css';
import './styles/base.css';
import './styles/components.css';
import './styles/screens.css';
import './styles/chat.css';
import App from './App';
import { boot } from './store/app';
import { setupNativeBackButton } from './lib/native';

// Локальная ошибка рендера не должна оставлять пустой экран.
class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('ALGEBRXX: ошибка интерфейса', error, info);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="fatal">
        <h1 className="display">Что-то пошло не так</h1>
        <p className="muted">{String(this.state.error.message || this.state.error)}</p>
        <button type="button" className="btn btn--primary" onClick={() => window.location.reload()}>Перезапустить</button>
      </div>
    );
  }
}

createRoot(document.getElementById('root')).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);

boot();
setupNativeBackButton();
