import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { BiApp } from './BiApp';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BiApp />
  </StrictMode>,
);
