import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../index.css';
import { ThemeProvider } from '../components/theme-provider.tsx';
import { DocsPage } from './DocsPage.tsx';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <DocsPage />
    </ThemeProvider>
  </StrictMode>,
);
