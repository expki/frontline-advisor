// Builds the add-on into dist/. Run with: npm run build
// npm run build:dev also runs it on localhost, for testing against a local game.
import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const dev = process.argv.includes("--dev");
const out = path.join(here, "dist", dev ? "dev" : "firefox");

fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(path.join(here, "static"), out, { recursive: true });
fs.copyFileSync(path.join(here, "LICENSE"), path.join(out, "LICENSE"));

await build({
  entryPoints: [path.join(here, "src/main.ts")],
  tsconfig: path.join(here, "tsconfig.json"),
  outfile: path.join(out, "advisor.js"),
  bundle: true,
  format: "iife",
  // Left readable, since add-on reviewers and users may want to check it.
  minify: false,
  target: "firefox140",
  legalComments: "inline",
  // The list of maps comes along with the game's types, and nothing reads it.
  plugins: [
    {
      name: "no-map-list",
      setup: (b) =>
        b.onLoad({ filter: /Maps\.gen\.ts$/ }, async ({ path: file }) => {
          const source = await fs.promises.readFile(file, "utf8");
          const start = source.search(/export const maps\b/);
          if (start < 0) return { contents: source, loader: "ts" };
          return {
            contents: `${source.slice(0, start)}\nexport const maps = [];`,
            loader: "ts",
          };
        }),
    },
  ],
  banner: {
    js: "// Frontline Advisor. Unofficial. Contains code © OpenFront and Contributors, AGPL-3.0-only.",
  },
});

const manifestPath = path.join(out, "manifest.json");
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
if (dev) {
  manifest.content_scripts[0].matches.push("*://localhost/*");
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
}

const zip = path.join(
  here,
  "dist",
  `frontline-advisor-${manifest.version}.zip`,
);
if (!dev) {
  fs.rmSync(zip, { force: true });
  execFileSync("zip", ["-qr", zip, "."], { cwd: out });
}
console.log(dev ? out : zip);
