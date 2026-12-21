# Inpaint

A single-purpose local photo editor. Open Inpaint from your Mac’s Applications folder, choose a photo, paint the area in coral and describe what should appear there. Select **Generate edit** and compare **Before** and **After**. **Save PNG** downloads the edited version at the original dimensions. **Keep edit & paint again** makes that version the base for a new edit. **Discard** goes back to the mask. Closing or refreshing the tab loses unsaved work.

Use B and E to switch between brush and eraser, brackets to change size, Command-Z to undo a stroke and Shift-Command-Z to redo. Scroll to zoom, hold Space and drag to pan, and click the zoom percentage to fit. Turn off **Match surrounding color** to compare the uncorrected patch without another generation.

## How it works

The browser decodes JPEG, PNG and WebP into an 8-bit sRGB canvas. The helper listens on a random loopback port with a per-run token. It checks the local Codex sign-in and refuses API-key sessions. Generating sends the prompt, a crop with context and a black-and-white mask to OpenAI through Codex. The crop can cover the whole photo on small images or large selections. Requests use your plan allowance. Cancel stops the local request but may not prevent usage. The helper removes its temporary input files when the request ends. Codex can retain its generated images and logs locally.

The browser resizes the generated crop to fit and copies RGB only where brush coverage reaches 50 percent. It preserves the original canvas alpha and all unselected pixels. Optional tone matching estimates a color shift from the unpainted context and applies it only inside the mask. The model can still move objects within the patch. Check alignment and seams before saving. Transparency, high bit depth, color management and JPEG decoding can affect comparisons to the source file. PNG output does not preserve original camera metadata or a layered edit history. No claims are made about AI labels.

## Run and test

Requires modern Node.js (tested on 24), the local Codex CLI (tested on 0.179.0) signed in with ChatGPT, and a current browser. No separate API key. Run `node server.mjs` and open the address printed in the terminal. Keep the session link private. For the macOS launcher, run `./build.sh` with Swift and the macOS command-line tools installed. Open the resulting `.build/Inpaint.app`. Quit the launcher from its Dock icon when done. Only this Mac can access the helper.

Run `node --test Tests/*.test.mjs` for offline checks. The browser test uses a synthetic fixture and a simulated backend by default. Run `npm install --prefix .build playwright pngjs`, then `.build/node_modules/.bin/playwright install chromium --only-shell` and `node Tests/browser.mjs`. Pass an existing generated blue-circle PNG as the first argument to replay a real edit without another request.
