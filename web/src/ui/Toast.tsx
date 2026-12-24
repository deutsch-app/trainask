import { cx } from "./cx.ts";
import { Icon } from "./Icon.tsx";
import { hideToast, useToast } from "./toast.ts";
import css from "./Toast.module.css";

/** Once, in the app shell. The box itself is always there: some screen readers only read what appears inside a known one. */
export function Toast() {
  const { message } = useToast();
  return (
    <div role="alert">
      {message && (
        // a tap anywhere takes it away; its own button is the only thing a keyboard needs to reach
        // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
        <div key={message.id} className={cx(css.toast, css[message.level], message.action && css.withAction)} onClick={hideToast}>
          <Icon name={message.level === "good" ? "check" : "alert"} size={22} />
          <span>{message.text}</span>
          {message.action && <button type="button" onClick={message.action.run}>{message.action.label}</button>}
        </div>
      )}
    </div>
  );
}
