# Inpaint

**English** · [简体中文](README.zh-CN.md)

Paint an area to edit just that part of a photo. Leave the mask empty to edit the whole photo.

[Download Inpaint.exe for Windows x64](https://github.com/marmalade-yuzu/inpaint/releases/latest/download/Inpaint.exe) · [Windows ZIP](https://github.com/marmalade-yuzu/inpaint/releases/latest/download/Inpaint-Windows-x64.zip) · [Mac or Linux source](https://github.com/marmalade-yuzu/inpaint/archive/refs/heads/master.zip)

## Set up on Windows

1. Open **Codex Desktop** or **Google Antigravity** and sign in on this PC. You can also use a supported CLI.
2. Download **Inpaint.exe** above and double-click it. It includes Node.js. You don’t need Git, PowerShell or an installer. This release is unsigned.
3. The editor opens in your browser. Keep the small Inpaint window open. Click **Open editor** there if you need the link again.
4. Under **Provider**, choose OpenAI for Codex, Google for Antigravity or Grok for Imagine 2.0. **Desktop** means the desktop helper connected. A working standalone CLI takes priority.
5. After the last tab closes, Inpaint finishes submitted tasks, waits five seconds, then quits and removes its temporary program files. Relaunch Inpaint to see your results in **Tasks**. Clicking **Quit** or **×** in the small window stops the server immediately and interrupts unfinished tasks.

Some desktop versions do not include a compatible helper. If you see **Reconnect**, update the desktop app, sign in and click **Reconnect**. If that fails, use the CLI below.

### Other Windows options

- **Windows ZIP** includes Node.js and both manuals. Extract the whole folder. Double-click **Start Inpaint.cmd** to start the server or **Check providers.cmd** to check connections. Keep the terminal open while editing. When the last tab closes, the server finishes pending tasks and stops five seconds later. Press **Ctrl+C** to stop immediately.
- **Git checkout** needs [Node.js 24](https://nodejs.org/en/download). Run `git pull` in the Inpaint folder to update. In PowerShell, run `& ".\Start Inpaint.ps1"` or `& ".\Start Inpaint.ps1" -CheckProviders`. If scripts are restricted, run `node .\server.mjs --open` or `node .\scripts\check-providers.mjs` directly. No policy changes are needed. On Windows, both launch scripts and `--open` quit automatically. To keep the server running between visits, run `node server.mjs` without `--open` and open the printed link.

## Set up a CLI on Mac, Linux or Windows

- **ChatGPT** — Install [Codex CLI](https://developers.openai.com/codex/cli/). Run `codex login` and choose ChatGPT. Check your login with `codex login status`.
- **Google** — Install [Antigravity CLI](https://antigravity.google/docs/getting-started/). Run `agy login`. Check your account with `agy usage --json`. If your version has no usage command, Inpaint runs `agy models` instead. **Models available** means the model list loaded. Sign-in and image access are still unconfirmed. Google chooses the image model.
- **Grok Imagine 2.0** — Sign in with the third-party [ProGrok](https://github.com/lidge-jun/progrok) tool using `progrok login`. Keep `progrok proxy --host 127.0.0.1` running on the Inpaint computer at port 18645. Only expose Inpaint to paired devices. Keep the proxy private because it uses your account. Select **Grok · Imagine 2.0**. Testing checks model availability without generating an image. Edits send the crop, mask, prompt and up to three references to xAI via ProGrok. Account limits and charges may apply.

You only need one service. Use your own account. No API key is needed. Your account must support image generation. This independent app relies on the installed tools, which can change over time.

## Set up on Mac or Linux

1. Install [Node.js 24](https://nodejs.org/en/download) and sign in to one tool above.
2. Download and extract the source ZIP. Open a terminal in the folder that contains `server.mjs`.
3. Run `node server.mjs --open`. Keep the terminal open. Press **Ctrl+C** to stop. No npm install is needed.

## Choose a Codex or Antigravity program manually

Inpaint looks for your provider automatically. If it cannot find it, open Inpaint on the computer running the app and click the settings icon next to **Provider**.

1. Click **Browse…**. Choose a trusted command-line helper. For OpenAI, choose `codex.exe`. For Google, choose `agy.exe`. On Mac or Linux the names are `codex` and `agy`. Avoid the desktop app’s main window launcher.
2. Inpaint saves the path on this computer and tests the connection immediately. **Test connection** checks again without generating a photo.
3. If the program moves, browse again or click **Reset to automatic**. Each provider has its own setting.

On LAN or Tailscale you can test the connection. Only the local launcher page can show or change program paths. Linux uses Zenity for the file picker.

## Change the language

Use the menu at the top to choose **English** or **简体中文**. Inpaint starts in your browser’s language if supported. It remembers your choice in this tab. Switching keeps your photo, mask, prompt and layers.

## Take the quick tour

The first time you open Inpaint, a short tour points to the buttons. Use **Next** and **Back** to move between steps. Select **Skip** or press **Esc** to leave. The tour uses no AI credits. A browser cookie remembers that you finished or skipped it.

Click **Quick tour** at the top to replay it. On a small screen, tap the play icon. Try it again while previewing an edit or working in **Layers** to learn about those controls. This README is the full manual.

## Make your first edit

1. Choose **Open photo** or drop a JPEG, PNG or WebP on the canvas.
2. Use **Brush** to paint the area in red. This is your mask. Use **Eraser** to remove extra marks.
3. Under **Describe the edit**, try “Remove the bag and fill in the grass.” Select **Generate edit**.
4. Compare **Before** and **After**. **Discard** takes you back to the mask. **Generate again** replaces the preview and uses your account again.
5. Select **Save PNG** to download a copy at the original size. To change another area, choose **Keep as layer & paint again**.

**To edit the whole photo**, skip the brush and describe your change, then choose **Edit whole photo**. Clearing the mask, erasing the last mark or undoing all marks also switches to this mode. Inpaint sends the entire frame to the provider, up to 2048 pixels on the long side. The saved PNG keeps the original dimensions. You can keep the result as a layer and adjust its opacity.

**Save any later adjustments before leaving.** Layers, undo history and adjustments made after generation stay in this tab. The PNG is one flat image. It includes the visible layers and the current preview, even while you look at Before. It does not store layers or camera details.

## Background edits and notifications

1. Generate an edit and wait until **Run in background** appears. The server has now saved the task. You can close the tab or click **Run in background** to keep editing and submit another task. Tasks run in order. Keep the server computer awake with Inpaint and any required proxy running.
2. Open **Tasks** in the header (the list icon on small screens) to track progress or cancel queued and running edits. Choose **Open result** to compare, blend and export a full-size PNG without generating again. Background results leave your current work untouched.
3. Stopping the server interrupts unfinished tasks. After restarting Inpaint, choose **Open input** to recover the submitted photo, brush strokes, prompt and references. Generating again is a manual step that may use more credits.
4. Local edits trigger desktop alerts on success or failure, even with the tab closed. Turn off alerts for future edits in **Tasks**. System settings can block them. Linux desktops require `notify-send`. LAN HTTP connections show in-page alerts only.

Each access method has a separate task list. Reopening the local launcher restores local tasks. For Tailscale, use the same login. On LAN, pair again with the same browser and address and keep the site’s stored data.

### Get Web Push alerts on iPad

1. On the Mac running Inpaint, open **Devices**. Open the Tailscale **HTTPS** link in Safari on an iPad running [iPadOS 16.4 or later](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/).
2. Tap **Share → Add to Home Screen**. Turn on **Open as Web App** if offered. Launch Inpaint from the new icon.
3. In **Tasks**, check **Push task alerts to this device** and allow notifications. Use **Send test notification** to check delivery without generating an image or using credits. Uncheck the box to stop alerts on this device.

Edits submitted to the same address with the same Tailscale account can trigger success or failure alerts even if you submitted them in regular Safari and closed the browser. Tap an alert to open Tasks. Keep Inpaint running on the Mac with internet access. The server stores each device’s subscription and sends encrypted alerts through the browser’s push service. Alerts omit images, filenames and prompts.

## Use reference photos

Choose **Add** under **Reference photos** or drop up to three photos there. Dropping a photo on the main canvas opens a new photo to edit.

Pick one role for each photo. You can combine them. For example, choose **Face** for Reference 1, **Makeup** for Reference 2 and **Outfit** for Reference 3. Paint all the areas you want to change.

- **Makeup** copies the makeup and asks the AI to keep your features, skin texture and expression. For lipstick alone, paint just the lips.
- **Face** changes who the person looks like. Leave hair outside the mask to keep it.
- **Contact lenses** copies the iris color and pattern. Zoom in and paint the irises, leaving the whites untouched.
- **Hairstyle** changes the cut or shape. **Hair color** changes the color and keeps the cut.
- **Body shape** changes the outline. Cover the old outline and leave room for the new one.
- **Outfit**, **Accessories** and **Pose** copy clothing, items like earrings, or the way someone stands or sits.
- **Lighting** copies light and shadow. **Color grading** copies colors and contrast. **Style** copies the overall look and materials.
- **Use prompt** lets you say what to copy. Try “Use the coat from Reference 1. Keep the original pose.”

### Read or change a preset

Click **Edit preset** beside a reference to see the instructions for that photo. Change the text and click **Done**. Click **Edited** to open it again. Choose **Reset**, then **Done** to restore the default. **Cancel** or **Esc** keeps your last saved text.

Inpaint keeps changes separately for each photo and role until you remove the reference, open another photo or reload the page. Defaults follow the interface language. Your text stays as typed. Both providers get the selected instructions along with any main description when you generate. Editing a preset uses no credits. You can leave the main description blank if you choose a specific role or write your own preset.

Remove references you no longer need. Each edit sends the full frame of each attached reference, resized to at most 1,024 pixels on the long side. Results can vary.

## Fix a hard edge or a ghost outline

Under **Blend edges**, try **Auto** first. You can change these settings without another AI request.

- **Feather** softens the edge inside the mask. Increase it if you see a sharp seam.
- **Inset** brings back some of the original along the edge. Try it if hair or clothing looks cut off.
- **Match surrounding color** helps the edit match nearby colors.
- If an old arm shows through, keep the feather that looks good on the background. Under **Local feather**, choose **Keep edit** and paint over the old arm. The inner circle restores the edit. The outer ring blends it in. Use **Erase** to undo part of the correction.

To fix an older result, open the same original photo and choose **Blend saved PNG…**. Select the PNG you saved from Inpaint. It must still be the same size. Inpaint compares the two images on your device. It can’t recover the original brush strokes or missing details.

## Work with layers

Keep each area on its own layer. For example, keep a face edit before changing a jacket. The next AI edit uses the image made from all visible layers.

Open **Layers**. Click the eye to hide or show a layer. Select the row to rename, move, delete or adjust it. Higher layers cover lower ones. **Opacity** controls how much shows through. Compare **Original** and **Composite**, then return to **Edit** to keep painting.

You can undo the last 50 layer changes. There is no fixed layer count. Large edits use more memory.

## Apple Pencil on iPad

Set up sharing under “Optional Mac app and sharing” below. Open the shared link in Safari on your iPad and choose a photo.

- The first time you use a pen, Inpaint turns off **Finger drawing** to keep your palm from painting. Lift the pen, then drag with one finger to pan or pinch to zoom. Tap the zoom percentage to fit the photo.
- **Pen pressure** is on by default. Press lightly for a fine stroke or harder to reach the size set by the slider. This works for the mask brush, eraser and local feather tools. Turn pressure off for a fixed width. Pens without pressure use the slider size. If your browser reports hover, you can preview the brush before touching down.
- Turn **Finger drawing** back on to paint with one finger and pan or zoom with two. Your browser remembers both settings.

## Shortcuts

- **B** selects the brush. **E** selects the eraser. **[** and **]** change the brush size.
- Scroll to zoom. Hold **Space** and drag to move. Click the zoom percentage to fit the photo.
- Press **Ctrl+Z** to undo and **Ctrl+Shift+Z** to redo. On Mac, use **Command** instead of Ctrl. In Edit, these work on brush strokes first. In Layers, they work on layers.

## What leaves your computer?

The normal launcher only accepts connections from this computer. Each friend runs a separate copy. The editor works in your browser. It checks your sign-in when you choose a provider.

When you generate, the selected tool sends the crop, mask, description and references to its provider. The crop can include the whole photo. The provider may count a cancelled request. The tools and providers may keep images or logs.

To reopen tasks, the editor also saves the full-size composite at submission, strokes, crop, mask, prompt, references and generated result on the computer running Inpaint. Remote devices send the full composite to that computer even for a small edit. You can delete individual tasks and their files in **Tasks**. Each list keeps the latest 20 finished tasks. Records expire seven days after submission and are cleaned up while the server runs or when it next starts. The folders are `~/Library/Application Support/Inpaint/tasks` on Mac, `%LOCALAPPDATA%\Inpaint\tasks` on Windows and `$XDG_CONFIG_HOME/Inpaint/tasks` on Linux (by default `~/.config/Inpaint/tasks`).

## If something goes wrong

- **Can’t connect** — In the Windows ZIP, try **Check providers.cmd**. For a CLI, check the login command above. Restart Inpaint after installing a tool. Choose the right provider and click **Reconnect**.
- **Generate edit is grey** — Open a photo. Enter a description or choose a reference role. Check that the provider is connected.
- **The saved PNG won’t load** — Use the same original and the unmodified PNG. Try the same browser.
- **Colors look different** — The browser works in 8-bit sRGB. It may display some photos differently. Check the exported file before sharing it.

## Optional Mac app and sharing

With Swift and the macOS command-line tools installed, run `./build.sh` from the source folder. Open `.build/Inpaint.app`. Quit it from the Dock to stop the server.

Sharing is optional. If you set it up, open **Devices** on the Mac. Paired devices can use your connected accounts. Only pair devices you trust.

- For encrypted access, use the HTTPS link on a device signed in to the Mac owner’s Tailscale account.
- On a trusted local network, open a listed HTTP link and enter the eight-digit code. HTTP sends photos and codes without encryption. Each code works once, expires after five minutes and allows five tries. A paired tab can connect for up to 12 hours. Quit the app to end all sessions.

For setup, save a file called `~/Library/Application Support/Inpaint/network.json` with permissions `0600`. Replace the example values with your own. Use a dedicated port. The local network prefix is the first three numbers of the Mac’s IPv4 address, followed by a dot. The local name is optional.

```json
{
  "port": 8098,
  "lanPrefix": "192.168.5.",
  "lanName": "host.local",
  "tailHost": "host.example.ts.net:8447",
  "login": "owner@example.com"
}
```

For the example above, run `tailscale serve --bg --https=8447 http://127.0.0.1:8098`. Restart the app after a network change. To stop sharing, quit the app, remove the settings file and run `tailscale serve --https=8447 off` for that port.

## Build and test from source

- Run `node --test "Tests/*.test.mjs"` for local checks.
- For browser tests, run `npm install --prefix .build playwright pngjs` and `.build/node_modules/.bin/playwright install chromium --only-shell`. Run `node Tests/browser.mjs`, `node Tests/pencil.mjs`, `node Tests/layers.mjs`, `node Tests/language.mjs`, `node Tests/tour.mjs`, `node Tests/whole.mjs`, `node Tests/auto-quit.mjs`, `node Tests/jobs.mjs`, `node Tests/push.mjs` and `node Tests/presets.mjs`. These tests use simulated edits. With Playwright WebKit installed, run `node Tests/pencil.mjs --webkit`, `node Tests/jobs.mjs --webkit` and `node Tests/push.mjs --webkit` to check gestures, tasks and simulated push subscriptions in WebKit.
- Run `python scripts/windows-zip.py` with Python 3 to build the Windows ZIP under `.build/dist`. It checks the Node.js download and includes the runtime and its license. On Windows x64 the same command uses the .NET Framework C# compiler to build `Inpaint.exe` with the ZIP embedded. Run `node Tests/windows-exe.mjs` to test it without opening a browser. The Windows test uses mock CLI and desktop helpers. It does not test live image generation.
