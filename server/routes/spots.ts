// POST /api/spots: the places in the question, shown while you type.

import type { SpotsAnswer } from "../../shared/contracts.ts";
import * as check from "../check.ts";
import { markPlaces } from "../understand/spotsAround.ts";

export const spots = (body: check.Sent<"/api/spots">): Promise<SpotsAnswer> =>
  markPlaces((typeof body.text === "string" ? body.text : "").slice(0, 200), check.position(body)); // not trimmed: the marks count its letters
