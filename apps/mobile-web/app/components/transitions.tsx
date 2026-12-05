import {
  startTransition,
  addTransitionType,
  ViewTransition,
  createContext,
  useContext,
  useState,
  useRef,
  useLayoutEffect,
  cloneElement,
  type ReactElement,
  type Ref,
  type ReactNode,
} from "react";
import { Link, useNavigate, useLocation, type LinkProps } from "react-router";

const NavigationOrigin = createContext("");
let leavingDetail = false;
export async function navigateAfterActions(action: () => void | Promise<void>) {
  if (leavingDetail) return;
  const actions = /^\/(activities|teams)\/[^/]+$/.test(window.location.pathname)
    ? document.querySelector<HTMLElement>("#form-footer > .wizard-actions") : null;
  if (!actions || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    startTransition(action);
    return;
  }
  leavingDetail = true;
  const origin = window.location.href;
  const historyKey = window.history.state?.key;
  const fade = actions.animate([{opacity: 1}, {opacity: 0}], {duration: 100, easing: "ease-out", fill: "forwards"});
  try {
    await fade.finished;
    // Browser history may have changed while the short exit was running.
    // Do not let a stale click navigate again after the user's newer action.
    if (!actions.isConnected || window.location.href !== origin || window.history.state?.key !== historyKey) return;
    // Keep the outgoing snapshot transparent until its portal is unmounted.
    startTransition(action);
  } catch (error) {
    if (!(error instanceof DOMException && error.name === "AbortError")) throw error;
  } finally {
    leavingDetail = false;
  }
}
export function NavigationMotion({children}: {children: ReactNode}) {
  const location = useLocation();
  const [route, setRoute] = useState({key: location.key, path: location.pathname, from: ""});
  if (route.key !== location.key) setRoute({key: location.key, path: location.pathname, from: route.path});
  return <NavigationOrigin.Provider value={route.from}>{children}</NavigationOrigin.Provider>;
}
export const invitationName = (resource: string) => `invitation-${resource.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
type TextMetrics = {font: number; width: number; height: number; lines: number};
const textSizes = new Map<string, Map<string, TextMetrics>>();
function useInvitationSurface(resource: string) {
  const {pathname} = useLocation();
  return pathname === "/" || pathname === resource;
}
export function InvitationText({resource, part, children, enabled = true}: {resource: string; part: string; children: ReactElement<{ref?: Ref<HTMLElement>}>; enabled?: boolean}) {
  const {pathname} = useLocation();
  const active = enabled && (pathname === "/" || pathname === resource);
  const name = `${part}-${invitationName(resource)}`;
  const node = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (!active || !node.current) return;
    const el = node.current;
    const size = (): TextMetrics => {
      const style = getComputedStyle(el), rect = el.getBoundingClientRect();
      const font = parseFloat(style.fontSize);
      return {font, width: rect.width, height: rect.height, lines: Math.max(1, Math.round(rect.height / (parseFloat(style.lineHeight) || font * 1.4)))};
    };
    const sizes = textSizes.get(name) || new Map<string, TextMetrics>();
    textSizes.set(name, sizes);
    sizes.set(pathname, size());
    // Read again on exit: large-text mode may have changed since mounting.
    return () => { sizes.set(pathname, size()); };
  }, [name, pathname, active]);
  if (!active) return children;
  return <ViewTransition name={name} default="none" share="invitation-text" onShare={instance => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const sizes = textSizes.get(name);
    // A shared callback can come from the exiting instance. Use the committed
    // URL, not that instance's captured pathname, to determine zoom direction.
    const target = window.location.pathname === "/" ? "/" : resource;
    const to = sizes?.get(target);
    if (!to) return;
    const from = sizes?.get(target === "/" ? resource : "/") || to;
    const timing = {duration: 440, easing: "cubic-bezier(.4,0,.2,1)", fill: "both" as const};
    // Fix each raster to its own measured size. Let only a uniform scale change
    // glyph size: stretching a full-width heading box distorts its letters.
    const oldBox = {width: `${from.width}px`, height: `${from.height}px`};
    const newBox = {width: `${to.width}px`, height: `${to.height}px`};
    const old = instance.old.animate([{...oldBox, scale: "1"}, {...oldBox, scale: String(to.font / from.font)}], timing);
    const next = instance.new.animate([{...newBox, scale: String(from.font / to.font)}, {...newBox, scale: "1"}], timing);
    // Different line breaks must not sit over each other for the whole morph.
    const crossesTitle = part === "host" || part === "time";
    const fade = {...timing, duration: crossesTitle ? 440 : 110};
    const oldFade = instance.old.animate(crossesTitle ? [{opacity: 1}, {opacity: 0, offset: .35}, {opacity: 0}] : [{opacity: 1}, {opacity: 0}], fade);
    const newFade = instance.new.animate(crossesTitle ? [{opacity: 0}, {opacity: 0, offset: .85}, {opacity: 1}] : [{opacity: 0}, {opacity: 1}], fade);
    return () => {old.cancel(); next.cancel(); oldFade.cancel(); newFade.cancel();};
  }}>{cloneElement(children, {ref: node})}</ViewTransition>;
}
export function InvitationTitle({resource, children}: {resource: string; children: ReactElement<{ref?: Ref<HTMLElement>}>}) {
  return <InvitationText resource={resource} part="title">{children}</InvitationText>;
}
export function InvitationBadge({resource, children}: {resource: string; children: ReactNode}) {
  const active = useInvitationSurface(resource);
  if (!active) return <>{children}</>;
  return <ViewTransition name={`badge-${invitationName(resource)}`} default="none" share="invitation-badge">{children}</ViewTransition>;
}
export function InvitationPanelContent({resource, children, enabled = true}: {resource: string; children: ReactNode; enabled?: boolean}) {
  const active = useInvitationSurface(resource);
  if (!enabled || !active) return <>{children}</>;
  return <ViewTransition name={`panel-content-${invitationName(resource)}`} default="none" share="invitation-panel-content">{children}</ViewTransition>;
}
export function InvitationPanel({resource, rail = false}: {resource: string; rail?: boolean}) {
  const active = useInvitationSurface(resource);
  const surface = <span aria-hidden="true" className={`invitation-panel-surface${rail ? " is-rail" : ""}`} />;
  if (!active) return surface;
  return <ViewTransition name={`panel-${invitationName(resource)}`} default="none" share="invitation-panel" onShare={instance => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const closing = window.location.pathname === "/";
    const horizontalRail = window.matchMedia("(max-width: 350px)").matches || document.documentElement.classList.contains("large-text");
    const line = getComputedStyle(document.documentElement).getPropertyValue("--line").trim();
    const railFrame = {borderRadius: horizontalRail ? "16px 16px 0 0" : "16px 0 0 16px", borderTopColor: "transparent", borderLeftColor: "transparent", borderBottomColor: horizontalRail ? line : "transparent", borderRightColor: horizontalRail ? "transparent" : line};
    const panelFrame = {borderRadius: "16px", borderTopColor: line, borderLeftColor: line, borderBottomColor: line, borderRightColor: line};
    const animation = instance.group.animate(closing ? [panelFrame, railFrame] : [railFrame, panelFrame], {duration: 440, easing: "cubic-bezier(.4,0,.2,1)", fill: "both"});
    return () => animation.cancel();
  }}>{surface}</ViewTransition>;
}

export function PageTransition({ children }: { children: ReactNode }) {
  const location = useLocation();
  const from = useContext(NavigationOrigin);
  const detail = /^\/(activities|teams)\/[^/]+$/.test(location.pathname);
  const closingInvitation = location.pathname === "/" && /^\/(activities|teams)\/[^/]+$/.test(from);
  return (
    <ViewTransition
      key={location.pathname}
      name={detail ? invitationName(location.pathname) : undefined}
      share="invitation-sheet"
      default="none"
      enter={{
        "invitation-open": "none",
        "nav-forward": "basic-page",
        "nav-back": "basic-page",
        lateral: "basic-page",
        default: closingInvitation ? "invitation-surrounding" : "basic-page",
      }}
      exit={{
        "invitation-open": "invitation-surrounding",
        "nav-forward": "basic-page",
        "nav-back": "basic-page",
        lateral: "basic-page",
        default: "basic-page",
      }}
    >
      <div className="route-page">{children}</div>
    </ViewTransition>
  );
}
export function AppLink({ onClick, invitation = false, ...props }: LinkProps & {invitation?: boolean}) {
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
        void navigateAfterActions(() => {
          addTransitionType(invitation ? "invitation-open" : ["/", "/start", "/me"].includes(String(props.to)) ? "lateral" : "nav-forward");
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

// Names are resource-specific, never based on a reused artwork URL.
export function CoverTransition({resource, children}: {resource: string; children: ReactNode}) {
  const sheet = useInvitationSurface(resource);
  if (!sheet) return <>{children}</>;
  return <ViewTransition name={`cover-${resource.replace(/[^a-zA-Z0-9_-]/g, "-")}`} default="none" share="invitation-cover">{children}</ViewTransition>;
}
