import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(root, "dist");
const host = "127.0.0.1";
const port = Number(process.env.PORT) || 8090;

const types = {
    ".js": "text/javascript; charset=utf-8",
    ".map": "application/json; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
};

function headers(res) {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Private-Network", "true");
    res.setHeader("Cache-Control", "no-store");
}

function resolveFile(urlPath) {
    const pathname = decodeURIComponent(urlPath.split("?")[0]);
    if (pathname === "/loader.dev.user.js" || pathname === "/loader.user.js") return path.join(root, "loader.dev.user.js");
    if (pathname === "/docs/samples" || pathname.startsWith("/docs/samples/")) {
        const sample = path.resolve(root, `.${pathname}`);
        const sampleRoot = path.join(root, "docs", "samples");
        if (sample !== sampleRoot && !sample.startsWith(sampleRoot + path.sep)) return null;
        return sample;
    }
    const abs = path.resolve(dist, `.${pathname}`);
    if (abs !== dist && !abs.startsWith(dist + path.sep)) return null;
    return abs;
}

const server = http.createServer((req, res) => {
    headers(res);
    if (req.method === "OPTIONS") {
        res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
        res.setHeader("Access-Control-Allow-Headers", "*");
        res.writeHead(204);
        res.end();
        return;
    }
    if (req.method !== "GET" && req.method !== "HEAD") {
        res.writeHead(405);
        res.end("只读服务");
        return;
    }
    const file = resolveFile(req.url || "/");
    if (!file) {
        res.writeHead(403);
        res.end("禁止访问");
        return;
    }
    fs.stat(file, (err, stat) => {
        if (err || !stat.isFile()) {
            res.writeHead(404);
            res.end("找不到文件");
            return;
        }
        res.writeHead(200, {
            "Content-Type": types[path.extname(file).toLowerCase()] || "application/octet-stream",
            "Content-Length": stat.size,
        });
        if (req.method === "HEAD") res.end();
        else fs.createReadStream(file).pipe(res);
    });
});

server.listen(port, host, () => {
    console.log(`LianScene 本地服务：http://${host}:${port}/`);
    console.log(`安装脚本：http://${host}:${port}/loader.dev.user.js`);
    console.log(`场景模块：http://${host}:${port}/assets/main.js`);
});
