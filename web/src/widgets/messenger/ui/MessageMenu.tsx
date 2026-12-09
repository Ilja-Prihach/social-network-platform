'use client';
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { messageMenuPosition } from './messageMenuPosition';
import styles from './Messenger.module.scss';

export function MessageMenu({
  label,
  children,
  header,
}: {
  label: string;
  children: ReactNode;
  header?: (close: () => void, restoreFocus: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null),
    menu = useRef<HTMLDivElement>(null);
  const id = useId();
  useLayoutEffect(() => {
    const node = menu.current,
      button = trigger.current;
    if (!open || !node || !button) return;
    const visual = window.visualViewport;
    const viewport = {
      width: visual?.width ?? window.innerWidth,
      height: visual?.height ?? window.innerHeight,
      left: visual?.offsetLeft ?? 0,
      top: visual?.offsetTop ?? 0,
    };
    node.style.maxHeight = Math.max(60, viewport.height - 16) + 'px';
    const rtl = getComputedStyle(button).direction === 'rtl';
    node.dir = rtl ? 'rtl' : 'ltr';
    const position = messageMenuPosition(
      button.getBoundingClientRect(),
      node.getBoundingClientRect(),
      viewport,
      rtl,
    );
    node.style.left = position.left + 'px';
    node.style.top = position.top + 'px';
    node.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !menu.current?.contains(event.target) &&
        !trigger.current?.contains(event.target)
      )
        setOpen(false);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        trigger.current?.focus();
      }
    };
    const scroll = (event: Event) => {
      if (event.target instanceof Node && menu.current?.contains(event.target)) return;
      setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', key);
    window.addEventListener('scroll', scroll, true);
    window.addEventListener('resize', scroll);
    window.visualViewport?.addEventListener('resize', scroll);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', key);
      window.removeEventListener('scroll', scroll, true);
      window.removeEventListener('resize', scroll);
      window.visualViewport?.removeEventListener('resize', scroll);
    };
  }, [open]);
  return (
    <>
      <button
        ref={trigger}
        className={styles.message_trigger}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen((value) => !value)}
      >
        •••
      </button>
      {open &&
        createPortal(
          <div
            ref={menu}
            id={id}
            role="group"
            aria-label={label}
            className={styles.message_options}
            onClick={(event) => {
              if ((event.target as HTMLElement).closest('button:not(:disabled)')) {
                setOpen(false);
                trigger.current?.focus();
              }
            }}
            onBlur={(event) => {
              if (
                event.relatedTarget instanceof Node &&
                !event.currentTarget.contains(event.relatedTarget)
              )
                setOpen(false);
            }}
          >
            {header && (
              <div onClick={(event) => event.stopPropagation()}>
                {header(
                  () => setOpen(false),
                  () => trigger.current?.focus(),
                )}
              </div>
            )}
            {children}
          </div>,
          document.body,
        )}
    </>
  );
}
