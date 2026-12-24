import { Fragment } from "react";

/** "Frankfurt(Main)Hbf" has no place to break: it gets one at each bracket and slash, else a narrow line would cut it off or break it anywhere. */
export const Breakable = ({ name }: { name: string }) => <>{name.split(/(?=\()|(?<=[)/])/).map((part, i) => <Fragment key={i}>{i > 0 && <wbr />}{part}</Fragment>)}</>;
