# Vanity Plates SDK

Display Stellar Vanity Plates in your application, render and export their
artwork, validate addresses, read display settings, find vanity addresses, and
call the plate contracts.

The SDK supports **G plates** for Stellar accounts and **C plates** for
contracts. It provides TypeScript APIs built on Colibri, independently of the
Vanity Plates backend. Farming runs locally. Display lookup uses your
RPC/network configuration; transaction signing remains explicit.

## What it ships

| Capability                                                          | Included APIs                                                               |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| [Add plates to your UI](#add-plates-to-your-ui)                     | A web component and a React component with SSR support                      |
| [Render and export plates](#render-and-export-plates)               | Shared plate model, HTML/CSS, SVG and PNG rendering                         |
| [Validate addresses and suffixes](#validate-addresses-and-suffixes) | G/C checksum validation, suffix normalization and abbreviation              |
| [Read account display settings](#read-account-display-settings)     | RPC metadata reads, suffix parsing and consistent fallback labels           |
| [Find vanity addresses](#find-vanity-addresses)                     | Account keypair farming, contract salt farming, derivation and verification |
| [Call the protocol](#call-the-protocol)                             | Typed NFT, Deployer, Marketplace, Treasury and RBAC clients                 |

Examples use the SDK's public imports. Install a released version with
`deno add jsr:@vanity-plates/sdk`. For unreleased changes, see
[using the source package](#using-the-source-package) to resolve these imports
from a local checkout in a Deno application.

## Add plates to your UI

Use the same input rules across the web component, React and image exports:

| Input                       | Display behavior                                                |
| --------------------------- | --------------------------------------------------------------- |
| `rpcUrl` or `networkConfig` | Look up the configured ending on chain.                         |
| Only `suffixLength`         | Show that many characters from the end of the address, locally. |
| Neither                     | Use the standard first-six/last-six abbreviation.               |

The count is optional and accepts integers from 1 to 56. Invalid counts also
abbreviate. Display APIs accept counts, never a custom word. When a network is
provided, on-chain metadata takes precedence over `suffixLength`; absent or
invalid metadata abbreviates. Lookup failures remain errors.

G addresses use `config.svp.gchar`. C addresses use the NFT collection's
`get_plate`, retaining display information after NFT redemption/deployment. This
lookup identifies a recorded claim; it does not prove current ownership. The SDK
selects the collection by network passphrase and accepts an `nftContractId`
override. Testnet has a bundled collection; **Mainnet is a placeholder for now**
and needs an override for C-plate lookup. Account lookups work on either network
without an NFT collection.

Provide either `rpcUrl` or `networkConfig`, not both. With a URL, the SDK
discovers the network via RPC `getNetwork`; it does not infer the network from
the hostname.

### Web component

Register `<vanity-plate>` in any browser application. It ships reactive
attributes, accessible address labels, optional hover animations and reduced
motion support.

<!-- deno-check -->

```ts
import { registerVanityPlate } from "@vanity-plates/sdk/web";

registerVanityPlate(); // Call in the browser; importing is SSR-safe.
```

```html
<vanity-plate
  address="CDBTZHETZ3Q55ZRQERCW4SVR3KCGZSGQ3WWSTJ2GDO4JH3KKNYUPBEAT"
  rpc-url="https://soroban-testnet.stellar.org"
  animated
></vanity-plate>
```

Set the host width in CSS; the component preserves the plate's aspect ratio. Set
`suffix-length="6"` for an offline count, or omit both for abbreviation.
`nft-contract-id` overrides the collection. A Colibri configuration can also be
assigned to the element's `networkConfig` property. Pending lookups abbreviate
and set `aria-busy`; failures dispatch `plate-error` while preserving the
fallback. Without `animated`, the plate stays still even on hover. Use
`variant="compact"` or `variant="picker"` and the `inline` attribute for the
same presentation modes as React. Unknown variant attributes use display.

### React

Use the `Plate` component with the same plate inputs and appearance. The React
adapter supports server rendering, accessible labels and the web renderer's
animations.

<!-- deno-check -->

```tsx
import { Plate, type PlateProps } from "@vanity-plates/sdk/react";
import { PlateStyles } from "@vanity-plates/sdk/react/styles";

// Mount once at the document root, including for SSR.
export const AppPlateStyles = () => <PlateStyles />;

export function AccountBadge(
  props: PlateProps,
) {
  return (
    <Plate
      {...props}
      animated
      style={{ maxWidth: 480 }}
    />
  );
}
```

`AccountBadge` is an application wrapper around the single SDK `Plate`
component. Pass `data={{ address, suffixLength }}` to render immediately and
bypass all network options, or pass an address and let the SDK load and share
its metadata. `data={{ address }}` explicitly selects the standard abbreviated
display. The owner's configuration is never inferred from the address itself.

### Shared React state and custom interfaces

`Plate` uses `usePlate` internally. Both use TanStack Query: concurrent
instances share an in-flight lookup, fresh cached data is available on the first
render, and stale data remains visible during background refresh. Explicit
`data` does not overwrite the shared on-chain record. Missing owner metadata is
a successful, cacheable abbreviated result; RPC failures remain errors.

Use `VanityProvider` to configure a network once. It creates a stable, isolated
query client, or accepts your existing TanStack `queryClient`. No application
fetching or plate-state management is required. Without either provider, browser
components share one lazily created SDK client; pass `networkConfig` or `rpcUrl`
directly in that case. An enclosing TanStack `QueryClientProvider` is also
supported. With no network configuration, address/count inputs render locally
and do not make requests. A component's network override replaces the inherited
network source; its NFT collection can be overridden independently.

<!-- deno-check -->

```tsx
import { Plate, usePlate, VanityProvider } from "@vanity-plates/sdk/react";
import { NetworkConfig } from "@vanity-plates/sdk/colibri";

const network = NetworkConfig.TestNet();

export function Collection({ address }: { address: string }) {
  return (
    <VanityProvider network={network}>
      <Plate address={address} animated />
      <Plate address={address} variant="compact" />
      <Plate data={{ address, suffixLength: 6 }} inline />
      <ConfigurationStatus address={address} />
    </VanityProvider>
  );
}

function ConfigurationStatus({ address }: { address: string }) {
  const { data, error, isPending, isFetching, refetch } = usePlate({ address });
  if (isPending) return <span>Loading plate</span>;
  if (error) return <span role="alert">{error.message}</span>;
  return (
    <button
      disabled={isFetching}
      onClick={() => {
        void refetch().catch(() => {});
      }}
    >
      {data?.suffixLength ?? "No ending configured"} · Refresh
    </button>
  );
}
```

SDK-created clients use a 30-second freshness window and evict inactive browser
entries after five minutes. Queries refetch on stale mounts, window focus and
reconnection through TanStack's lifecycle. Automatic retries are disabled;
`refetch()` rejects on failure. A supplied query client controls its own
defaults. Cache keys include address, RPC endpoint, network passphrase when
provided, and NFT collection override. Appearance options do not create
duplicate lookups. A bare RPC URL is kept in a separate namespace from an
explicit network config.

For custom UI, `usePlate` returns `data`, `status`, `error`, `isPending`,
`isFetching` and `refetch`. `Plate` forwards lookup failures to the nearest
React error boundary. React 19 is the verified adapter target. Deno SSR requires
`--allow-env=NODE_ENV`. React and TanStack stay outside core validation, farming
and image-generation entrypoints.

### Server rendering, prefetching and invalidation

Create a client **per server request**, using `createPlateQueryClient()`, and
pass it to `VanityProvider`. `plateQueryOptions` is the shared key/fetch
definition for prefetching and TanStack hydration. SSR with explicit or
prefetched data renders immediately; cold SSR abbreviates without fetching
during render. Hydrate the same snapshot before the first client render. There
is no process-wide server singleton. Browser cache sharing is scoped to the
loaded SDK module instance; separate bundled SDK copies do not automatically
share a cache.

<!-- deno-check -->

```ts
import {
  createPlateQueryClient,
  plateQueryOptions,
} from "@vanity-plates/sdk/react";
import { NetworkConfig } from "@vanity-plates/sdk/colibri";

export async function preparePlate(address: string) {
  const queryClient = createPlateQueryClient();
  const input = { address, networkConfig: NetworkConfig.TestNet() };
  await queryClient.fetchQuery(plateQueryOptions(input));
  return { queryClient, input }; // Pass this client to VanityProvider for this request.
}
```

After changing an ending, invalidate its key on the **same** client used by your
application, or call the mounted hook's `refetch`. Invalidation refreshes active
observers. This is separate from submitting a protocol transaction; the SDK
never automatically resubmits a write. Image exports and the web component
retain their independent framework-free lookup behavior and do not share React's
cache.

### Compact plates and inline labels

`Plate` accepts `variant="display"` (the default), `variant="compact"` and
`variant="picker"`. Compact scales the screws; picker simplifies the heading
while retaining the full address. `inline` uses phrasing elements suitable for a
paragraph. Rarity, lettering, colors and insignia remain address-derived.

<!-- deno-check -->

```tsx
import { Plate } from "@vanity-plates/sdk/react";

export function PlateMention({ address }: { address: string }) {
  return (
    <p>
      Owned by{" "}
      <Plate
        data={{ address, suffixLength: 6 }}
        variant="compact"
        inline
        animated
      />
    </p>
  );
}
```

Mount `PlateStyles` once for the entire document, or emit the strings from
`/rendering/styles` into a CSS file at build time and load it once. This avoids
shipping fonts in both JavaScript and a generated stylesheet. `PlateStyles`
accepts a CSP `nonce`; a nonce on this tag does not authorize the artwork's
inline style attributes. The web component shares fonts once per document and
uses one constructed stylesheet across its shadow roots, with a legacy-browser
fallback that still excludes duplicate fonts.

## Render and export plates

Create the same Clubhouse plate appearance used by the Vanity Plates web app.
The rendering module ships a shared `createPlateModel`, HTML/CSS through
`renderPlateHtml` and `plateCss`, and self-contained SVG through
`renderPlateSvg`. Separate PNG adapters serve browsers and servers.

<!-- deno-check -->

```ts
import { renderPlateSvg } from "@vanity-plates/sdk/rendering";
import { renderPlatePng } from "@vanity-plates/sdk/png";

const plate = {
  address: "CC45XY6XSNTTBRJGJOKK27NE5DUWUTGFQSWHXC2QPND5Z7J3M3PLATES",
  suffixLength: 6,
};
const svg = await renderPlateSvg(plate, { width: 600 });
const png = await renderPlatePng(plate, { width: 1600 }); // Run in a browser.
```

Rendering derives the plate's fonts, identicon, colors, badge and finish from
the same inputs across HTML, SVG, PNG, web components and React. HTML, SVG and
both PNG exporters are asynchronous and accept the network/count/fallback rules
above. `resolvePlateInput` returns count-only data for reuse; `createPlateModel`
builds a model synchronously from that resolved or local data.

SVG generation works without a DOM; only configured metadata lookup uses the
network. The SVG embeds HTML/CSS using `foreignObject`, so displaying it
requires a modern browser renderer. Use PNG for image consumers that do not
support HTML-backed SVG. Browser PNG uses local Canvas;
[server PNG](#server-png) uses local Chromium. PNG captures the resting frame of
the plate.

### Synchronous HTML and reusable appearance data

`/rendering/local` is entirely offline and excludes fonts, React and ledger
clients. `renderResolvedPlateHtml` returns markup only; it never adds a style
tag. Install shared CSS separately. `createPlateAppearance` exposes the exact
ink, band, highlight, badge colors and SVG identicon used by that renderer, so
trait selectors and swatches need no independent palette logic.

<!-- deno-check -->

```ts
import {
  createPlateAppearance,
  renderResolvedPlateHtml,
} from "@vanity-plates/sdk/rendering/local";
import { plateSharedCss } from "@vanity-plates/sdk/rendering/styles";

const input = {
  address: "CDBTZHETZ3Q55ZRQERCW4SVR3KCGZSGQ3WWSTJ2GDO4JH3KKNYUPBEAT",
  suffixLength: 6,
};
const html = renderResolvedPlateHtml(input, {
  variant: "compact",
  animated: true,
});
const palette = createPlateAppearance(input.address);
// Run at build time; write this once to your application's CSS bundle.
const css = plateSharedCss;
```

`plateFontCss` and `plateArtworkCss` are also available separately. Default
HTML/SVG/PNG exports remain self-contained. Use
`renderPlateHtml(input, { includeStyles: false })` with host-provided CSS when
network resolution is desired without repeated embedded assets.

### Updating artwork to 0.6.1

Regenerate your stylesheet from `plateSharedCss` and refresh any cached plate
images. Keep theme and placeholder rules outside `.vnty-plate-root`. The SDK now
applies the existing rarity rims, metallic lettering and insignia spacing on
contract plates, sizes inline account plates, and fits picker addresses to their
containers. No data migration or change to the svp-1 recipe is needed.

## Shared G/C trait recipe

Recipe `svp-1` uses the same decoded 32-byte identity for both address types.
Byte positions here are **one-based payload positions**, excluding the version
byte and checksum. G and C encodings of identical identity bytes have identical
traits, colors and identicons; only their semantic labels and addresses differ.

| Output                | Source                                             | Selection                                                 |
| --------------------- | -------------------------------------------------- | --------------------------------------------------------- |
| Ink and identicon hue | Colibri hue, payload byte 2                        | One common hue; ink uses 80% saturation and 23% lightness |
| Identicon pixels      | Colibri matrix, bytes 3–5 and upper four bits of 6 | Existing mirrored 7×7 pattern                             |
| Lettering             | Byte 7, lowest two bits                            | Registration, Rally condensed, Coach script, Garage slab  |
| Finish                | Byte 8, lowest two bits                            | Club badge, Ghost paint, Touring stripe, Signature weave  |
| Rarity                | Bytes 9–15, lowest five bits of **each** byte      | Seven separate Base32 symbols; not a packed bit stream    |

Bytes 1–6 are reserved for the identicon. Bytes 7 and 8 belong exclusively to
lettering and finish; their upper six bits are reserved. Rarity ignores the
upper three bits of each of its seven bytes. Ink and insignia intentionally
share hue. No font, finish or rarity choice depends on that hue or icon pixels.
The four font and finish choices each occupy 64 of 256 possible byte values.

Rarity compares the opening run of equal symbols: length 1 is Standard, 2
Registered, 3 Foil, 4–6 Aurora, and 7 Pole Position. Under independent uniform
symbols, Registered-or-better is 1 in 32, Foil-or-better 1 in 1,024,
Aurora-or-better 1 in 32,768, and Pole Position 1 in 1,073,741,824. These are
threshold odds, not exclusive category frequencies. Tests verify checksum
conditioning for catalog endings of 4–12 characters under uniform payloads; that
model is not a formal proof for Ed25519 key distributions or arbitrary long
endings. Changing `suffixLength` never changes identity-derived traits.

The SDK exports `PLATE_TRAIT_RECIPE`, `PLATE_LETTERINGS`, `PLATE_FINISHES`,
`PLATE_RARITIES`, and `PLATE_PALETTE` from `/rendering` and `/rendering/local`.
Use those definitions for selectors, labels and documentation. `PlateModel`
includes `recipeVersion` and `hue` (degrees). All renderer adapters use this
model; they do not have independent G/C selectors.

### Migrating from 0.3.0 to 0.4.0

This pre-1.0 release intentionally changes existing G/C appearances. G plates
gain Garage slab; C ink follows the identicon hue. Fonts, finishes and rarity
are recomputed using the shared positions above. Addresses, ownership, suffix
configuration, contract interfaces and rarity thresholds are unchanged.

- Upgrade every renderer, generated stylesheet, trait selector and farmer or
  pricing implementation that derives rarity together. Rebuild saved images and
  display caches rather than continuing to serve old artwork.
- Recompute persisted derived traits from full addresses, including stored
  generated columns, expression indexes and rarity-based catalog
  classifications. Updating a database function alone does not refresh
  previously stored values. Keep the configured pricing rules and recorded
  transactions intact.
- The obsolete, unrendered `PlateModel.pattern` and `patternScale` fields are
  removed. Use `finish` for the identicon presentation and its existing matrix
  for the artwork. There is no new independent texture or paint selector.
- Regenerated SVG fixtures cover 160 visual combinations and 35 edge cases.
  Featured sample addresses may no longer have the rarity they previously had.
- Pin the SDK version and store `recipeVersion` with persisted appearance
  caches. `svp-1` is fixed; future remappings require a new recipe identifier.
  Consumers do not need to choose a recipe or manage appearance state.

## Validate addresses and suffixes

Check G/C address checksums, normalize user-entered suffixes and build standard
abbreviations without a network request. The root module ships `isPlateAddress`,
`plateKind`, `normalizeSuffix`, `validatePlate`, `abbreviateAddress` and typed
concrete error classes with numbered codes.

<!-- deno-check -->

```ts
import {
  abbreviateAddress,
  normalizeSuffix,
  validatePlate,
} from "@vanity-plates/sdk";

const address = "CC45XY6XSNTTBRJGJOKK27NE5DUWUTGFQSWHXC2QPND5Z7J3M3PLATES";
const suffix = normalizeSuffix("plates");
console.log(validatePlate(address, suffix, "contract")); // true
console.log(abbreviateAddress(address)); // CC45XY…PLATES
```

Suffixes use 1–56 Stellar Base32 characters: letters A–Z and digits 2–7.
Validation checks the address and its ending; it does not establish ownership.

## Read account display settings

Turn an account's on-chain suffix configuration into a display label.
`loadAccountConfiguration` reads the account and its `config.svp.gchar`
ManageData entry through Stellar RPC, returning the full address, label, suffix
length and configuration status. Pass `rpcUrl`, `networkConfig`, or an injected
`rpc` client to this lower-level account API.

<!-- deno-check -->

```ts
import { loadAccountConfiguration } from "@vanity-plates/sdk/accounts";
import { NetworkConfig } from "@vanity-plates/sdk/colibri";

const display = await loadAccountConfiguration(
  "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF",
  { networkConfig: NetworkConfig.TestNet() },
);
console.log(display.status, display.label);
```

The module distinguishes `configured`, `unconfigured`, `invalid` and
`account-not-found`. Missing or invalid metadata produces the standard
first-six/last-six abbreviation; RPC errors propagate to the caller.

For offline use, `accountDisplay` builds the same presentation model from a
known suffix length. `parseSuffixLength`, `decodeHorizonSuffixLength` and
`encodeSuffixLength` handle RPC bytes, Horizon Base64 and decimal UTF-8
metadata. Valid lengths are integers from 1 to 56. Encoding prepares data
without submitting a ManageData write.

## Find vanity addresses

Search locally for an address ending in your chosen suffix. `farmAccount`
returns a G address and its private seed; `farmContract` returns a deterministic
C address and the salt needed to deploy it. Both searches support attempt
limits, cancellation and progress callbacks.

<!-- deno-check -->

```ts
import { farmAccount, farmContract } from "@vanity-plates/sdk/farming";

const account = await farmAccount({
  suffix: "A",
  maxAttempts: 10_000,
  signal: AbortSignal.timeout(30_000),
});
if (account) console.log(account.address); // Keep account.secret private.

export async function findContract(
  deployer: string,
  networkPassphrase: string,
) {
  return await farmContract({
    suffix: "A",
    deployer,
    networkPassphrase,
    maxAttempts: 10_000,
    onProgress: ({ checked }) => console.log(`${checked} candidates checked`),
  });
}
```

The farming module also ships `deriveContractAddress`, `verifyAccountFarmResult`
and `verifyContractFarmResult` to reproduce and check results. For NFT plates,
use the protocol's **deployer C address**; the network and deployer are part of
the derived address.

A search returns `undefined` if its budget is exhausted; cancellation throws
`FarmAbortedError` (`VNTY_007`). Longer suffixes require more work. Farming does
not fund, reserve, mint or deploy. Keep private seeds secure and salts private
until the reservation is confirmed. The SDK never logs or persists either.

### Resumable contract searches

`farmContractBatch` reports `found`, `paused` (attempt budget), `exhausted` (end
of the salt partition) or `aborted`. Its checkpoint contains the first unchecked
salt and preserves the deployer, network, normalized ending and stride.
`resumeContractFarm` consumes it without repeating checked candidates.
Cancellation returns a checkpoint; the original `farmContract` still throws on
cancellation for compatibility. Counts describe the current batch, so sum
`checked` values when tracking a whole search. A found result also carries a
continuation when more candidates remain.

<!-- deno-check -->

```ts
import {
  createContractFarmPartition,
  farmContractBatch,
  resumeContractFarm,
} from "@vanity-plates/sdk/farming";

export async function findInWorker(
  deployer: string,
  networkPassphrase: string,
  commonStart: Uint8Array,
  workerIndex: number,
  workerCount: number,
) {
  const partition = createContractFarmPartition(
    commonStart,
    workerIndex,
    workerCount,
  );
  const batch = await farmContractBatch({
    deployer,
    networkPassphrase,
    suffix: "PLATES",
    ...partition,
    maxAttempts: 1000,
  });
  if (batch.status === "paused" && batch.checkpoint) {
    return await resumeContractFarm(batch.checkpoint, { maxAttempts: 1000 });
  }
  return batch;
}
```

All workers must use the same start salt and worker count. The SDK rejects
invalid indices and overflow instead of wrapping. Checkpoints are JSON-safe, but
contain **private salt material**: persist locally, keep them out of logs, and
do not send them to a backend. The SDK does not persist checkpoints or create a
worker pool. Account keypair searches generate independent random candidates and
do not have deterministic salt checkpoints.

## Call the protocol

Read protocol state and submit explicitly signed operations with typed contract
clients. Each client ships method arguments, decoded result types and access to
its Colibri-generated bindings, including custom-type factories, errors and
events.

| Client              | Operations                                                            |
| ------------------- | --------------------------------------------------------------------- |
| `NftClient`         | Reservations, minting, claims, ownership, transfers and configuration |
| `DeployerClient`    | Address prediction, NFT redemption and deployment                     |
| `MarketplaceClient` | Listings, purchases and seller sales                                  |
| `TreasuryClient`    | Fees, VNTY accounting, redemption and vault/strategy integrations     |
| `RbacClient`        | Roles, administrator handover and upgrades                            |

Create one client for the contract you need, or use `createProtocolClients` to
configure all five together. This example reads an NFT owner on Testnet using
the contract address supplied by your application:

<!-- deno-check -->

```ts
import { NftClient } from "@vanity-plates/sdk/contracts";
import { NetworkConfig } from "@vanity-plates/sdk/colibri";

export async function readPlateOwner(contractId: string, tokenId: bigint) {
  const nft = new NftClient({
    networkConfig: NetworkConfig.TestNet(),
    contractId,
  });
  return await nft.read("owner_of", { token_id: tokenId });
}
```

`read()` simulates without signing or submitting. `invoke()` uses Colibri's
simulate/sign/submit pipeline and requires explicit source, signers, fee and
timeout configuration. The first call checks the deployed ABI against the
bundled specification. See [contract integration](#contract-integration) for
writes, generated helpers and compatibility behavior.

The SDK's `/colibri` export supplies shared `NetworkConfig`, `LocalSigner`,
`SorobanType`, `ColibriError` and relevant transaction/signer types. Consumers
can use these original Colibri implementations without declaring another direct
Colibri dependency.

## Integration details

### SDK errors

Each SDK failure has its own class, numbered code and recovery guidance. Import
these classes, `VanityErrorCode` and the `VANITY_ERRORS` constructor registry
from `@vanity-plates/sdk`. Catch a specific class for a particular recovery, or
use the abstract `VanityError` base to recognize any SDK-owned failure.

<!-- deno-check -->

```ts
import { InvalidPlateWidthError, VanityErrorCode } from "@vanity-plates/sdk";
import { renderPlateSvg } from "@vanity-plates/sdk/rendering";

try {
  await renderPlateSvg({
    address: "CC45XY6XSNTTBRJGJOKK27NE5DUWUTGFQSWHXC2QPND5Z7J3M3PLATES",
    suffixLength: 6,
  }, { width: 100 });
} catch (error) {
  if (error instanceof InvalidPlateWidthError) {
    console.log(error.code === VanityErrorCode.INVALID_PLATE_WIDTH); // VNTY_015
    console.log(error.details); // Guidance for choosing a supported width.
  } else {
    throw error;
  }
}
```

| Code       | Error class                           | Condition                                                     |
| ---------- | ------------------------------------- | ------------------------------------------------------------- |
| `VNTY_001` | `InvalidPlateAddressError`            | Expected a checksum-valid Stellar G or C address.             |
| `VNTY_002` | `InvalidSuffixError`                  | Invalid vanity suffix.                                        |
| `VNTY_003` | `InvalidAccountAddressError`          | Account display requires a valid G address.                   |
| `VNTY_004` | `InvalidSuffixLengthError`            | The displayed suffix length must be an integer from 1 to 56.  |
| `VNTY_005` | `InvalidAttemptLimitError`            | The attempt limit must be a nonnegative safe integer.         |
| `VNTY_006` | `InvalidBatchSizeError`               | The batch size must be an integer from 1 to 4096.             |
| `VNTY_007` | `FarmAbortedError`                    | The address search was cancelled.                             |
| `VNTY_008` | `MissingNetworkPassphraseError`       | Contract derivation requires a nonempty network passphrase.   |
| `VNTY_009` | `InvalidDeployerAddressError`         | Contract derivation requires a valid deployer address.        |
| `VNTY_010` | `InvalidSaltLengthError`              | A deployment salt must be a 32-byte Uint8Array.               |
| `VNTY_011` | `InvalidSaltStrideError`              | Stride must be between 1 and 2^256 - 1.                       |
| `VNTY_012` | `InvalidSaltHexError`                 | A salt must contain exactly 64 hexadecimal characters.        |
| `VNTY_015` | `InvalidPlateWidthError`              | Plate width must be an integer from 120 to 4096.              |
| `VNTY_016` | `InvalidSvgIdPrefixError`             | Invalid SVG ID prefix.                                        |
| `VNTY_017` | `BrowserDomUnavailableError`          | A browser DOM is required for browser PNG export.             |
| `VNTY_018` | `CanvasContextUnavailableError`       | A 2D canvas context is unavailable.                           |
| `VNTY_019` | `PngEncodingError`                    | The canvas could not encode a PNG.                            |
| `VNTY_020` | `BrowserPngRenderError`               | The browser could not render the canonical plate PNG.         |
| `VNTY_021` | `ServerPngRenderError`                | Local Chromium could not export the plate.                    |
| `VNTY_022` | `IncompatibleContractSpecError`       | The deployed contract interface is incompatible with the SDK. |
| `VNTY_023` | `InvalidProtocolContractAddressError` | Protocol clients require a valid C address.                   |
| `VNTY_024` | `InvalidTreasuryShareAssetError`      | The treasury share asset must be a valid C address.           |
| `VNTY_025` | `InvalidTreasuryFeeAssetError`        | The treasury fee asset must be a valid C address.             |
| `VNTY_026` | `InvalidTreasuryVaultError`           | The treasury vault must be a valid C address.                 |
| `VNTY_027` | `ServerPngCleanupError`               | Local Chromium export resources could not be closed.          |
| `VNTY_028` | `MissingNftCollectionError`           | No collection configured for this network.                    |
| `VNTY_029` | `ConflictingNetworkSourceError`       | Both RPC URL and network configuration supplied.              |
| `VNTY_030` | `InvalidRpcUrlError`                  | RPC URL is not absolute HTTP(S).                              |
| `VNTY_031` | `RpcNetworkDiscoveryError`            | RPC network discovery failed.                                 |
| `VNTY_032` | `InvalidFarmPartitionError`           | Invalid or overflowing worker partition.                      |
| `VNTY_033` | `InvalidTokenIdError`                 | Token ID is not an unsigned 256-bit integer.                  |
| `VNTY_034` | `InvalidVntyPaymentBudgetError`       | Invalid fee amount, VNTY cap, quote, or deadline.             |
| `VNTY_035` | `InvalidVntyValueToleranceError`      | Invalid VNTY value tolerance.                                 |
| `VNTY_036` | `InvalidVntyPurchaseBudgetError`      | Invalid full-purchase fee or valuation.                       |

Codes identify distinct conditions and are not reassigned. The registry maps
each code to its concrete constructor, for example
`VANITY_ERRORS[VanityErrorCode.INVALID_PLATE_WIDTH] === InvalidPlateWidthError`.
This replaces the initial source version's broad `VNTY_INVALID_*`,
`VNTY_ABORTED`, `VNTY_INCOMPATIBLE_CONTRACT` and `VNTY_RENDER_FAILED` codes;
update existing catch branches to the specific classes or numbered enum values.
The generic `new VanityError(code, message)` constructor is no longer public.

Errors retain Colibri identity and provide `source`, `message`, `details` and
`toJSON()`. Rendering failures preserve their underlying `cause` and
`meta.cause`; server export also retains cleanup failures in
`meta.cleanupCauses`. Specific canvas and encoding errors pass through
unchanged. Validation errors do not capture supplied seeds, salts or other raw
inputs. RPC and contract errors originating in Colibri keep their original
identity and codes; the generated contract ABI error maps remain unchanged.

### Contract integration

Facade methods use the exact wire names, such as `owner_of`. Arguments and
results are typed: `bigint` for 64/128/256-bit integers, `Uint8Array` for bytes,
`Map` for maps and tagged objects for unions. Options decode to `undefined` and
void results to `null`. Keep token amounts as integers. Arguments also accept
Colibri wrappers; decoded results are ordinary JavaScript values. Generic
Soroban `Val` inputs accept native Stellar SDK `xdr.ScVal` or Colibri validated
values.

Construction makes no request. The first `read`, `invoke` or `ready()` loads and
checks the deployed ABI. Incompatible functions or records throw
`IncompatibleContractSpecError` (`VNTY_022`); additional functions are allowed.
This verifies interface compatibility. Recreate clients after upgrades because a
deployment can change after a read.

Reads do not persist simulated changes, and methods requiring authorization can
still fail. Writes return Colibri's transaction receipt. Keep reservation and
mint explicit so your application can confirm payment and retain the salt:

<!-- deno-check -->

```ts
import type { NftClient } from "@vanity-plates/sdk/contracts";
import type { TransactionConfig } from "@vanity-plates/sdk/colibri";

export async function mintReservedPlate(
  nft: NftClient,
  salt: Uint8Array,
  config: TransactionConfig,
) {
  // Call after confirming the reservation; supply source, signers, fee and timeout.
  return await nft.invoke("mint", { salt }, { config });
}
```

The repository's `examples/invoke.ts` demonstrates reservation with network and
deployer checks. Colibri errors propagate unchanged. Advanced integrations can
use `client.contract`, its `readPipe`/`invokePipe`, or constructor plugins.

#### Generated method helpers, types and events

Each facade owns a Colibri-generated client. Complete contract APIs are exposed
through `/contracts/nft`, `/contracts/deployer`, `/contracts/marketplace`,
`/contracts/treasury` and `/contracts/rbac`. Each subpath exports its own
`ContractMethods`, input/output types, factories, errors and events. The direct
`Nft`, `Deployer`, `Marketplace`, `Treasury` and `Rbac` classes are also
available for Colibri-style construction.

Generated helpers use camelCase, such as `ownerOf`. Every callable method has
both `read` and `invoke`, because the spec does not encode mutability.
Deployer's contract `deploy` method is named `deployMethod` to avoid Core's
deployment API. Direct generated calls use the embedded spec; call the facade's
`ready()` first when you need its live compatibility check.

<!-- deno-check -->

```ts
import type { NftClient } from "@vanity-plates/sdk/contracts";
import type { TransactionConfig } from "@vanity-plates/sdk/colibri";

export async function mintWithGeneratedHelper(
  nft: NftClient,
  salt: Uint8Array,
  config: TransactionConfig,
) {
  await nft.ready();
  const result = await nft.contract.mint.invoke({
    methodArgs: { salt },
    config,
  });
  return { hash: result.hash, minted: result.value };
}
```

Generated invocations add a decoded `value` to the receipt. A successful
submission followed by a decode failure throws `CONTR_021`, retaining the
successful receipt at `error.meta.data.result`. Inspect that receipt before
retrying. Declared errors are installed on the generated client's pipelines;
declared events expose helpers such as
`nft.contract.events.ClaimWordChanged.toEventFilter()`.

#### Reading storage lifetime settings

Each generated client exposes the same two read-only queries. The target and
minimum and maximum extensions are measured in ledgers. Reading a policy does
not renew entries.

<!-- deno-check -->

```ts
import type { NftClient } from "@vanity-plates/sdk/contracts";

export async function readStoragePolicies(nft: NftClient) {
  await nft.ready();
  const [instance, persistent] = await Promise.all([
    nft.contract.getInstanceTtlConfig.read({}),
    nft.contract.getPersistentTtlConfig.read({}),
  ]);
  return { instance, persistent };
}
```

#### Guarded payments and current treasury methods

VNTY budgets use the same type across Treasury `collect_fee_with_budget`,
Marketplace `buy_with_budget`, and NFT `reserve_with_budget`,
`reserve_for_with_budget`, and `reserve_catalog_with_budget`. These replace the
previous `*_with_shares` methods. Both asset caps are transferred in full, VNTY
covers the protocol fee first, and unused VNTY and fee asset return atomically.
The payer must hold both full caps. These are **fee-only** entrypoints: seller
proceeds and catalog premiums remain separate fee-asset payments. For full-price
Marketplace funding, use `buy_with_payment` below. Network transaction fees are
always separate.

`TreasuryClient.quoteVntyPaymentBudget` reads the selected VNTY amount's current
value through `get_share_value_quote`. It uses integer arithmetic and applies
**VNTY value tolerance** to that value, not to the uncovered cash. For a 10 USDC
fee and VNTY currently worth 8 USDC, a 10% tolerance permits a 2.8 USDC cash
cap. The cash cap rounds upward to cover fractional atomic units.

<!-- deno-check -->

```ts
import { NetworkConfig } from "@colibri/core";
import { TreasuryClient } from "@vanity-plates/sdk/contracts";

const treasury = new TreasuryClient({
  networkConfig: NetworkConfig.TestNet(),
  contractId: "CC45XY6XSNTTBRJGJOKK27NE5DUWUTGFQSWHXC2QPND5Z7J3M3PLATES", // Replace with your Treasury.
});
const quote = await treasury.quoteVntyPaymentBudget({
  feeAmount: 100_000_000n, // 10 USDC at 7 decimals
  maxShares: 20_000_000n, // 2 VNTY at 7 decimals
  vntyValueToleranceBps: 1000, // 10% decline in VNTY value
  deadline: BigInt(Math.floor(Date.now() / 1000) + 90),
});
// Pass quote.payment unchanged as `payment` to the chosen *_with_budget method.
console.log(quote.payment, quote.estimatedFeeAsset);
```

`calculateVntyPaymentBudget` provides the same calculation locally when you
already have a guarded Treasury quote. The signed intent contains `fee_amount`,
`max_shares`, `max_fee_asset`, and an exclusive Unix `deadline`, in each token's
atomic units. A changed fee, expired deadline, insufficient combined caps, or
failed transfer/refund reverts the entire transaction. A positive VNTY amount
whose value rounds to zero is rejected by Treasury rather than burned for no
credit.

This tolerance sizes the cash budget; it is not a separate on-chain VNTY
unit-price floor. If the selected VNTY initially exceeds the whole fee, the
transaction can still succeed after a larger decline while remaining inside both
caps. Quotes never sign or submit. Submission still uses explicit Colibri
transaction/signers configuration, and expired or failed transactions need a new
user-approved intent.

The existing `*_with_limit` methods remain available for exact fee credit with a
maximum VNTY spend. Their `VntyPaymentLimit` has `fee_amount`, `fee_credit`,
`max_shares`, and `deadline`; the cash portion is fixed at
`fee_amount - fee_credit`. `get_fee_shares_quote` calculates the minimum VNTY
for that exact credit.

#### Cash fees and VNTY fee distribution

Treasury exposes `collect_fee_cash` for cash fees and `collect_fee_vnty` for
pure VNTY fees. Cash fees deposit backing and mint beneficiary/cashback rewards.
VNTY fees transfer existing shares to those recipients and burn only the
appreciation allocation. With a 50% beneficiary, 25% cashback, 25% appreciation
split, 100 paid VNTY sends 50 to the beneficiary, returns 25 as cashback, and
burns 25. Cashback is distinct from an unused funding refund.

`quoteVntyFee({ feeAmount, vntyValueToleranceBps, deadline })` obtains the
current minimum gross shares, then rounds up a cap allowing the requested value
decline. Pass its `payment` fields with `payer` to `collect_fee_vnty`. This
authorizes no cash fallback. `calculateVntyFeeLimit` performs the same
calculation locally from a `quotedShares` amount. Pure VNTY quotes require
tolerance below 100%.

`FeeReceipt` separates `fee_shares_paid`, `beneficiary_shares_transferred`,
`cashback_shares_transferred`, and `fee_shares_burned`. Cash-funded rewards
retain their `*_shares_minted` fields. Only actual burns reduce accounted
supply.

#### Complete Marketplace purchases using VNTY

`Marketplace.buy_with_payment` can fund both the fee and seller proceeds with
VNTY, cash, or both. The seller always receives exactly the listing price minus
its snapshotted protocol fee, in the configured settlement asset. Treasury first
distributes the VNTY fee, then redeems backing for the seller, uses cash for any
remainder, and refunds unused funding atomically. Redemption principal does not
mint fee rewards.

Use the listing's price and fee rate when requesting a quote. This example
prepares a purchase; the caller supplies the transaction's signer explicitly:

<!-- deno-check -->

```ts
import {
  MarketplaceClient,
  TreasuryClient,
} from "@vanity-plates/sdk/contracts";

export async function preparePurchase(
  market: MarketplaceClient,
  treasury: TreasuryClient,
  buyer: string,
  contractAddress: string,
  maxShares: bigint,
) {
  const listing = await market.read("get_listing", {
    contract_address: contractAddress,
  });
  if (!listing) throw new Error("This plate is no longer listed");
  const quote = await treasury.quoteVntyPurchaseBudget({
    price: listing.price,
    feeAmount: listing.price * BigInt(listing.fee_bps) / 10_000n,
    maxShares,
    vntyValueToleranceBps: 100, // 1% VNTY value decline
    deadline: BigInt(Math.floor(Date.now() / 1000) + 90),
  });
  return {
    buyer,
    contract_address: contractAddress,
    expected_price: quote.price,
    payment: quote.payment,
  }; // Pass to market.invoke("buy_with_payment", args, { config }).
}
```

The whole-purchase `VntyPurchaseBudget` adds `min_redemption_value` to the
expected fee, funding caps and deadline. This floor is quoted for `max_shares`
and scaled to the shares actually burned for redemption.
`quoteVntyPurchaseBudget` reads both fee-credit and backing-redemption
valuations. It reserves cash using the lower valuation after tolerance, and sets
a separate redemption floor. `calculateVntyPurchaseBudget` accepts both quoted
values for local calculation. For a 100 USDC price and 100 VNTY valued at 100
USDC by both quotes, 1% tolerance reserves up to 1 USDC alongside the 100 VNTY.
Increasing the VNTY cap can instead reduce the cash cap to zero. Rounding and
virtual offsets can make the two valuations slightly different.

A quote does not guarantee vault liquidity. Withdrawal loss is charged within
the buyer's remaining VNTY cap to protect remaining holders. Unavailable
liquidity, insufficient funding, a missed redemption floor, changed price/fee,
or expiry reverts the entire purchase, including the NFT transfer. The
`PurchaseReceipt` in Treasury's `MarketplacePayment` event separates fee
allocation, backing redeemed, seller proceeds, and all refunds.

The Treasury super-admin binds a compatible Marketplace exactly once through
`set_marketplace(address, operator)` / `setMarketplace`, which enables it.
`set_marketplace_enabled(bool, operator)` / `setMarketplaceEnabled` can then
suspend or resume settlement without clearing or changing that identity.
`get_marketplace` remains the linked address while disabled;
`get_marketplace_enabled` reports permission, with Treasury pause an additional
restriction. Unlinked or missing permission defaults to disabled. After
upgrading an already linked Treasury with no permission key, verify its identity
and enable it explicitly; do not call the one-time binding again. Direct user
redemption through this entrypoint is denied. This restricts the invoking
contract, but does not prevent one person trading between two addresses they
control. Existing commitment-based redemptions keep their maturity rules and
dfToken payout.

Older deployments fail `ready()` when their ABI lacks these methods. Upgrade the
contracts and use matching addresses before switching a consumer; do not bypass
compatibility checks. Generated bindings expose only methods in their recorded
specifications, including administrative methods requiring explicit
authorization.

### Server PNG

Import the server adapter to render through local Chromium. It supports an
existing Playwright `browser` for batches, or an `executablePath` for a separate
Chromium installation.

<!-- deno-check -->

```ts
import { renderPlatePng } from "@vanity-plates/sdk/png/server";

const png = await renderPlatePng({
  address: "CC45XY6XSNTTBRJGJOKK27NE5DUWUTGFQSWHXC2QPND5Z7J3M3PLATES",
  suffixLength: 6,
}, { width: 1600 });
```

Install Chromium with `deno run -A npm:playwright@1.61.0 install chromium`. The
adapter needs process/filesystem permissions and local browser communication. It
blocks external page requests. Caller-owned browsers remain open; temporary
contexts close after export. The browser-only exporter fails explicitly without
a DOM, so choose the adapter for your environment.

### Rendering dimensions and browser policy

Exports support widths from 120 to 4096 pixels, with a 32px transparent margin
on each side for the shadow. The plate keeps a 2.9 aspect ratio; total image
height is `ceil((width - 64) / 2.9) + 64`. Web/React plates fill their container
and allow the shadow to extend naturally. Use unique `idPrefix` values for
repeated inline SVGs.

Fonts and image data are embedded. A custom CSP needs inline styles and `data:`
in `font-src` and `img-src`; no Wasm execution is needed. The web component
registers embedded fonts once in the document. The shared recipe exposes ink,
lettering, rarity and identicon finish.

### Longer farming searches

Searches match address endings and yield between batches of 128 candidates by
default. Use a Web Worker for sustained frontend farming. Contract searches
support `startSalt` and positive `stride` for partitioning; salts increment as
unsigned big-endian 256-bit integers without wrapping. Signer buffers are
destroyed after each attempt, while JavaScript strings cannot be reliably
zeroized.

## Public entry points

All features belong to one SDK. Import the subpath for the capability you need:

| Import                                | Exports                                                                           |
| ------------------------------------- | --------------------------------------------------------------------------------- |
| `@vanity-plates/sdk`                  | Validation, suffix utilities and SDK errors                                       |
| `@vanity-plates/sdk/farming`          | Local G keypair and C deployment-salt farming                                     |
| `@vanity-plates/sdk/accounts`         | Account metadata and display helpers                                              |
| `@vanity-plates/sdk/contracts`        | Five protocol clients and ABI record types                                        |
| `@vanity-plates/sdk/contracts/<name>` | Complete generated API for `nft`, `deployer`, `marketplace`, `treasury` or `rbac` |
| `@vanity-plates/sdk/colibri`          | Shared Colibri configuration, signing, values and types                           |
| `@vanity-plates/sdk/rendering`        | Plate model, HTML/CSS and SVG                                                     |
| `@vanity-plates/sdk/png`              | Browser PNG export                                                                |
| `@vanity-plates/sdk/png/server`       | Local Chromium PNG export                                                         |
| `@vanity-plates/sdk/web`              | `<vanity-plate>` registration                                                     |
| `@vanity-plates/sdk/react`            | `Plate`, `usePlate`, `VanityProvider`, query client/key/options helpers           |
| `@vanity-plates/sdk/react/styles`     | Shared `PlateStyles` for SSR and browser documents                                |
| `@vanity-plates/sdk/rendering/local`  | Synchronous HTML, model and appearance data                                       |
| `@vanity-plates/sdk/rendering/styles` | Build-time font, artwork and variant CSS strings                                  |

## Repository and development

### Using the source package

Version **0.6.0** changes the pre-1.0 protocol interface. Keep 0.5.0 on
deployments that still expose the previous interface. Upgrade all five contracts
together before switching consumers. Call `ready()` against the selected
deployment before signing. The existing address-native NFT identifiers and
stored reservations, listings and redemption commitments are retained.

- **Storage lifetime.** RBAC, Deployer, NFT, Marketplace and Treasury each
  require an instance policy and a persistent-entry policy. A new deployment
  supplies them at construction. For an existing deployment, initialize RBAC
  first and have each contract's configuration authority set and read back both
  policies. The values are ledger counts. The SDK supplies no defaults.
- **Payments.** Exact-share methods give way to explicit budgets. Cash fee
  collection uses `collect_fee_cash`. For VNTY payments, use `fee_shares_paid`
  for gross shares spent. Beneficiary and cashback transfers plus
  `fee_shares_burned` account for that total. Treat `shares_refunded` as unused
  funding. The limited-payment methods remain available. Marketplace also
  supports full-price redemption and quoting by VNTY value.
- **Treasury identity.** Marketplace and NFT remove `set_treasury` and
  `TreasuryChanged`. Replacing Treasury requires a dedicated migration. Treasury
  removes `migrate_defindex_vault`, `VaultMigrationReceipt` and `VaultMigrated`.
  Its Marketplace binding is permanent. A separate permission method and
  `MarketplaceEnabledChanged` event control enablement.
- **NFT pause.** `getPaused`, `pause` and `unpause` govern business mutations,
  including paid-reservation completion, approval revocation, deployment burns,
  metadata, configuration and escrow transfers or cancellation. Queries and
  authorized upgrades and unpause remain available. Existing reservations and
  approvals continue to expire during a pause. A missing pause key means
  unpaused.

The React adapter requires React 19.1+ within 19.x and supports a shared
TanStack Query 5 client with Colibri React. Upgrade React DOM and its types
together, keeping one resolved React instance.

For a Deno application with a checkout at `./sdk`, add it as a workspace member
in the application's `deno.json`:

```json
{
  "workspace": ["./sdk"]
}
```

The public imports shown above resolve to that local package. They also work
inside the SDK checkout. Configure your application's React/JSX support when
using the React adapter. This checkout validates isolated source-package
consumers. The release workflow checks the actual JSR artifact after
publication. A Node runtime matrix is not claimed by these Deno/browser checks.

### Preview and examples

From the SDK checkout:

```sh
deno task preview        # Build and serve the interactive browser demo
deno task example:farm   # Local searches without logging seeds or salts
deno task example:export # Write output/plate.svg and output/plate.png
```

Open <http://127.0.0.1:4192/> for responsive plates, animations, image downloads
and local farming. `examples/read-protocol.ts` demonstrates reads across all
five contracts; `examples/invoke.ts` shows explicit transaction configuration.

### Bindings and deployment fixtures

Bindings are produced by `@colibri/contract-bindings@0.1.0`. Each contract has a
dedicated `src/contracts/<name>/` directory containing its public `index.ts`,
`constants.ts` and `types.ts`. The single `src/colibri.ts` module supplies the
SDK's shared Colibri exports.

`deno task generate` regenerates the three binding files from the captured
`tests/fixtures/contract-specs/<name>.json`; `check:generated` verifies all
fifteen files without writing. All five bindings include the new storage
lifetime controls. The NFT, Marketplace and Treasury clients also use the
updated VNTY payment interfaces. The snapshots match both clean builds of the
release candidate. `tests/fixtures/protocol-specs.json` records the Wasm and
spec hashes, source archive digest, Git tree and base commit. The listed
addresses belong to an earlier deployment. Check each deployed interface before
using this version. Regeneration does not refresh them from the network.
`examples/testnet.json` is a dated deployment fixture; supply explicit addresses
for your deployment.

### Checks and contributing

```sh
deno task check           # Format, lint, public API and example types
deno task docs            # Public API docs and checked Markdown examples
deno task test            # Unit/integration tests, architecture and tooling
deno task check:consumers # Public imports from isolated publishable sources
deno task check:generated # Reproduce bindings without writing
deno task check:bundles   # Raw/gzip budgets for public consumer imports
deno task test:coverage   # 100% lines/branches/functions; CRAP <= 15
deno task test:testnet    # Optional read-only public Testnet smoke tests
```

Install Chromium with `deno run -A npm:playwright@1.61.0 install chromium`
before running the integration or coverage suites. The coverage gate includes
all shipped runtime code, including generated clients and optional adapters.

See [CONTRIBUTING.md](CONTRIBUTING.md) for test conventions, module boundaries,
binding generation, SVG baselines and the mandatory webapp-source comparison
before a rendering release. Documentation examples are type-checked without
executing ledger reads or transactions.

Known tooling warnings concern upstream Stellar SDK side-effect metadata and
React `global.d.ts`/Playwright `electron` documentation resolution. TypeScript,
browser and SSR consumer checks cover these integrations separately.

### Current scope and distribution

The SDK does not include a wallet UI, NFT indexer or GPU/worker pool. Treasury's
vault integration methods are included; direct VNTY token and third-party vault
calls use Colibri token/contract clients. Fee-bearing writes have been tested
with submission intercepted, without submitting them to a live network in this
implementation. Validate the signed Testnet flows used by your application
before enabling them in staging.

The SDK is distributed under the [MIT license](LICENSE). Bundled assets retain
their own licenses; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

### Display input migration

The display API uses `suffixLength` instead of `suffix`. Update web attributes
from `suffix="PLATES"` to `suffix-length="6"` for local rendering, or supply an
RPC/network configuration for lookup. Await `renderPlateHtml` and
`renderPlateSvg`, as with PNG exports. Farming, suffix validation and generated
contract ABI fields still use actual suffix strings. `VNTY_013` and `VNTY_014`
are retired; their obsolete suffix-based error classes were removed and those
numbers are not reused.

Lookup configuration errors are `MissingNftCollectionError` (`VNTY_028`),
`ConflictingNetworkSourceError` (`VNTY_029`), `InvalidRpcUrlError` (`VNTY_030`)
and `RpcNetworkDiscoveryError` (`VNTY_031`). Ledger and contract errors retain
their original Colibri classes. No lookup signs or submits a transaction.

### Migrating from 0.1.0 to 0.2.0

- React `Plate` no longer embeds CSS/fonts per instance. Mount `PlateStyles`
  **once**, or install the shared CSS at build time. Existing HTML/SVG/PNG
  exporters still embed their assets by default.
- Use `Plate data={...}` for explicit display data and `Plate address={...}`
  with a network/provider for automatic cached lookup. `usePlate` exposes the
  same shared state for custom UI. The prerelease-only `ResolvedPlate` and
  `/react/local` have been removed before publication. `/rendering/local`
  remains the synchronous, framework-free HTML API.
- React now uses TanStack Query 5.102.8. Query settings and SSR cache ownership
  are documented above; legacy address/suffixLength props remain supported, with
  network metadata taking precedence unless explicit `data` is supplied.
- Default artwork and all 171 SVG fixtures are preserved. Compact/picker/inline
  are explicit presentation choices, not changes to address-derived traits.
- Contract bindings now target the September 15 captured interfaces. Recheck
  your deployed ABI and regenerated error maps before upgrading consumers.
- `farmContract` retains its return and cancellation behavior. Opt into the
  batch/checkpoint API to retain progress on budget exhaustion or cancellation.

Bundle reports measure complete minified browser JavaScript, separately in raw
and gzip bytes, under pinned Deno 2.9.6. They exclude external source maps and
shared CSS. Network-aware React and farming still need Colibri's full contract
or signing graph. The React query function imports the network resolver lazily;
code splitting can defer network-only chunks, but shared Colibri dependencies
can still enter the initial bundle. Use `/rendering/local` for plain HTML
consumers that need no React/query layer. A smaller entry bundle is not proof
that the total application payload became smaller.

## Address-native NFTs (0.5)

Every represented C address has one permanent plate record. `get_plate` returns
its controller, `character_count` (1–56), and optional original salt. If the
controller equals that C address, the record describes a deployed contract and
has no live NFT owner. A self-registered pre-existing contract has no salt.
Consumed addresses can never be minted again.

<!-- deno-check -->

```ts
import {
  addressToTokenId,
  NftClient,
  tokenIdToAddress,
} from "@vanity-plates/sdk/contracts";
import { NetworkConfig } from "@colibri/core";
const nft = new NftClient({
  networkConfig: NetworkConfig.TestNet(),
  contractId: "CC45XY6XSNTTBRJGJOKK27NE5DUWUTGFQSWHXC2QPND5Z7J3M3PLATES",
});
const address = "CDBTZHETZ3Q55ZRQERCW4SVR3KCGZSGQ3WWSTJ2GDO4JH3KKNYUPBEAT";
const plate = await nft.getPlate(address);
const tokenId = addressToTokenId(address); // local, lossless bigint
console.log(plate.character_count, tokenIdToAddress(tokenId));
```

This is a breaking ABI update: token IDs and balances are U256 (`bigint`). Store
IDs as decimal strings when using JSON; never convert them to JavaScript
numbers. `get_plate` replaces the numeric lookup/claim/history chain.
`set_character_count` replaces `set_word`; the current controller authorizes it.
Generic burn-by-operator is absent: consumption requires the configured
Deployer, or the holder can burn when the represented contract is already
deployed.

When minting a farmed address, derive it locally with `deriveContractAddress`,
confirm its reservation transaction, and only then simulate or submit `mint`
with the salt. `get_predicted_address` is a public on-chain convenience and must
not receive an unreserved secret salt through RPC.
