import { create } from "zustand";
import type { StationAnswer, StationKind, StationTrain } from "../../../../shared/contracts.ts";
import { storage } from "../../core/storage.ts";
import type { Guest } from "./guest.ts";
import type { Picture, Pointed } from "./picture.ts";

export interface StationState {
  kind: StationKind;
  data: StationAnswer | null;
  /** trains pulling out that the newest answer no longer has */
  leaving: StationTrain[];
  /** stays while other trains of the same station are loading */
  name: string;
  /** another station or kind is on its way: the old picture fades */
  loading: boolean;
  failure: { offline: boolean; text: string } | null;
  showAll: boolean;
  /** computers: the station of your search, instead of your own */
  guest: Guest | null;
  /** the result you point at */
  wished: Pointed | null;
  picture: Picture | null;
  /** counts the stations shown: a new one gets new lanes */
  round: number;
}
/** Only engine.ts writes it. */
export const useStation = create<StationState>()(() => ({
  kind: storage.get("stationKind"), data: null, leaving: [], name: "", loading: false, failure: null, showAll: false, guest: null, wished: null, picture: null, round: 0,
}));
