// Inline SVG иконки 20x20
import { type JSX } from "preact";

function Icon(props: JSX.SVGAttributes<SVGSVGElement>) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="20"
      height="20"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      {...props}
    />
  );
}

export function PlusIcon(props: JSX.SVGAttributes<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <line x1="10" y1="4" x2="10" y2="16" />
      <line x1="4" y1="10" x2="16" y2="10" />
    </Icon>
  );
}

export function MinusIcon(props: JSX.SVGAttributes<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <line x1="4" y1="10" x2="16" y2="10" />
    </Icon>
  );
}

export function CartIcon(props: JSX.SVGAttributes<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <circle cx="8" cy="18" r="1" />
      <circle cx="16" cy="18" r="1" />
      <path d="M2 2h3l2.5 11h9L17 6H6" />
    </Icon>
  );
}

export function ChatBubbleIcon(props: JSX.SVGAttributes<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <path d="M18 12a8 8 0 0 1-8 8H6l-3 3v-3a8 8 0 1 1 15-5Z" />
      <circle cx="8" cy="10" r="1" fill="currentColor" stroke="none" />
      <circle cx="12" cy="10" r="1" fill="currentColor" stroke="none" />
      <circle cx="16" cy="10" r="1" fill="currentColor" stroke="none" />
    </Icon>
  );
}

export function PaperPlaneIcon(props: JSX.SVGAttributes<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <path d="m22 2-7 20-4-9-9-4Z" />
      <path d="M22 2 11 13" />
    </Icon>
  );
}

export function XIcon(props: JSX.SVGAttributes<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <line x1="5" y1="5" x2="15" y2="15" />
      <line x1="15" y1="5" x2="5" y2="15" />
    </Icon>
  );
}
