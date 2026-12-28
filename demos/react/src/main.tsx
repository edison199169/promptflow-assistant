import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import '@prompt-flow/vanilla/styles.css';
import './react-theme.css';

createRoot(document.getElementById('app')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
