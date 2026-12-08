export function messageMenuPosition(
  anchor: { left: number; right: number; top: number; bottom: number },
  menu: { width: number; height: number },
  viewport: { width: number; height: number; left?: number; top?: number },
  rtl = false,
) {
  const left = viewport.left ?? 0,
    top = viewport.top ?? 0,
    gap = 8;
  const preferred = rtl ? anchor.right - menu.width : anchor.left;
  return {
    left: Math.max(left + gap, Math.min(preferred, left + viewport.width - menu.width - gap)),
    top: Math.max(
      top + gap,
      Math.min(
        anchor.bottom + menu.height + gap <= top + viewport.height
          ? anchor.bottom + 4
          : anchor.top - menu.height - 4,
        top + viewport.height - menu.height - gap,
      ),
    ),
  };
}
