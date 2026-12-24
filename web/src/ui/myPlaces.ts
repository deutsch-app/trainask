import { create } from "zustand";
import { storage, type MyPlaces } from "../core/storage.ts";
import type { PlaceName } from "./panels.ts";

/** Your addresses for "home" and "work". */
export const useMyPlaces = create<{ places: MyPlaces }>()(() => ({ places: storage.get("places") }));

/** An empty address deletes it. */
export function setMyPlace(name: PlaceName, address: string): void {
  const places = { ...useMyPlaces.getState().places };
  if (address) places[name] = address; else delete places[name];
  useMyPlaces.setState({ places });
  storage.set("places", places);
}
