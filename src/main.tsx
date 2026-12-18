import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import './design-system/polaris.css';
import {applyAppShellMode, registerAppServiceWorker} from '@/lib/pwa/appShell';

applyAppShellMode();
registerAppServiceWorker();

createRoot(document.getElementById('root')!).render(<App />);
