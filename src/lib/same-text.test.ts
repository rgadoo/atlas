import { expect, it } from "vitest";
import { hasText, sameText } from "./same-text";

it("searches for % and _ as they are written", () => {
  expect(sameText("john_smith").equals).toBe("john\\_smith");
  expect(hasText("100%").contains).toBe("100\\%");
  expect(sameText("a\\b").equals).toBe("a\\\\b");
});
