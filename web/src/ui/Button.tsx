import type { ButtonHTMLAttributes } from "react";
import { cx } from "./cx.ts";
import { Icon, type IconName } from "./Icon.tsx";
import css from "./Button.module.css";

type Native = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "type">;

/** main: the one yellow action of a screen. quiet: no frame. link: underlined text. */
export interface ButtonProps extends Native { look?: "normal" | "main" | "quiet" | "link"; wide?: boolean; icon?: IconName; submit?: boolean }
export function Button({ look = "normal", wide, icon, submit, className, children, ...rest }: ButtonProps) {
  return (
    <button {...rest} type={submit ? "submit" : "button"} className={cx(look === "link" ? css.link : css.btn, look === "main" && css.main, look === "quiet" && css.quiet, wide && css.wide, className)}>
      {icon && <Icon name={icon} size={20} />}{children}
    </button>
  );
}

/** A round button with only a symbol: `label` says what it does. */
export function IconButton({ icon, label, size = 24, submit, className, ...rest }: Native & { icon: IconName; label: string; size?: number; submit?: boolean }) {
  return <button {...rest} type={submit ? "submit" : "button"} aria-label={label} className={cx(css.round, className)}><Icon name={icon} size={size} /></button>;
}

/** A wish that can be on or off (`on` set), or a suggestion to tap (`on` left out). */
export function Chip({ on, className, children, ...rest }: Native & { on?: boolean }) {
  return <button {...rest} type="button" aria-pressed={on} className={cx(css.chip, className)}>{children}</button>;
}
