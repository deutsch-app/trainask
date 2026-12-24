import { Component, type ReactNode } from "react";
import { Button } from "./Button.tsx";
import { T } from "./T.tsx";

/** One broken part never takes the others with it. Try again draws it anew. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError(): { failed: boolean } { return { failed: true }; }
  override render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return <div role="alert"><p className="hint"><T k="err.generic" /></p><Button onClick={() => this.setState({ failed: false })}><T k="err.again" /></Button></div>;
  }
}
