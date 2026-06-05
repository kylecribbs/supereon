/**
 * Build script for the SecureAI Forge VS Code extension.
 *
 * Uses esbuild to bundle src/extension.ts → dist/extension.js.
 * The 'vscode' module is external (provided by the VS Code runtime).
 */
const esbuild = require("esbuild");

const args = process.argv.slice(2);
const watch = args.includes("--watch");

async function main() {
  const ctx = await esbuild.context({
    entryPoints: ["src/extension.ts"],
    outfile: "dist/extension.js",
    bundle: true,
    external: ["vscode"],
    format: "cjs",
    platform: "node",
    sourcemap: true,
    minify: false,
    tsconfig: "tsconfig.json",
    logLevel: "info",
  });

  if (watch) {
    await ctx.watch();
    console.log("[esbuild] watching for changes...");
  } else {
    await ctx.rebuild();
    await ctx.dispose();
    console.log("[esbuild] build complete");
  }
}

main().catch((err) => {
  console.error("[esbuild] build failed:", err);
  process.exit(1);
});
