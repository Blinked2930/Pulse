import React from 'react';
import { TriangleAlert } from 'lucide-react';
import { Overlay } from './Overlay';

export interface ConfirmState {
  isOpen: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => void;
}

export const ConfirmDialog: React.FC<{ state: ConfirmState | null; onClose: () => void }> = ({
  state,
  onClose,
}) => {
  if (!state?.isOpen) return null;

  return (
    <Overlay onClose={onClose} label={state.title}>
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center shrink-0">
          <TriangleAlert className="w-5 h-5 text-rose-500" />
        </div>
        <div className="flex-1 min-w-0">
          <h3 className="text-base font-bold text-slate-900">{state.title}</h3>
          <p className="text-xs text-slate-500 mt-1 leading-relaxed">{state.message}</p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 pt-1">
        <button
          type="button"
          onClick={onClose}
          className="py-3 rounded-2xl bg-white border border-slate-200 text-slate-600 text-xs font-semibold cursor-pointer hover:bg-slate-50 transition-colors"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={() => {
            state.onConfirm();
            onClose();
          }}
          className="py-3 rounded-2xl bg-rose-600 text-white text-xs font-bold cursor-pointer hover:bg-rose-700 transition-colors"
        >
          {state.confirmLabel}
        </button>
      </div>
    </Overlay>
  );
};
