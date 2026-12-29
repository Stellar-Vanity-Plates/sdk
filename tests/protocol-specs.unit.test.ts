import { assertEquals } from "@std/assert";
import { describe, it } from "@std/testing/bdd";
import { scValToNative } from "@stellar/stellar-sdk";
import {
  DeployerSpec,
  MarketplaceSpec,
  NftSpec,
  RbacSpec,
  TreasurySpec,
} from "@/contracts/index.ts";
import provenance from "@tests/fixtures/protocol-specs.json" with {
  type: "json",
};
Deno.test("all generated bindings reproduce their recorded ABI snapshots", async () => {
  const specs = {
    nft: NftSpec,
    deployer: DeployerSpec,
    marketplace: MarketplaceSpec,
    treasury: TreasurySpec,
    rbac: RbacSpec,
  };
  for (const item of provenance.contracts) {
    const text = await Deno.readTextFile(
      `tests/fixtures/contract-specs/${item.name}.json`,
    );
    const digest = Array.from(
      new Uint8Array(
        await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)),
      ),
      (b) => b.toString(16).padStart(2, "0"),
    ).join("");
    assertEquals(digest, item.specSha256, item.name);
    const spec = specs[item.name as keyof typeof specs];
    assertEquals(
      spec.entries.map((entry) => entry.toXdr("base64")),
      JSON.parse(text),
    );
    assertEquals(
      spec.funcs().map((fn) => String(fn.name)).filter((name) =>
        name !== "__constructor"
      ),
      item.methods,
    );
  }
});

describe("storage policy encoding", () => {
  const operator = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";
  for (
    const [name, spec] of Object.entries({
      rbac: RbacSpec,
      deployer: DeployerSpec,
      nft: NftSpec,
      marketplace: MarketplaceSpec,
      treasury: TreasurySpec,
    })
  ) {
    for (const kind of ["instance", "persistent"]) {
      it(`${name} preserves distinct ${kind} bounds and the operator`, () => {
        const config = {
          target: kind === "instance" ? 100_003 : 40_007,
          min_extension: 101,
          max_extension: 307,
        };
        const method = `${kind}_ttl_config`;
        const args = spec.funcArgsToScVals(`set_${method}`, {
          config,
          operator,
        });
        assertEquals(args.length, 2);
        assertEquals(scValToNative(args[1]), operator);
        assertEquals(spec.funcArgsToScVals(`get_${method}`, {}), []);
        assertEquals(spec.funcResToNative(`get_${method}`, args[0]), config);
      });
    }
  }
});
