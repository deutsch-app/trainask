import { Component, createRef, type ReactNode } from "react";

/** When the row or button with the focus disappears, the first row gets it, or else the button marked data-main: a keyboard never falls off the card. */
export class KeepFocus extends Component<{ children: ReactNode }> {
  private readonly box = createRef<HTMLDivElement>();
  override getSnapshotBeforeUpdate(): boolean { return this.box.current?.contains(document.activeElement) ?? false; }
  override componentDidUpdate(_props: unknown, _state: unknown, inside: boolean): void {
    const box = this.box.current;
    if (inside && box && !box.contains(document.activeElement)) (box.querySelector<HTMLElement>("[data-row]") ?? box.querySelector<HTMLElement>("[data-main]"))?.focus({ preventScroll: true });
  }
  override render(): ReactNode { return <div ref={this.box}>{this.props.children}</div>; }
}
