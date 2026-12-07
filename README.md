# Signal Lab

A browser-based editor for ASCII, dithering and glitch effects. Load an image or video, build an effect stack or node graph, and export a still or an animated sequence.

## What’s in the editor

- ASCII and Braille rendering with custom characters and colors
- Halftone, dithering, pixel sorting, pixelation, RGB shift, CRT, VHS and block displacement
- A node graph with masks, blending, transforms, displacement maps and procedural sources
- A timeline with keyframes for effect intensity and secondary parameters
- PNG, JPEG and text export, plus MP4, WebM and PNG frame sequences
- Local autosave and portable `.glitchproj` files

Images and videos are processed in the browser. The demo image is from NASA’s STS-41B mission.

## Getting started

Use Node.js 20.19+ or 22.12+.

```sh
npm ci
npm run dev
```

Open the local address printed by Vite. Choose **Open image**, drop or paste an image, or use **Project options → Open video**. Select a preset or add effects from the stack. Open **Effect graph** to connect nodes, and **Timeline** to add keyframes.

Export settings are in the **Export** menu. Project files contain the source media and effect settings. Video encoding requires a browser that supports the selected codec.

## Development

```sh
npm run build       # Type-check and build
npm test            # Unit tests
npx playwright install chromium
npm run test:e2e    # Browser tests
```

The browser suite uses FFmpeg and ffprobe for its video fixtures and export checks. Set `CHROMIUM_PATH` to an existing Chromium executable if needed. `PLAYWRIGHT_BROWSER=firefox` and `PLAYWRIGHT_BROWSER=webkit` select the other browser engines after their Playwright dependencies are installed.

The app uses React, TypeScript, Vite, Three.js, React Flow and Mediabunny. [PLAN.md](PLAN.md) tracks the remaining work.

## Current limitations

- Video exports contain no audio. Codec and resolution support depend on the browser and device.
- The timeline animates the two main numeric parameters of effect nodes. Graph-node animation and Temporal Mosh are still planned.
- Preview rendering is limited to a 1600 px long edge. Export offers sizes up to 3840 px and may be limited by device memory or GPU capabilities.
- The editor is under development. The performance target for a five-second 1080p animation at 30 FPS has not yet been verified across target devices.

## License

[GNU GPL v3.0](LICENSE)
