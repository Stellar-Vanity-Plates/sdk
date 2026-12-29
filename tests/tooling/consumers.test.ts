import { assertEquals, assertFalse } from "@std/assert";
import { describe, it } from "@std/testing/bdd";
import config from "@config" with { type: "json" };
import { consumerConfiguration } from "@tools/quality/consumers.ts";

describe("isolated consumer resolution", () => {
  it("keeps the one-day dependency gate with only explicit release-package exceptions", () => {
    for (const artifact of [undefined, "file:///isolated/package/"]) {
      assertEquals(
        consumerConfiguration(config, artifact).minimumDependencyAge,
        {
          age: "P1D",
          exclude: ["jsr:@colibri/core", "jsr:@vanity-plates/sdk"],
        },
      );
    }
    assertFalse("minimumDependencyAge" in config);
  });

  it("matches React DOM to the consumer React range even when the repo renderer is pinned", () => {
    const fixture = {
      ...config,
      imports: {
        ...config.imports,
        react: "npm:react@^19.1.1",
        "react/jsx-runtime": "npm:react@^19.1.1/jsx-runtime",
        "react-dom/server": "npm:react-dom@19.3.0/server",
      },
    };
    for (const artifact of [undefined, "file:///isolated/package/"]) {
      const { imports, scopes } = consumerConfiguration(fixture, artifact);
      assertEquals(imports.react, fixture.imports.react);
      assertEquals(imports["react-dom/server"], "npm:react-dom@^19.1.1/server");
      if (artifact) assertEquals(scopes?.[artifact].react, imports.react);
    }
    assertEquals(
      fixture.imports["react-dom/server"],
      "npm:react-dom@19.3.0/server",
    );
  });

  it("checks every published subpath through JSR without local package fallbacks", () => {
    const consumer = consumerConfiguration(config);
    assertFalse("scopes" in consumer);
    for (const subpath of Object.keys(config.exports)) {
      const suffix = subpath === "." ? "" : subpath.slice(1);
      assertEquals(
        consumer.imports[`@consumer/sdk${suffix}`],
        `jsr:@vanity-plates/sdk@${config.version}${suffix}`,
      );
    }
    for (
      const forbidden of [
        "@/",
        "@sdk",
        "@config",
        "@tests/",
        "@tools/",
        "@colibri/core",
      ]
    ) {
      assertFalse(forbidden in consumer.imports);
    }
    assertFalse(
      Object.values(consumer.imports).some((target) =>
        target.startsWith("file:") || target.startsWith(".")
      ),
    );
  });

  it("keeps source aliases inside the copied artifact for unpublished checks", () => {
    const artifact = "file:///isolated/package/";
    const consumer = consumerConfiguration(config, artifact);
    assertEquals(consumer.imports["@consumer/sdk"], artifact + "index.ts");
    assertEquals(consumer.scopes?.[artifact]["@/"], artifact + "src/");
    assertEquals(
      consumer.scopes?.[artifact]["@colibri/core"],
      config.imports["@colibri/core"],
    );
    assertFalse("@/" in consumer.imports);
    assertFalse("@colibri/core" in consumer.imports);
  });
});
