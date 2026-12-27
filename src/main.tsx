import { Capacitor } from '@capacitor/core';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { startOpenCounter } from './utils/openCounter';
import './index.css';

// Register PWA Service Worker only on Web; native APK bundles assets locally
// so in-place APK updates always load fresh assets immediately.
if (!Capacitor.isNativePlatform()) {
  registerSW({ immediate: true });
  startOpenCounter();
}

createRoot(document.getElementById('root')!).render(<App />);
