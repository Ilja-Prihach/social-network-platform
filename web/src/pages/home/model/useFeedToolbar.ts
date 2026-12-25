'use client';

import { useEffect, type RefObject } from 'react';

export type ToolbarScrollState = { y: number; downFrom: number; visible: boolean };

export function nextToolbarState(state: ToolbarScrollState, position: number, keepVisible = false): ToolbarScrollState {
  const y = Math.max(0, position);
  if (keepVisible || y === 0 || y < state.y) return { y, downFrom: y, visible: true };
  return { y, downFrom: state.downFrom, visible: y - state.downFrom >= 12 ? false : state.visible };
}

export function useFeedToolbar(
  contentRef: RefObject<HTMLDivElement | null>,
  toolbarRef: RefObject<HTMLDivElement | null>,
  enabled: boolean,
) {
  useEffect(() => {
    const content = contentRef.current;
    const toolbar = toolbarRef.current;
    if (!enabled || !content || !toolbar) return;
    let state: ToolbarScrollState = { y: Math.max(0, window.scrollY), downFrom: Math.max(0, window.scrollY), visible: true };
    let frame: number | null = null;
    const publish = () => { content.dataset.feedToolbarVisible = String(state.visible); };
    const measure = () => { content.style.setProperty('--feed-toolbar-height', `${toolbar.offsetHeight}px`); };
    const update = () => {
      frame = null;
      const header = parseFloat(getComputedStyle(content).getPropertyValue('--header-h')) || 72;
      const naturalStart = content.getBoundingClientRect().top + window.scrollY - header;
      state = nextToolbarState(state, window.scrollY, window.scrollY <= naturalStart || toolbar.contains(document.activeElement));
      publish();
    };
    const onScroll = () => {
      if (frame === null) frame = requestAnimationFrame(update);
    };
    const onFocus = () => {
      state = nextToolbarState(state, window.scrollY, true);
      publish();
    };
    const observer = new ResizeObserver(measure);
    observer.observe(toolbar);
    measure();
    publish();
    window.addEventListener('scroll', onScroll, { passive: true });
    toolbar.addEventListener('focusin', onFocus);
    return () => {
      window.removeEventListener('scroll', onScroll);
      toolbar.removeEventListener('focusin', onFocus);
      observer.disconnect();
      if (frame !== null) cancelAnimationFrame(frame);
      content.dataset.feedToolbarVisible = 'true';
    };
  }, [contentRef, toolbarRef, enabled]);
}
