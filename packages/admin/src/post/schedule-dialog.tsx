import { FormDialog } from '../ui/form-dialog.tsx';

interface ScheduleDialogProps {
  /** Daha önce seçilmiş tarih. */
  readonly current: string | null;
  readonly onSubmit: (publishedAt: string) => void;
  readonly onClose: () => void;
}

export function ScheduleDialog({ current, onSubmit, onClose }: ScheduleDialogProps) {
  return (
    <FormDialog
      title="Zamanla"
      fields={[
        {
          name: 'date',
          label: 'Yayın tarihi',
          hint: 'Bu bilgisayarın saatine göre. Yazı en geç beş dakika içinde yayınlanır.',
          type: 'datetime-local',
        },
      ]}
      initial={{ date: toLocalInput(current ? new Date(current) : tomorrowMorning()) }}
      onSubmit={({ date = '' }) => {
        onClose();
        onSubmit(new Date(date).toISOString());
      }}
      onClose={onClose}
    />
  );
}

function tomorrowMorning(): Date {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  date.setHours(9, 0, 0, 0);
  return date;
}

/** `datetime-local` alanının beklediği yerel saat: `2026-01-31T09:00`. */
function toLocalInput(date: Date): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}
