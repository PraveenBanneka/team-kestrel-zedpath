import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { App } from './App.tsx';
import { removeOldServiceWorker } from './pwa.ts';

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
void removeOldServiceWorker();                                   // once-off clean-up of the old installable app (src/pwa.ts)
