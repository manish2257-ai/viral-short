# Workspace

## Overview

pnpm workspace monorepo using TypeScript. Each package manages its own dependencies.

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Database**: PostgreSQL + Drizzle ORM
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Build**: esbuild (CJS bundle)

## Key Commands

- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- `pnpm --filter @workspace/api-server run dev` — run API server locally

See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details.

## Artifacts

### Viral Fact Video Generator (`artifacts/fact-video-app`)
- **Kind**: React + Vite web app
- **Preview path**: `/`
- **Purpose**: Full-stack video generator app. Users upload an image and MP3, type a title/fact/author, and download a viral 1080×1920 vertical MP4 with text overlays.

### API Server (`artifacts/api-server`)
- **Kind**: Express API
- **Preview path**: `/api`
- **Key endpoints**:
  - `POST /api/generate-video` — accepts multipart form (image + audio + text fields), runs FFmpeg, returns `{ downloadUrl }`.
  - `GET /api/download/:filename` — serves the generated MP4 and deletes it after download.
- **Dependencies**: `multer` (file uploads), `fluent-ffmpeg` + system FFmpeg 6.1 (video generation)
- **Temp storage**: `artifacts/api-server/uploads/` — files are cleaned up after generation/download.
- **Static frontend**: `artifacts/api-server/public/index.html` — legacy plain HTML fallback page (not used in production).

## Video Generation Details

- Output: 1080×1920, 9:16 aspect ratio, H.264 video, AAC audio
- Duration: matches audio length (clamped to 5–30 sec)
- Text overlays via FFmpeg `drawtext` filter:
  - **Title**: top, white bold, red semi-transparent background box, fade-in animation
  - **Fact**: center, black text, yellow semi-transparent background box, fade-in animation
  - **Fact By**: bottom, white text, dark semi-transparent background box, fade-in animation
- Line wrapping is applied to both title and fact text automatically
- System FFmpeg at `/nix/store/.../bin/ffmpeg` (v6.1.2) is used directly via `exec`
