import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const apkPath = path.join(repoRoot, ".nsh", "out", "OneDriveVideoPlayer-android-arm64.apk");
const port = Number(process.env.APK_PORT || 8788);

function getLanIp() {
  const nets = os.networkInterfaces();
  for (const [name, addrs] of Object.entries(nets)) {
    if (/clash|tun|tap|vethernet|wsl|loopback|virtual/i.test(name)) continue;
    for (const addr of addrs ?? []) {
      if (addr.family === "IPv4" && !addr.internal && !addr.address.startsWith("198.18.")) {
        return addr.address;
      }
    }
  }
  return "127.0.0.1";
}

const server = http.createServer((req, res) => {
  const url = (req.url || "/").split("?")[0];
  if (url === "/apk" || url === "/OneDriveVideoPlayer-android-arm64.apk") {
    if (!fs.existsSync(apkPath)) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("APK not found. Run scripts/package-android.ps1 first.");
      return;
    }
    const stat = fs.statSync(apkPath);
    res.writeHead(200, {
      "Content-Type": "application/vnd.android.package-archive",
      "Content-Length": stat.size,
      "Content-Disposition": 'attachment; filename="OneDriveVideoPlayer-android-arm64.apk"',
      "Cache-Control": "no-store",
    });
    fs.createReadStream(apkPath).pipe(res);
    return;
  }

  const exists = fs.existsSync(apkPath);
  const stat = exists ? fs.statSync(apkPath) : null;
  const sizeMb = stat ? (stat.size / 1024 / 1024).toFixed(2) : "0";
  const mtime = stat ? stat.mtime.toLocaleString() : "N/A";
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
  res.end(`<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>OneDrive Video Player APK</title>
  <style>
    body{font-family:system-ui,-apple-system,sans-serif;background:#0f1115;color:#f5f7fa;margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px}
    .card{max-width:380px;width:100%;background:#181b22;border:1px solid #2b303b;border-radius:18px;padding:24px;text-align:center}
    h1{font-size:20px;margin:0 0 8px}
    p{color:#9ca3af;font-size:13px;margin:0 0 20px}
    a.btn{display:block;background:#3b82f6;color:#fff;text-decoration:none;font-weight:600;padding:14px 18px;border-radius:12px;font-size:15px}
    .meta{margin-top:14px;font-size:12px;color:#6b7280}
  </style>
</head>
<body>
  <div class="card">
    <h1>OneDrive Video Player</h1>
    <p>Android arm64-v8a · libmpv + shadcn-nsh</p>
    <a class="btn" href="/apk">下载并安装 APK (${sizeMb} MB)</a>
    <div class="meta">更新时间：${mtime}</div>
  </div>
</body>
</html>`);
});

server.listen(port, "0.0.0.0", () => {
  const ip = getLanIp();
  console.log(`APK_PAGE=http://${ip}:${port}/`);
  console.log(`APK_DIRECT=http://${ip}:${port}/apk`);
});
