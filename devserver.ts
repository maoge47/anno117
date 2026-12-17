import http from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { build, context } from "esbuild";
import type { Plugin } from "esbuild";
import generateGoodsList from "./tools/generate-goods-list.ts";
import generateItemsList from "./tools/generate-items-list.ts";

const ROOT = import.meta.dirname;
const SHARED_ANALYSIS_DIR = path.join(ROOT, ".shared");
const SHARED_ANALYSIS_FILE = path.join(SHARED_ANALYSIS_DIR, "save-analysis.json");

// Load .env (e.g. CHECK_PRECOMMIT) without extra dependencies. tsx does not
// load it automatically; process.loadEnvFile needs Node 20.12+.
if (typeof process.loadEnvFile === "function") {
    try {
        process.loadEnvFile(path.join(ROOT, ".env"));
    } catch {
        // no .env file — defaults apply
    }
}

function color(hex: string): string {
    const n = parseInt(hex.slice(1), 16);
    return `\x1b[38;2;${(n >> 16) & 255};${(n >> 8) & 255};${n & 255}m`;
}

const logo = () => {
    console.log(color("#d4b89b"));
    console.log("        ##############        ");
    console.log("         ############                                 __                      ");
    console.log("         #####  #####                                /  |                     ");
    console.log("       ######    ######                          ____$$ |  ______   __     __ ");
    console.log("      ######      ######          ______        /    $$ | /      \\ /  \\   /  |");
    console.log("     ######        ######        /      |      /$$$$$$$ |/$$$$$$  |$$  \\ /$$/ ");
    console.log("    ######          ######       $$$$$$/       $$ |  $$ |$$    $$ | $$  /$$/  ");
    console.log("   ######            ######                    $$ \\__$$ |$$$$$$$$/   $$ $$/   ");
    console.log(" ########            ########                  $$    $$ |$$       |   $$$/    ");
    console.log("##########          ##########                  $$$$$$$/  $$$$$$$/     $/     ");
    console.log(`\n ${color("#e7cfb6")}=== Anno 117: Calculator === `);
};

const { values } = parseArgs({
    args: process.argv,
    options: {
        build: {
            type: "boolean",
            default: false,
        },
        commit: {
            type: "boolean",
            default: false,
        },
        dev: {
            type: "boolean",
            default: false,
        },
    },
    strict: true,
    allowPositionals: true,
});

if (values.commit) {
    // check env variable
    if (!process.env.CHECK_PRECOMMIT || process.env.CHECK_PRECOMMIT === "false") {
        process.exit(0);
    }
}

console.clear();

logo();
await generateGoodsList({ showList: false, devmode: !values.build });
await generateItemsList({ showList: false, devmode: !values.build });

if (values.build) {
    console.log(`\n${color("#acf3ff") + "[Developer Server] " + color("#1394bf")}Building for production ...`);

    const src = path.join(ROOT, "src");
    const docs = path.join(ROOT, "docs");

    await fs.rm(docs, { recursive: true, force: true });
    await fs.mkdir(docs, { recursive: true });

    await build({
        entryPoints: [path.join(src, "ts", "entry.ts")],
        bundle: true,
        minify: true,
        format: "esm",
        target: "es2020",
        outfile: path.join(docs, "ts", "entry.js"),
    });

    // copy static assets and styles
    await fs.cp(path.join(src, "assets"), path.join(docs, "assets"), { recursive: true });
    await fs.cp(path.join(src, "css"), path.join(docs, "css"), { recursive: true });

    // the source page loads ./ts/entry.ts; production loads the bundled file
    const html = (await fs.readFile(path.join(src, "index.html"), "utf-8"))
        .replace("./ts/entry.ts", "./ts/entry.js");
    await fs.writeFile(path.join(docs, "index.html"), html);

    // SW must be at the root so its scope covers the entire origin.
    await fs.copyFile(path.join(src, "assets", "data", "sw.js"), path.join(docs, "sw.js"));
    await fs.copyFile(path.join(ROOT, "CNAME"), path.join(docs, "CNAME")).catch(() => { /* optional */ });

    console.log(`\n${color("#acf3ff") + "[Developer Server] " + color("#1394bf")}Build completed! Output in ./docs/`);
}

