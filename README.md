# Smart WhiteBoard

A frontend-only React, TypeScript, Vite, Tailwind CSS, HTML Canvas whiteboard migrated from a Java Swing application. The web app does not depend on the original Java source; the original [Hand.png](./Hand.png) remains as a pointer-asset reference.

## Features

- Resizable source editor and whiteboard workspace; responsive desktop, tablet, and mobile layouts.
- Pen, highlighter, eraser, fill, text, line, arrow, rectangle, and ellipse tools; mouse, touch, and stylus input.
- Five animated sketch presets, traced image sketches, up to 20 images per upload, and color reveal for color-mode images.
- Animated handwriting with syntax colors, decimal speed entry (0–1000×) and slider, progress controls, automatic scroll-follow, and hand-plus-marker, marker-only, or no-pointer modes.
- Optional continued writing appends on the same line, starts a new line, or moves to the next A4-height page; normal writes replace prior animated writing while preserving manual marks.
- Undo/redo, clear drawings, zoom, configurable colors/opacity/brush size, shape fills, text formatting, and light/dark themes.
- Canvas viewport margins: 1pt on the top, left, and bottom; 1.5pt on the right. **Clear all** removes source and board content; Undo restores it and its writing progress.
- Text insertion offers 65+ font-family choices and includes bundled Noto Sans Devanagari for Unicode Nepali.
- TXT, Java, Markdown, PDF, DOCX, and legacy DOC import. All document extraction runs in the browser.
- Versioned JSON import/export, PNG export, and automatic local persistence through IndexedDB.

Saved boards stay in the current browser profile. This application does not provide cloud backup, accounts, or synchronization.

## Requirements

- Node.js 22.13 or later (PDF.js currently requires Node.js 22.13+ for the development toolchain).
- npm.

## Local development

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. Do not serve `index.html` with VS Code Live Server: the app entry is TSX and needs Vite to compile it and provide the correct module MIME type. Paste or import source text; the editor accepts large documents (including 100,000 characters, subject to browser memory). Press **Write** to animate it. Drawing tools operate on the scrollable, zoomable canvas.

## Checks and production build

```sh
npm run typecheck
npm test
npm run build
npm run preview
```

`npm run build` runs the TypeScript project checks and creates the static Vite bundle in `dist/`. PDF.js is code-split into its own client-side chunk and worker.

## Deploy to Vercel

1. Push the repository to GitHub and import it in Vercel.
2. Select the **Vite** framework preset (or use the detected defaults).
3. Use `npm run build` as the build command and `dist` as the output directory.
4. No environment variables or backend services are required.

The app has no client-side routes, so no rewrite configuration is needed. IndexedDB data is local to each browser and is not included in deployments or shared between users.

## Data and format notes

- JSON exports include board operations and embedded image data. PNG output is a raster snapshot and is subject to browser canvas dimension limits; very tall boards may need to be shortened before export.
- Legacy `.doc` extraction uses the browser worker API from `@file-viewer/doc`. Validate it with representative documents from your environment before relying on fidelity for complex Word layouts.
- PDF import extracts selectable text; it does not OCR scanned pages.
- Font choices other than Noto Sans Devanagari use fonts installed on the user's device. Preeti's legacy keyboard encoding is not bundled; use Unicode Nepali text with Noto Sans Devanagari.
- Image tracing is bounded to the source application's 140-by-120 processing grid. Color mode reveals traced color cells after the outline animation.
- `MIGRATION_REPORT.md` records the source inventory, parity checklist, and known differences. `WEB_ARCHITECTURE.md` records the approved design baseline.
