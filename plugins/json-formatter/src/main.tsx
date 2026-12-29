import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@xstarter-plugin/kit/theme.css';
import { PluginErrorBoundary } from '@xstarter-plugin/kit/react';
import { App } from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PluginErrorBoundary pluginName="JSON Formatter">
      <App />
    </PluginErrorBoundary>
  </StrictMode>,
);
