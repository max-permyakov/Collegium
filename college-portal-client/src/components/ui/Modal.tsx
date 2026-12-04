import { useEffect, useRef, type ReactNode } from 'react';

interface ModalProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}

export function Modal({ title, onClose, children, wide = false }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    const trigger = document.activeElement;
    dialog?.showModal();
    return () => {
      dialog?.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, []);

  return (
    <dialog ref={ref} aria-label={title} onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}
      className={`fixed inset-0 m-auto max-h-[92dvh] w-[calc(100%_-_2rem)] ${wide ? "max-w-4xl" : "max-w-md"} overflow-y-auto rounded-2xl bg-transparent text-dark-text backdrop:bg-black/70`}>
      <div
        className={`w-full ${wide ? 'max-w-4xl' : 'max-w-md'} mx-auto rounded-2xl border border-dark-border bg-dark-card shadow-2xl`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-dark-border">
          <h2 className="font-semibold text-dark-text">{title}</h2>
          <button
            className="w-8 h-8 rounded-full text-dark-textMuted hover:text-dark-text hover:bg-dark-border transition-colors flex items-center justify-center"
            onClick={onClose}
            aria-label="Закрыть"
          >
            ✕
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </dialog>
  );
}
