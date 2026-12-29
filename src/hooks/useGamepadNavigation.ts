import { useEffect, useRef, useState } from 'react';
import type { MenuChord } from '../types';

export interface GamepadStatus {
  connected: boolean;
  name: string;
  index: number;
  mapping: string;
  buttonsPressed: number[];
  axes: number[];
}

export interface UseGamepadNavigationOptions {
  enabled: boolean; // true in launcher UI and when in-game Quick Overlay is open
  onBack?: () => void;
  onActionX?: () => void;
  onActionY?: () => void;
  onPrevTab?: () => void;
  onNextTab?: () => void;
  scopeSelector?: string;
}

type Direction = 'up' | 'down' | 'left' | 'right';

function isElementVisible(el: HTMLElement): boolean {
  if (el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true') return false;
  const rect = el.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return false;
  const style = window.getComputedStyle(el);
  return style.visibility !== 'hidden' && style.display !== 'none';
}

function getFocusables(scopeSelector?: string): HTMLElement[] {
  const root: ParentNode =
    (scopeSelector ? document.querySelector(scopeSelector) : null) || document;
  const candidates = Array.from(
    root.querySelectorAll<HTMLElement>('[data-focusable="true"], button:not([data-skip-gp]), a[href], input:not([type="hidden"]), select')
  );
  return candidates.filter(isElementVisible);
}

function applyGamepadFocus(el: HTMLElement) {
  document.querySelectorAll('[data-gp-focus="true"]').forEach((node) => {
    if (node !== el) node.removeAttribute('data-gp-focus');
  });
  el.setAttribute('data-gp-focus', 'true');
  el.focus({ preventScroll: false });
  el.scrollIntoView({
    block: 'nearest',
    inline: 'nearest',
    behavior: 'auto',
  });
}

function stepRangeInput(input: HTMLInputElement, dir: 'left' | 'right'): boolean {
  const step = Number(input.step) || 1;
  const min = input.min !== '' ? Number(input.min) : 0;
  const max = input.max !== '' ? Number(input.max) : 100;
  const current = Number(input.value);
  const delta = dir === 'right' ? step : -step;
  const next = Math.max(min, Math.min(max, current + delta));
  if (next === current) return true;

  const nativeSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  if (nativeSetter) {
    nativeSetter.call(input, String(next));
  } else {
    input.value = String(next);
  }
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}

function moveSpatialFocus(direction: Direction, scopeSelector?: string) {
  const focusables = getFocusables(scopeSelector);
  if (focusables.length === 0) return;

  const active = document.activeElement as HTMLElement | null;
  if (
    active instanceof HTMLInputElement &&
    active.type === 'range' &&
    (direction === 'left' || direction === 'right')
  ) {
    stepRangeInput(active, direction);
    return;
  }

  if (!active || !focusables.includes(active)) {
    applyGamepadFocus(focusables[0]);
    return;
  }

  const from = active.getBoundingClientRect();
  const fromCx = from.left + from.width / 2;
  const fromCy = from.top + from.height / 2;

  let bestEl: HTMLElement | null = null;
  let bestScore = Infinity;

  for (const el of focusables) {
    if (el === active) continue;
    const to = el.getBoundingClientRect();
    const toCx = to.left + to.width / 2;
    const toCy = to.top + to.height / 2;
    const dx = toCx - fromCx;
    const dy = toCy - fromCy;

    let primary = 0;
    let secondary = 0;

    if (direction === 'right') {
      if (dx <= 6) continue;
      primary = dx;
      secondary = Math.abs(dy);
    } else if (direction === 'left') {
      if (dx >= -6) continue;
      primary = -dx;
      secondary = Math.abs(dy);
    } else if (direction === 'down') {
      if (dy <= 6) continue;
      primary = dy;
      secondary = Math.abs(dx);
    } else if (direction === 'up') {
      if (dy >= -6) continue;
      primary = -dy;
      secondary = Math.abs(dx);
    }

    // Weight off-axis deviation more heavily so rows/columns align cleanly on TVs
    const score = primary + secondary * 2.4;
    if (score < bestScore) {
      bestScore = score;
      bestEl = el;
    }
  }

  if (bestEl) {
    applyGamepadFocus(bestEl);
  }
}

export function useGamepadStatus(paused = false): GamepadStatus {
  const [status, setStatus] = useState<GamepadStatus>({
    connected: false,
    name: '',
    index: -1,
    mapping: '',
    buttonsPressed: [],
    axes: [0, 0, 0, 0],
  });

  useEffect(() => {
    if (paused) return;
    let rafId = 0;
    let lastSig = '';

    const poll = () => {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      const pad = pads.find((p) => p && p.connected) || null;
      if (!pad) {
        if (lastSig !== 'disconnected') {
          lastSig = 'disconnected';
          setStatus({
            connected: false,
            name: '',
            index: -1,
            mapping: '',
            buttonsPressed: [],
            axes: [0, 0, 0, 0],
          });
        }
      } else {
        const pressed: number[] = [];
        pad.buttons.forEach((b, idx) => {
          if (b.pressed || b.value > 0.5) pressed.push(idx);
        });
        const axes = pad.axes.slice(0, 4).map((a) => Math.round(a * 100) / 100);
        const sig = `${pad.index}:${pad.id}:${pressed.join(',')}:${axes.join(',')}`;
        if (sig !== lastSig) {
          lastSig = sig;
          setStatus({
            connected: true,
            name: pad.id,
            index: pad.index,
            mapping: pad.mapping,
            buttonsPressed: pressed,
            axes,
          });
        }
      }
      rafId = requestAnimationFrame(poll);
    };

    rafId = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(rafId);
  }, [paused]);

  return status;
}

export function useGamepadNavigation(options: UseGamepadNavigationOptions) {
  const optionsRef = useRef(options);
  optionsRef.current = options;

  useEffect(() => {
    if (!options.enabled) return;

    const prevButtons = new Map<number, boolean>();
    let lastMoveTime = 0;
    let lastDir: Direction | null = null;

    let rafId = 0;

    const tick = (now: number) => {
      const opts = optionsRef.current;
      if (!opts.enabled || (!opts.scopeSelector && document.querySelector('[role="dialog"]'))) {
        rafId = requestAnimationFrame(tick);
        return;
      }

      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      const pad = pads.find((p) => p && p.connected) || null;
      if (pad) {
        const isPressed = (idx: number) => Boolean(pad.buttons[idx]?.pressed);
        const justPressed = (idx: number) => {
          const curr = isPressed(idx);
          const prev = prevButtons.get(idx) || false;
          prevButtons.set(idx, curr);
          return curr && !prev;
        };

        // Determine directional input from D-Pad (12,13,14,15) or Left Stick (axes 0,1)
        const axX = pad.axes[0] ?? 0;
        const axY = pad.axes[1] ?? 0;
        let dir: Direction | null = null;
        if (isPressed(12) || axY < -0.58) dir = 'up';
        else if (isPressed(13) || axY > 0.58) dir = 'down';
        else if (isPressed(14) || axX < -0.58) dir = 'left';
        else if (isPressed(15) || axX > 0.58) dir = 'right';

        if (dir) {
          const isRange =
            document.activeElement instanceof HTMLInputElement &&
            document.activeElement.type === 'range' &&
            (dir === 'left' || dir === 'right');
          const repeatDelay = dir === lastDir ? (isRange ? 85 : 185) : 0;
          if (dir !== lastDir || now - lastMoveTime >= repeatDelay) {
            moveSpatialFocus(dir, opts.scopeSelector);
            lastMoveTime = now;
            lastDir = dir;
          }
        } else {
          lastDir = null;
        }

        // A button (0) -> click active element
        if (justPressed(0)) {
          const active = document.activeElement as HTMLElement | null;
          if (active && active !== document.body) {
            active.click();
          } else {
            const first = getFocusables(opts.scopeSelector)[0];
            if (first) applyGamepadFocus(first);
          }
        }

        // B button (1) -> back / close
        if (justPressed(1)) {
          opts.onBack?.();
        }

        // X button (2) -> contextual primary/sync action
        if (justPressed(2)) {
          opts.onActionX?.();
        }

        // Y button (3) -> contextual secondary action
        if (justPressed(3)) {
          opts.onActionY?.();
        }

        // LB (4) / RB (5) -> tab switching
        if (justPressed(4)) {
          opts.onPrevTab?.();
        }
        if (justPressed(5)) {
          opts.onNextTab?.();
        }

        // Sync remaining buttons tracked
        for (const idx of [0, 1, 2, 3, 4, 5]) {
          prevButtons.set(idx, isPressed(idx));
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    const clearGpFocus = () => {
      document.querySelectorAll('[data-gp-focus="true"]').forEach((node) => {
        node.removeAttribute('data-gp-focus');
      });
    };
    window.addEventListener('pointerdown', clearGpFocus, { passive: true });

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('pointerdown', clearGpFocus);
      clearGpFocus();
    };
  }, [options.enabled]);
}

export function useInGameMenuChord(
  active: boolean,
  chord: MenuChord,
  onTrigger: () => void
) {
  const triggerRef = useRef(onTrigger);
  triggerRef.current = onTrigger;

  useEffect(() => {
    if (!active) return;

    let holdStart: number | null = null;
    let firedForCurrentHold = false;
    let rafId = 0;

    const poll = (now: number) => {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      const pad = pads.find((p) => p && p.connected);
      if (pad) {
        const b = (idx: number) => Boolean(pad.buttons[idx]?.pressed);
        let chordHeld = false;
        if (chord === 'view_menu') {
          chordHeld = b(8) && b(9);
        } else if (chord === 'l3_r3') {
          chordHeld = b(10) && b(11);
        } else if (chord === 'lb_rb_menu') {
          chordHeld = b(4) && b(5) && b(9);
        }

        if (chordHeld) {
          if (holdStart === null) {
            holdStart = now;
          } else if (!firedForCurrentHold && now - holdStart >= 320) {
            firedForCurrentHold = true;
            triggerRef.current();
          }
        } else {
          holdStart = null;
          firedForCurrentHold = false;
        }
      }
      rafId = requestAnimationFrame(poll);
    };

    rafId = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(rafId);
  }, [active, chord]);
}
