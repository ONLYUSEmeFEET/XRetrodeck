import { Gamepad2 } from 'lucide-react';
import type { GamepadStatus } from '../hooks/useGamepadNavigation';

interface ControllerFooterHintProps {
  gamepad: GamepadStatus;
  hintX?: string;
  hintY?: string;
}

export function ControllerFooterHint({ gamepad, hintX, hintY }: ControllerFooterHintProps) {
  return (
    <footer className="sticky bottom-0 z-20 border-t border-white/10 bg-[#0D1014]">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 px-6 lg:px-10 py-2.5 text-xs text-slate-400">
        <div className="flex items-center gap-2.5 min-w-0">
          <Gamepad2 className={`h-4 w-4 shrink-0 ${gamepad.connected ? 'text-emerald-400' : 'text-slate-500'}`} />
          <span className="truncate">
            {gamepad.connected
              ? `Controller: ${gamepad.name}`
              : 'Press any Xbox button to wake controller · Mouse & keyboard ready'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-4 font-mono-tabular text-slate-300">
          <span>A Select</span>
          <span aria-hidden="true" className="text-slate-600">·</span>
          <span>B / Esc Back</span>
          {hintX && (
            <>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span>X {hintX}</span>
            </>
          )}
          {hintY && (
            <>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span>Y {hintY}</span>
            </>
          )}
          <span aria-hidden="true" className="text-slate-600">·</span>
          <span>LB / RB · Alt+1–5 Tabs</span>
        </div>
      </div>
    </footer>
  );
}
