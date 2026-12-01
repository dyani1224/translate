import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// 개발 중에는 api/ 폴더의 함수를 vite 가 직접 실행한다. 배포(Vercel)에서는 같은 파일이 서버 함수가 된다.
function apiDev(): Plugin {
  const routes: Record<string, string> = { "/api/fetch": "/api/fetch.ts", "/api/gt": "/api/gt.ts" };
  return {
    name: "api-dev",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url ?? "/", "http://localhost");
        const file = routes[url.pathname];
        if (!file) return next();
        try {
          const mod = await server.ssrLoadModule(file);
          const out: Response = await mod.GET(new Request(url, { method: "GET" }));
          res.statusCode = out.status;
          out.headers.forEach((v, k) => res.setHeader(k, v));
          res.end(Buffer.from(await out.arrayBuffer()));
        } catch (e) {
          console.error(e);
          res.statusCode = 500;
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify({ error: "문제가 생겼어요" }));
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), apiDev()],
  server: { host: "0.0.0.0", port: 5173, allowedHosts: true },
});
