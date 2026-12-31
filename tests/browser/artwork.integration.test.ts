import { assert, assertEquals } from "@std/assert";
import { chromium } from "playwright";
import { renderResolvedPlateHtml } from "@/rendering/local/index.ts";
import { plateSharedCss } from "@/rendering/styles/index.ts";
import { svgFixtures } from "@tools/quality/svg-fixtures.ts";

// Independent visual invariants. Pixel agreement between renderers cannot
// detect a cascade error they all inherited from the same stylesheet.
const rims: Record<string, string> = {
  standard: "rgb(181, 172, 135)",
  registered: "rgb(137, 158, 154)",
  foil: "rgb(176, 187, 198)",
  aurora: "rgb(181, 168, 202)",
  pole: "rgb(186, 148, 72)",
};

Deno.test("all G and C finishes retain their rim, lettering and readable area", async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ reducedMotion: "reduce" });
    const matrix = svgFixtures.filter((item) => item.coverage === "traits");
    assertEquals(matrix.length, 160);
    for (
      const [picker, full] of [[false, false], [false, true], [
        true,
        false,
      ]] as const
    ) {
      const markup = matrix.map(({ input }) =>
        renderResolvedPlateHtml(
          full ? { ...input, suffixLength: 56 } : input,
          { variant: picker ? "picker" : "display", inline: picker },
        )
      );
      await page.setContent(
        `<!doctype html><style>${plateSharedCss}body{width:320px;margin:0}</style>${
          markup.join("")
        }`,
      );
      const rows = await page.evaluate(async () => {
        await document.fonts.ready;
        return Array.from(document.querySelectorAll('[role="img"]'), (face) => {
          const word = face.querySelector(
            ".plate-rarity-word,.account-plate-word",
          )!;
          const address = face.querySelector("code,.account-plate-address")!;
          const frame = face.getBoundingClientRect();
          const style = getComputedStyle(word);
          const badge = face.querySelector(
            '.plate-insignia[data-insignia-finish="badge"]',
          );
          const divider = badge && getComputedStyle(badge, "::after");
          const line = badge && divider
            ? badge.getBoundingClientRect().top + parseFloat(divider.top)
            : null;
          const text = document.createRange();
          text.selectNodeContents(address);
          function bounds(el: Element) {
            const range = document.createRange();
            range.selectNodeContents(el);
            const rect = range.getBoundingClientRect();
            return {
              left: (rect.left - frame.left) / frame.width,
              right: (rect.right - frame.left) / frame.width,
            };
          }
          return {
            clearDivider: line === null || (
              word.getBoundingClientRect().bottom <= line &&
              line + parseFloat(divider!.borderTopWidth) <=
                text.getBoundingClientRect().top
            ),
            width: frame.width,
            ratio: frame.width / frame.height,
            rim: getComputedStyle(face).borderTopColor,
            gradient: style.backgroundImage.startsWith("linear-gradient("),
            clip: style.backgroundClip,
            transparent: style.color === "rgba(0, 0, 0, 0)",
            shadow: style.textShadow,
            word: bounds(word),
            address: bounds(address),
          };
        });
      });
      assertEquals(rows.length, matrix.length);
      for (const [index, row] of rows.entries()) {
        const { id, expected } = matrix[index];
        const label = `${id}, picker=${picker}, full=${full}`;
        assertEquals(row.width, picker ? 160 : 320, label);
        assert(Math.abs(row.ratio - 2.9) < 0.01, label);
        assertEquals(row.rim, rims[expected.rarity], label);
        assert(row.clearDivider, label + " overlaps the badge divider");
        const metallic = ["foil", "aurora", "pole"].includes(expected.rarity);
        assertEquals(row.transparent, metallic, label);
        assertEquals(row.gradient, metallic, label);
        if (metallic) {
          assertEquals(row.clip, "text", label);
          assertEquals(row.shadow, "none", label);
        }
        const offset = ["badge", "sideband"].includes(expected.finish);
        for (const bounds of [row.word, row.address]) {
          assert(
            bounds.left >= (offset ? 0.18 : 0) && bounds.right <= 1,
            label,
          );
          const center = (bounds.left + bounds.right) / 2;
          assert(Math.abs(center - (offset ? 0.585 : 0.5)) < 0.02, label);
        }
      }
    }
    // In forced colors, a gradient is suppressed by the browser. Leave the
    // system text color unfiltered on both light and dark palettes.
    await page.emulateMedia({ forcedColors: "active" });
    const filtered = await page.locator(
      ".plate-rarity-word,.account-plate-word",
    ).evaluateAll(
      (words) =>
        words.filter((word) => {
          const style = getComputedStyle(word);
          return style.color === "rgba(0, 0, 0, 0)" || style.filter !== "none";
        }).length,
    );
    assertEquals(filtered, 0);
  } finally {
    await browser.close();
  }
});