if (values.dev) {
    const src = path.join(ROOT, "src");
    const assets = path.join(src, "assets");

    let bundle = "";
    const capture: Plugin = {
        name: "capture",
        setup(b) {
            b.onEnd((result) => {
                if (result.errors.length === 0 && result.outputFiles?.[0]) {
                    bundle = result.outputFiles[0].text;
                }
            });
        },
    };

    const ctx = await context({
        entryPoints: [path.join(src, "ts", "entry.ts")],
        bundle: true,
        format: "esm",
        platform: "browser",
        target: "es2020",
        outfile: "entry.js",
        write: false,
        sourcemap: "inline",
        plugins: [capture],
        logLevel: "silent",
    });
    await ctx.watch();
    if (!bundle) {
        await ctx.rebuild();
    }

    const mime: Record<string, string> = {
        ".html": "text/html; charset=utf-8",
        ".js": "text/javascript; charset=utf-8",
        ".mjs": "text/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".txt": "text/plain; charset=utf-8",
        ".png": "image/png",
        ".webp": "image/webp",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".svg": "image/svg+xml",
        ".ico": "image/x-icon",
        ".ttf": "font/ttf",
        ".woff": "font/woff",
        ".woff2": "font/woff2",
    };

    const send = (res: ServerResponse, status: number, type: string, body: string | Buffer) => {
        res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store" });
        res.end(body);
    };

    const server = http.createServer(async (req: IncomingMessage, res: ServerResponse) => {
        try {
            const url = new URL(req.url ?? "/", "http://localhost");

            if (url.pathname === "/" || url.pathname === "/index.html") {
                const html = (await fs.readFile(path.join(src, "index.html"), "utf-8"))
                    .replace("./ts/entry.ts", "/ts/entry.js");
                send(res, 200, mime[".html"]!, html);
                return;
            }

            if (url.pathname === "/ts/entry.js") {
                send(res, 200, mime[".js"]!, bundle);
                return;
            }

            if (url.pathname === "/api/analysis") {
                if (req.method === "GET") {
                    const data = await fs.readFile(SHARED_ANALYSIS_FILE, "utf-8").catch(() => null);
                    if (!data) {
                        send(res, 404, mime[".json"]!, JSON.stringify({ error: "No shared analysis yet" }));
                        return;
                    }
                    send(res, 200, mime[".json"]!, data);
                    return;
                }
                if (req.method === "POST") {
                    const chunks: Buffer[] = [];
                    for await (const chunk of req) chunks.push(Buffer.from(chunk));
                    const body = Buffer.concat(chunks).toString("utf-8");
                    try {
                        const parsed = JSON.parse(body);
                        if (!parsed || !Array.isArray(parsed.requirements) || !Array.isArray(parsed.populations)) {
                            send(res, 400, mime[".json"]!, JSON.stringify({ error: "Invalid analysis payload" }));
                            return;
                        }
                    } catch {
                        send(res, 400, mime[".json"]!, JSON.stringify({ error: "Invalid JSON" }));
                        return;
                    }
                    await fs.mkdir(SHARED_ANALYSIS_DIR, { recursive: true });
                    await fs.writeFile(SHARED_ANALYSIS_FILE, body, "utf-8");
                    send(res, 200, mime[".json"]!, JSON.stringify({ ok: true }));
                    return;
                }
                send(res, 405, mime[".txt"]!, "Method not allowed");
                return;
            }

            // Serve SW from root with Service-Worker-Allowed header so its
            // scope covers the entire origin (not just /assets/data/).
            if (url.pathname === "/sw.js") {
                const sw = await fs.readFile(path.join(assets, "data", "sw.js"));
                res.writeHead(200, {
                    "Content-Type": "application/javascript",
                    "Service-Worker-Allowed": "/",
                    "Cache-Control": "no-store",
                });
                res.end(sw);
                return;
            }

            if (url.pathname.startsWith("/css/")) {
                const rel = decodeURIComponent(url.pathname.slice("/css".length));
                const cssRoot = path.join(src, "css");
                const target = path.resolve(cssRoot, "." + rel);
                if (target !== cssRoot && !target.startsWith(cssRoot + path.sep)) {
                    send(res, 403, mime[".txt"]!, "Forbidden");
                    return;
                }
                const data = await fs.readFile(target).catch(() => null);
                if (!data) {
                    send(res, 404, mime[".txt"]!, "Not found");
                    return;
                }
                send(res, 200, mime[path.extname(target).toLowerCase()] ?? "application/octet-stream", data);
                return;
            }

            if (url.pathname.startsWith("/assets")) {
                const rel = decodeURIComponent(url.pathname.slice("/assets".length));
                const target = path.resolve(assets, "." + rel);
                if (target !== assets && !target.startsWith(assets + path.sep)) {
                    send(res, 403, mime[".txt"]!, "Forbidden");
                    return;
                }
                const stat = await fs.stat(target).catch(() => null);
                if (!stat) {
                    send(res, 404, mime[".txt"]!, "Not found");
                    return;
                }
                if (stat.isDirectory()) {
                    send(res, 404, mime[".txt"]!, "Not found");
                    return;
                }
                const data = await fs.readFile(target);
                send(res, 200, mime[path.extname(target).toLowerCase()] ?? "application/octet-stream", data);
                return;
            }

            send(res, 404, mime[".txt"]!, "Not found");
        } catch (e) {
            send(res, 500, mime[".txt"]!, `Error: ${e}`);
        }
    });

    const port = Number(process.env.PORT ?? 3000);
    server.listen(port, () => {
        console.log(`\n${color("#beffac") + "[Developer Server] " + color("#67bd72")}Listening on http://localhost:${port}`);
    });
}

//reset
console.log('\x1b[0m');
