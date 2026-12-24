import css from "./Loading.module.css";

/** Grey panes while something loads. text: read out by screen readers, and shown in the first one. */
export const Loading = ({ text, rows = 3 }: { text?: string; rows?: number }) => (
  <div>{Array.from({ length: rows }, (_, i) => <div key={i} className={css.pane}>{i === 0 && text && <p role="status">{text}</p>}</div>)}</div>
);
