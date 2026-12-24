import { expect, test } from "vitest";
import { problems } from "./imports.ts";

const page = "web/src/features/trip/Trip.tsx";
const wrong = (file: string, text: string) => problems(file, text).length;

test("imports go one way only", () => {
  expect(wrong("web/src/core/trip.ts", 'import { x } from "../app/api.ts";')).toBe(1);
  expect(wrong("web/src/app/api.ts", 'import { x } from "../ui/Toast.tsx";')).toBe(1);
  expect(wrong("web/src/ui/Dialog.tsx", 'import { x } from "../features/ride/index.ts";')).toBe(1);
  expect(wrong(page, 'import { x } from "../../app/App.tsx";')).toBe(1);
  expect(wrong("shared/vehpos.ts", 'import { x } from "../web/src/core/geo.ts";')).toBe(1);
  expect(wrong("web/src/app/App.tsx", 'import { x } from "../features/ride/index.ts";\nconst y = lazy(() => import("../features/trip/index.ts"));')).toBe(0);
  expect(wrong(page, 'import {\n  x,\n  y,\n} from "../../core/trip.ts";\nimport type { Z } from "../../app/stores/ride.ts";')).toBe(0);
});

test("another feature only through its index.ts, also when loaded later", () => {
  expect(wrong(page, 'import { x } from "../ride/index.ts";\nimport { y } from "./logic.ts";')).toBe(0);
  expect(wrong(page, 'import { x } from "../ride/engine.ts";')).toBe(1);
  expect(wrong(page, 'const f = () => import("../map/map.ts");')).toBe(1);
  expect(wrong(page.replace(".tsx", ".test.tsx"), 'import { x } from "../ride/engine.ts";')).toBe(0);
});

test("endings, texts and colours", () => {
  expect(wrong(page, 'import { x } from "./logic";')).toBe(1);
  expect(wrong(page, 'import { t } from "../../core/i18n/index.ts";')).toBe(1);
  expect(wrong(page, 'import { type TextKey, getLang } from "../../core/i18n/index.ts";')).toBe(0);
  expect(wrong("web/src/features/trip/Trip.module.css", ".a{color:#fff}\n.b{color:rgb(255 0 0/.5)}\n.c{color:rgb(var(--white)/.5)}\n#head{color:var(--ink)}")).toBe(2);
  expect(wrong("web/src/ui/tokens.css", ":root{--ink:#fff}")).toBe(0);
});

test("functions that older phones don't have are found in the page, not in tests or on the server", () => {
  for (const code of ["[].toSorted()", "[].toSpliced(1)", "AbortSignal.any([])"]) expect(wrong("web/src/core/x.ts", code), code).toBe(1);
  for (const file of ["server/x.ts", "web/src/core/x.test.ts"]) expect(wrong(file, "[].toSorted()"), file).toBe(0);
});
