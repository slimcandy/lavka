// Все иконки — инлайновые SVG, 20×20, обводка текущим цветом.

interface IconProps {
  class?: string;
}

function Svg({
  class: className,
  children,
}: IconProps & { children: preact.ComponentChildren }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      class={className}
    >
      {children}
    </svg>
  );
}

export function PlusIcon({ class: className }: IconProps) {
  return (
    <Svg class={className}>
      <path d="M12 5v14M5 12h14" />
    </Svg>
  );
}

export function MinusIcon({ class: className }: IconProps) {
  return (
    <Svg class={className}>
      <path d="M5 12h14" />
    </Svg>
  );
}

export function CartIcon({ class: className }: IconProps) {
  return (
    <Svg class={className}>
      <circle cx="9" cy="20" r="1.5" />
      <circle cx="18" cy="20" r="1.5" />
      <path d="M2 3h3l2.6 12.4a1 1 0 0 0 1 .8h9.7a1 1 0 0 0 1-.8L21 7H6" />
    </Svg>
  );
}

export function BubbleIcon({ class: className }: IconProps) {
  return (
    <Svg class={className}>
      <path d="M21 12a8 8 0 0 1-8 8H4l2.4-2.9A8 8 0 1 1 21 12z" />
    </Svg>
  );
}

export function PlaneIcon({ class: className }: IconProps) {
  return (
    <Svg class={className}>
      <path d="M22 2 11 13" />
      <path d="M22 2 15 22l-4-9-9-4 20-7z" />
    </Svg>
  );
}

export function CrossIcon({ class: className }: IconProps) {
  return (
    <Svg class={className}>
      <path d="M6 6l12 12M18 6 6 18" />
    </Svg>
  );
}
