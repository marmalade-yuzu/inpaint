# Inpaint

Paint a mask, edit with your own ChatGPT or Google account and blend the result in your browser. Inpaint runs a small server on your computer. You can use it without Git, an API key or a shared server.

## Windows quick start

1. [Download Inpaint for Windows x64](https://github.com/marmalade-yuzu/inpaint/releases/latest/download/Inpaint-Windows-x64.zip) and choose **Extract All**. The release includes Node.js and its license. The GitHub source ZIP requires a separate Node.js installation.
2. Install **one** of the following command-line tools on the same PC and sign in with your own account. Use the native Windows installer for the tool you choose. A browser or desktop app login alone may not sign in the CLI.
   - For [OpenAI Codex CLI](https://developers.openai.com/codex/cli/), run `codex login` in PowerShell and choose ChatGPT. Check with `codex login status`.
   - For [Google Antigravity CLI](https://antigravity.google/docs/getting-started/), run `agy login` in PowerShell. Check with `agy usage --json`.
3. Open the extracted folder and double-click **Start Inpaint.cmd**. Leave the terminal open. If the browser stays closed, copy the full private link printed in the terminal into your browser. Keep that link to yourself.
4. Select the matching **Provider** above **Generate edit**. OpenAI is selected on first launch. If you only installed Antigravity, switch to Google. Restart Inpaint if you just installed a CLI and it cannot find it.

Press Ctrl+C in the terminal to stop. This launcher listens on this computer only. Each friend runs their own copy. The project owner’s computer can be offline.

## macOS, Linux and source downloads

Install [Node.js 24](https://nodejs.org/en/download) and one of the CLIs above for your OS. Download and extract the [source ZIP](https://github.com/marmalade-yuzu/inpaint/archive/refs/heads/master.zip), open a terminal in the folder containing `server.mjs`, and run `node server.mjs --open`. No npm install is needed to run Inpaint. See below for the optional macOS app.

## Before generating

This is an independent editor. Image generation depends on your account, provider limits and compatible CLI versions. Provider updates can change support. Inpaint sends your selected crop, mask, prompt and any references through the chosen CLI. A large selection can include the entire photo. The provider may retain files and logs. You can edit masks, adjust edges and export locally. Only generation requests an AI edit.

## Edit a photo

Choose a photo, paint the area in coral and describe what should appear there. Select **Generate edit** and compare **Before** and **After**. **Save PNG** downloads the edited version at the original dimensions. **Keep as layer & paint again** adds the edit to the layer stack and starts a new mask. **Discard** goes back to the mask. Closing or refreshing the tab loses unsaved work.

Use B and E to switch between brush and eraser, brackets to change size, Command-Z to undo a stroke and Shift-Command-Z to redo. Scroll to zoom, hold Space and drag to pan, and click the zoom percentage to fit. Turn off **Match surrounding color** to compare the uncorrected patch without another generation.

## Layers and undo

Keep an edit for each area you want to control separately. Only kept edits become layers. **Generate again** replaces the pending preview. A new generation uses the visible composite as its source. Choose **Layers** to compare **Original** and **Composite** without losing an unfinished mask. The top row draws last. The eye toggles visibility. Select a row to rename, reorder, delete, change opacity or revisit its blend settings. These operations run locally without a generation. Each layer uses its original generated pixels, mask and color correction. Changes underneath can reveal a different background through the feathered edges.

In **Layers**, undo and redo cover the last 50 layer changes, including adding or deleting a layer. Use the buttons or Command/Ctrl-Z and Shift-Command/Ctrl-Z. In **Edit**, these shortcuts act on the current brush strokes first. The layers and history live only in the current tab. Opening a different photo or refreshing clears them. **Save PNG** exports a flattened image of the visible stack including any pending preview, even when comparing against the original.

## Blend the edges

After generation, **Blend edges** appears above the reference list. **Feather** fades from the original into the edit over the chosen number of original-image pixels. **Inset** pulls the edit inward, restoring original hair, skin or fabric along the edge. **Match surrounding color** also compensates for local color differences near the seam. These controls work inside the mask. **Auto** resets the sliders, with a wider default for face edits. Use zero for both sliders and turn off color matching to see the hard cut. All adjustments start from the same unblended pixels and run in the browser without another generation.

If a wider feather brings back a silhouette from the original photo, set **Feather** for the background and choose **Local feather → Keep edit**. Paint over the ghost outline. The inner circle restores the generated pixels with zero feather and inset. The outer ring eases back into your regular blend. Keep the outer ring in the background when possible. **Erase** removes the local correction. Hold Space to pan. The brush works on a preview and on visible layers, stays inside the original selection and respects layer opacity. Use the local undo buttons during preview or layer history after keeping the edit.

To fix an older edit, save the PNG first. Open the same unedited original in a fresh tab and select **Blend saved PNG…** under the brush controls. Choose the same-size PNG exported from Inpaint. The editor infers the region from differing pixels, so use the same browser and avoid resizing, re-encoding or other edits. Check the preview and save a new PNG. Recovery cannot reconstruct the original brush strokes or the unmasked AI output.

## Choose a provider

Select **Provider** above **Generate edit**. Inpaint remembers your selection in this tab. Changing providers checks the selected sign-in and keeps the mask, references and prompt. An error never sends the edit to another service.

- **OpenAI · GPT Image** is the default. It requires Codex signed in with ChatGPT.
- **Google · Antigravity** uses the signed-in Antigravity CLI on your computer. Check the account with `agy usage --json`. If needed, run `agy login` on the Mac. Google chooses the built-in image model. Inpaint cannot pin or verify its version. The Google helper runs in a temporary workspace with terminal, MCP and URL operations denied. Antigravity may retain the conversation and image artifacts.

Both options use the same selection, reference controls and local PNG export. Selecting a provider checks availability without submitting photos. **Generate edit** sends the crop, mask, attached reference frames and instructions to that provider. Anyone authorized to use the editor can use either connected account. Review paired devices before sharing access.

## Reference photos

1. Open the photo to edit and paint the area that may change.
2. Under **Reference photos**, choose **Add** or drop up to three images into that section. Dropping a file on the main canvas opens it as a new target.
3. Choose **Face**, **Body shape**, **Outfit**, **Pose** or **Style** for each reference. Add a prompt if you want finer control. With **Use prompt**, describe the feature you want from the numbered photo.
4. Select **Generate edit** and compare the result. Reference matching is generative, so identity and proportions can vary.

For a face edit, mask the facial features and keep the hair outside the selection if you want it unchanged. For a body shape edit, include the existing silhouette and enough room for the intended outline. You can combine roles, for example “Use the face from Reference 1 and proportions from Reference 2. Keep the pose and outfit.”

Each reference is resized locally to at most 1,024 pixels on its longest side. The full reference frame accompanies each generation until you remove it or open a new target. Cropping sensitive details before attaching a reference limits what gets sent. Use Tailscale for encrypted access from another device.

## How it works

The browser decodes JPEG, PNG and WebP into an 8-bit sRGB canvas. The launcher opens a loopback URL with a per-run token. It checks the selected local account. Codex must use ChatGPT sign-in. The crop can cover the whole photo on small images or large selections. Requests use your plan allowance. Cancel stops the local request but may not prevent usage. The helper removes its temporary input files when the request ends. Both clients can retain their generated images and logs locally.

The browser resizes the generated crop to fit and copies RGB only where brush coverage reaches 50 percent. It preserves the original canvas alpha and all unselected pixels. Optional tone matching estimates a color shift from the unpainted context and applies it only inside the mask. The model can still move objects within the patch. Check alignment and seams before saving. Transparency, high bit depth, color management and JPEG decoding can affect comparisons to the source file. PNG output does not preserve original camera metadata or a layered edit history. No claims are made about AI labels.

## Run and test

Requires modern Node.js (tested on 24), a current browser, and a signed-in Codex CLI (tested on 0.179.0) or Antigravity CLI (tested on 1.6.0). No separate API key. Run `node server.mjs` and open the address printed in the terminal. Keep the session link private. For the macOS launcher, run `./build.sh` with Swift and the macOS command-line tools installed. Open the resulting `.build/Inpaint.app`. Quit the launcher from its Dock icon when done. The standalone Node command stays loopback-only. The launcher uses the optional network settings described below.

Run `node --test Tests/*.test.mjs` for offline checks. The browser test uses a synthetic fixture and a simulated backend by default. Run `npm install --prefix .build playwright pngjs`, then `.build/node_modules/.bin/playwright install chromium --only-shell` and `node Tests/browser.mjs`. Run `node Tests/layers.mjs` to verify layer editing with two overlapping synthetic patches. Optionally pass an existing blue-circle PNG, Google result JPEG and reference PNG as the three arguments to replay edits without another request.

To build the Windows release from source, run `python scripts/windows-zip.py` with Python 3. The script checks the official Node.js archive checksum, includes only the runtime, license and listed editor files, and writes the ZIP under `.build/dist`. The Windows CI test starts this package with a mock Codex client. It does not exercise live accounts.

## Open from another device with the optional macOS launcher

Keep Inpaint open on the Mac. Open **Devices** in the Mac launcher’s browser tab to see the current URLs.

- Use the HTTPS address on devices signed into the Mac owner’s Tailscale account. The helper verifies the identity header supplied by Tailscale Serve over loopback. Tagged devices without that identity cannot use this route.
- On a trusted LAN, open a listed HTTP address and enter the code from **Devices**. Opening Devices replaces the previous code. Each code is valid for five minutes, one use and up to five attempts. The paired tab can submit edits for up to 12 hours or until the helper restarts. LAN traffic, including the code, session and photos, is unencrypted. Prefer Tailscale on shared networks.
- To revoke sessions, quit Inpaint. To disable sharing permanently, remove the launcher’s network settings file, disable only Inpaint’s Serve port with `tailscale serve --https=8447 off`, and reopen the app.

### Launcher configuration

The optional settings live outside the repository in `~/Library/Application Support/Inpaint/network.json` (mode 0600). The launcher binds loopback and the Mac’s active Ethernet/Wi-Fi IPv4 addresses within the configured /24 at startup. Restart it after a LAN address change. The LAN hostname is optional. Example settings follow.

```json
{
  "port": 8098,
  "lanPrefix": "192.168.5.",
  "lanName": "host.local",
  "tailHost": "host.example.ts.net:8447",
  "login": "owner@example.com"
}
```

Use a dedicated, unused Tailscale Serve HTTPS port matching the configured hostname, for example `tailscale serve --bg --https=8447 http://127.0.0.1:8098`. The route persists when the app quits. Reserve this backend port for Inpaint.
