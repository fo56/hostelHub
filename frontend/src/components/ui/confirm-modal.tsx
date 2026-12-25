import { Button } from './button'
import { Modal } from './modal'

interface ConfirmModalProps {
  isOpen: boolean
  onClose: () => void
  onConfirm: () => void
  title: string
  message: string
  confirmLabel: string
  confirmClassName?: string
}

export function ConfirmModal({ isOpen, onClose, onConfirm, title, message, confirmLabel, confirmClassName }: ConfirmModalProps) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title}>
      <div className="p-6">
        <p className="text-body text-ink mb-6">{message}</p>
        <div className="flex justify-end gap-3">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={onConfirm} className={confirmClassName}>{confirmLabel}</Button>
        </div>
      </div>
    </Modal>
  )
}
