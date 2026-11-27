import { animate, inView, scroll, stagger } from 'motion';

let cleanups: Array<() => void> = [];

function resetAnimations() {
  for (const stop of cleanups) {
    try {
      stop();
    } catch {
      // ignore cleanup errors on detached nodes
    }
  }
  cleanups = [];
}

function setupMotion() {
  resetAnimations();

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const progressBar = document.getElementById('reading-progress');

  if (reduced) {
    if (progressBar) progressBar.style.transform = 'scaleX(0)';
    return;
  }

  // Scroll-linked reading progress bar
  if (progressBar) {
    const stopScroll = scroll(
      animate(progressBar, { scaleX: [0, 1] }, { ease: 'linear' })
    );
    if (typeof stopScroll === 'function') cleanups.push(stopScroll);
  }

  // Staggered overview card reveals
  const grids = document.querySelectorAll<HTMLElement>('.card-grid');
  if (grids.length > 0) {
    const stopGrids = inView(
      '.card-grid',
      (target) => {
        const cards = target.querySelectorAll<HTMLElement>('.note-card');
        if (cards.length > 0) {
          animate(
            cards,
            { opacity: [0, 1], y: [14, 0] },
            { duration: 0.4, delay: stagger(0.05), ease: [0.22, 1, 0.36, 1] }
          );
        }
      },
      { amount: 0.08 }
    );
    if (typeof stopGrids === 'function') cleanups.push(stopGrids);
  }

  // Scroll-triggered telemetry / Mermaid diagram reveals
  const diagrams = document.querySelectorAll<HTMLElement>('.diagram-box, .mermaid-frame');
  if (diagrams.length > 0) {
    const stopDiagrams = inView(
      '.diagram-box, .mermaid-frame',
      (target) => {
        animate(
          target,
          { opacity: [0, 1], y: [12, 0], scale: [0.985, 1] },
          { duration: 0.45, ease: [0.22, 1, 0.36, 1] }
        );
      },
      { amount: 0.1 }
    );
    if (typeof stopDiagrams === 'function') cleanups.push(stopDiagrams);
  }
}

document.addEventListener('astro:before-preparation', resetAnimations);
document.addEventListener('astro:page-load', setupMotion);
if (document.readyState !== 'loading') {
  setupMotion();
} else {
  document.addEventListener('DOMContentLoaded', setupMotion);
}
