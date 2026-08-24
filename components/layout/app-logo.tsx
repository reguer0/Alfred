import { cn } from "@/lib/utils";

const ASPECT_RATIO = 1122 / 1402;

interface AppLogoProps {
  /** Altura en píxeles del logo. */
  size?: number;
  className?: string;
}

export function AppLogo({ size = 36, className }: AppLogoProps) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/alfred-logo.png"
      alt="Logotipo de Alfred"
      width={Math.round(size * ASPECT_RATIO)}
      height={size}
      className={cn(
        "rounded-lg object-contain drop-shadow-[0_0_14px_oklch(0.87_0.17_92/0.35)]",
        className
      )}
    />
  );
}
