import express, { type Express, type Request, type Response, type NextFunction } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import path from "node:path";
import router from "./routes";
import { logger } from "./lib/logger";

const app: Express = express();

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use("/api", router);

// Serve the frontend static files from /public (relative to cwd = artifact root)
const publicDir = path.resolve(process.cwd(), "public");
app.use(express.static(publicDir));

// Serve index.html for root
app.get("/", (_req, res) => {
  res.sendFile(path.join(publicDir, "index.html"));
});

// ── Global JSON error handler (catches multer and other middleware errors) ───
// Must be 4-argument to be recognised by Express as an error handler
// eslint-disable-next-line @typescript-eslint/no-unused-vars
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  const status = (err as NodeJS.ErrnoException & { status?: number }).status ?? 400;
  res.status(status).json({ error: err.message ?? "Unknown error" });
});

export default app;
