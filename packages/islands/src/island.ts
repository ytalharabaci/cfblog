export type Labels = Readonly<Record<string, string>>;

/** Her island dosyasının dışa açtığı işlev. */
export type Mount = (element: HTMLElement, labels: Labels) => void;

export function createButton(label: string, onClick: (button: HTMLButtonElement) => void) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.addEventListener('click', () => onClick(button));
  return button;
}
