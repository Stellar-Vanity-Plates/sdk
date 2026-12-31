# Independent reference revision: svp-1

The original capture commit and file hashes remain in `webapp.json`. Its
`recipeRevision` records the deliberate September 18, 2026 revision approved
before Mainnet. These files are an independent implementation of the public
recipe, not a snapshot of the currently deployed webapp.

Changes: common Colibri hue (byte 2), fixed ink 80%/23%, font byte 7 low two
bits, finish byte 8 low two bits, rarity low five bits of bytes 9–15. Both use
Registration, Rally condensed, Coach script and Garage slab. G adds only the
slab CSS treatment using the already bundled Alfa Slab One font. Existing plate
geometry, identicon pixels and rarity effects remain.

The independent reference continues using its own StrKey decoding and trait
functions; it must not import SDK trait helpers. The legacy texture/paint
selectors inside the captured reference do not participate in canonical plate
rendering and are not part of svp-1. Their historical code is preserved.

The SDK source has its own implementation and tests require exact pixel parity
across 160 combinations plus edge cases. Regenerated SVG expectations contain
all 195 cases. Future edits to this reference require an intentional design
change, documented inputs, updated provenance and complete parity validation.

## December 31, 2026 · Rendering correction in SDK 0.6.1

The captured theme's base contract rules took precedence over the shared rarity
and insignia rules. The reference now scopes those existing selectors to the
contract stage so the original rim palette, metallic text, badge and sideband
spacing take effect. The historical capture hashes are unchanged. Only the
revised `public/account-plates.css` hash changes. Trait derivation, addresses,
lettering choices, colors and the svp-1 recipe are unchanged.

The SDK separately sizes inline G faces as blocks and caps picker address text
relative to its container. Browser tests check computed colors, text clipping,
alignment and geometry independently of the reference images.

The reference SVG wrapper preserves the CSS specificity of the original HTML and
body elements so it exercises the same cascade as the HTML page.

## December 31, 2026 · Badge spacing in SDK 0.6.2

The badge divider stays at 73 percent of the inner face. The address now has a
row below it, independent of the word height. The extra clearance above the
divider accounts for the rotated script on small account plates. This updates
only the revised account stylesheet and leaves every trait and color unchanged.
Browser checks measure the divider against both the word and the address in
standard, full-length and picker presentations.
