import '@fontsource-variable/big-shoulders';
import '@fontsource-variable/familjen-grotesk';
import './styles.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { PAGES } from './pages';

const root = document.getElementById('root')!;
createRoot(root).render(<StrictMode>{PAGES[root.dataset.page!]!()}</StrictMode>);

// Saves the whole site on this device, so that it opens without a connection.
if (import.meta.env.PROD && 'serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js');
