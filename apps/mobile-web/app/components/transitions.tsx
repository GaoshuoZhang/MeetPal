import {
  startTransition,
  addTransitionType,
  ViewTransition,
  type ReactNode,
} from "react";
import { Link, useNavigate, type LinkProps } from "react-router";

export function PageTransition({ children }: { children: ReactNode }) {
  return (
    <ViewTransition
      default="none"
      enter={{
        "nav-forward": "nav-forward",
        "nav-back": "nav-back",
        lateral: "fade-in",
        default: "none",
      }}
      exit={{
        "nav-forward": "nav-forward",
        "nav-back": "nav-back",
        lateral: "fade-out",
        default: "none",
      }}
    >
      <div className="route-page">{children}</div>
    </ViewTransition>
  );
}
export function AppLink({ onClick, ...props }: LinkProps) {
  const navigate = useNavigate();
  return (
    <Link
      {...props}
      prefetch="intent"
      onClick={(event) => {
        onClick?.(event);
        if (
          event.defaultPrevented ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey ||
          props.target ||
          props.reloadDocument
        )
          return;
        event.preventDefault();
        startTransition(() => {
          addTransitionType("nav-forward");
          return navigate(props.to, {
            replace: props.replace,
            state: props.state,
          });
        });
      }}
    />
  );
}
export function SharedImage({
  id,
  src,
  alt,
  className,
  loading = "lazy",
  width = src.endsWith("/coast.webp") ? 1536 : 510,
  height = src.endsWith("/coast.webp") ? 456 : 564,
}: {
  id: string;
  src: string;
  alt: string;
  className?: string;
  loading?: "eager" | "lazy";
  width?: number;
  height?: number;
}) {
  // Capture illustrations with their page. A separate morph cuts a transparent
  // hole in both page snapshots and competes with their sequential reveal.
  return (
    <img
      data-resource-image={id}
      className={className}
      src={src}
      alt={alt}
      width={width}
      height={height}
      loading={loading}
      decoding="async"
    />
  );
}
