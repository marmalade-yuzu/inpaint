// English is the source text and fallback. Never translate filenames, user
// prompts or layer names. Presets have their own bilingual defaults.
const zh = {
  Tasks: '任务',
  'Run in background': '转到后台',
  'Submission unconfirmed. Check Tasks before trying again.':
    '无法确认任务是否提交成功。请先查看「任务」，再决定是否重试。',
  'Submitting… Keep this tab open.': '正在提交，请先别关闭页面…',
  'Reconnecting…': '正在重新连接…',
  'Edit complete · View tasks': '图片已生成 · 查看任务',
  'Edit failed · View tasks': '生成失败 · 查看任务',
  'Running in background · View tasks': '已转到后台 · 查看任务',
  'Desktop alerts for new tasks': '新任务结束时发送桌面通知',
  'Push task alerts to this device': '向此设备推送任务通知',
  'Get alerts for this Tailscale account even with the page closed.':
    '关闭网页后也能收到这个 Tailscale 账号的任务通知。',
  'In Safari, tap Share → Add to Home Screen. Open Inpaint from its icon, then enable alerts in Tasks.':
    '在 Safari 中轻点「分享」→「添加到主屏幕」。从主屏幕打开 Inpaint，再到「任务」里开启推送。',
  'Web Push needs iOS or iPadOS 16.4 or later.': '网页推送需要 iOS 或 iPadOS 16.4 及以上版本。',
  'Allow notifications for Inpaint in Settings, then reopen the app.':
    '请在系统设置中允许 Inpaint 发送通知，然后重新打开应用。',
  'For Web Push, open the Tailscale HTTPS link from Devices.':
    '需要推送通知时，请使用「连接设备」中的 Tailscale HTTPS 链接。',
  'Send test notification': '发送测试通知',
  'Test sent. Check Notification Center on this device.': '测试已发送，请查看这台设备的通知中心。',
  'Test failed. Check the connection or turn alerts off and on again.':
    '测试失败。请检查网络，或关闭推送后重新开启。',
  'Could not update push notifications. Please try again.': '无法更新推送设置，请重试。',
  'Could not connect to the notification service.': '无法连接到通知服务。',
  'Connecting…': '正在连接…',
  Retry: '重试',
  'Browser alerts for new tasks': '新任务结束时发送浏览器通知',
  'Alerts appear on this computer, even with this tab closed. System settings may block them.':
    '关闭标签页后，这台电脑仍可收到通知。请确保系统允许通知。',
  'Allow notifications in your browser settings to enable alerts.': '请先在浏览器设置中允许通知。',
  'Keep this tab open for browser alerts.': '要收到浏览器通知，请保持此标签页打开。',
  'Only in-page alerts are available here.': '当前环境仅支持页面内提醒。',
  'Inpaint saves the full photo, mask, references and result on the server for up to 7 days. Manage them in Tasks.':
    'Inpaint 会在服务器上保存完整照片、蒙版、参考图和结果，最多保留 7 天。可在「任务」中删除。',
  'Inpaint keeps the latest 20 finished tasks for up to 7 days. Save a PNG to keep a copy.':
    '最近 20 条已结束的任务最多保留 7 天。想长期保留图片，请保存 PNG。',
  'You can close this tab after submission. Keep Inpaint running on the server.':
    '提交成功后可以关闭网页，请保持服务器上的 Inpaint 运行。',
  'No tasks yet. Generate an edit to get started.': '还没有任务。点击生成后，任务会显示在这里。',
  'The queue is full. Try again shortly.': '任务队列已满，请稍后再试。',
  Queued: '排队中',
  Running: '生成中',
  Completed: '已完成',
  Failed: '失败',
  Cancelled: '已取消',
  'Open result': '打开结果',
  'Open input': '恢复输入',
  'Delete task': '删除任务',
  'Delete this task, its input and its result from the server?':
    '从服务器删除这条任务及其输入和结果吗？',
  'Open this task and replace the current photo and edits?': '打开这条任务并替换当前照片和修改吗？',
  'Invalid task input.': '任务数据无效。',
  'Task not found.': '找不到这条任务，可能已过期或被删除。',
  'Cancel this task first.': '请先取消这条任务。',
  'Could not process this task.': '无法处理这条任务，请检查服务器和可用磁盘空间。',
  'Inpaint stopped before this edit finished. Open the input to try again.':
    '生成完成前 Inpaint 已停止运行。可以恢复输入后重试。',
  'Quick tour': '新手引导',
  Skip: '跳过',
  Back: '上一步',
  Next: '下一步',
  Finish: '完成',
  Language: '语言',
  Close: '关闭',
  Devices: '连接设备',
  'Check ChatGPT sign-in through Codex': '检查 Codex 的 ChatGPT 登录状态',
  'Check Google sign-in through Antigravity': '检查 Antigravity 的 Google 登录状态',
  'Checking sign-in…': '正在检查登录状态…',
  'Google · Desktop': 'Google · 桌面版',
  'ChatGPT · Desktop': 'ChatGPT · 桌面版',
  'Open Codex Desktop and sign in with ChatGPT, then reconnect. If it still fails, install Codex CLI.':
    '请打开 Codex 桌面版，用 ChatGPT 登录后重新连接。如果仍无法连接，请安装 Codex CLI。',
  'Open Antigravity and sign in, then reconnect. If it still fails, install Antigravity CLI.':
    '请打开 Antigravity 桌面版，登录后重新连接。如果仍无法连接，请安装 Antigravity CLI。',
  'Could not verify the Antigravity desktop helper. Update Antigravity and sign in, or install Antigravity CLI.':
    '无法验证 Antigravity 桌面版的辅助程序。请更新并登录 Antigravity，或安装 Antigravity CLI。',
  'Google · Models available': 'Google · 已获取模型',
  'Antigravity listed models but could not confirm sign-in.':
    '已获取 Antigravity 模型列表，登录状态尚未确认。',
  'Grok connected': '已连接 Grok',
  'Check Grok Imagine through ProGrok': '通过 ProGrok 检查 Grok Imagine',
  'Model available. Editing access and quota are checked when you generate.':
    '已获取模型，生成时会检查图片编辑权限和额度。',
  'Run ProGrok on the Inpaint computer at 127.0.0.1:18645. Testing checks the model list without generating an image.':
    '请在运行 Inpaint 的电脑上启动 ProGrok，地址为 127.0.0.1:18645。测试连接只检查模型列表，不会生成图片。',
  'ProGrok sends the crop or whole photo, mask, prompt and references to xAI. Usage limits and charges may apply.':
    '生成时会通过 ProGrok 把裁剪区域或整张照片、蒙版、描述和参考图发给 xAI。可能消耗额度或产生费用。',
  'Connecting to Grok': '正在连接 Grok',
  'Editing with Grok Imagine': 'Grok Imagine 正在修改图片',
  'Start ProGrok on this computer at 127.0.0.1:18645, then reconnect.':
    '请在运行 Inpaint 的电脑上启动 ProGrok（127.0.0.1:18645），然后重新连接。',
  'Grok timed out. Your original is unchanged.': 'Grok 超时了。原图没有变化。',
  'Could not read the Grok model list.': '无法读取 Grok 模型列表。',
  'Check your ProGrok login and Grok Imagine access.':
    '请检查 ProGrok 登录状态和 Grok Imagine 使用权限。',
  'Check your Grok usage limits and try again later.': '请检查 Grok 剩余额度，稍后再试。',
  'Grok request failed. Check ProGrok and your connection.':
    'Grok 请求失败。请检查 ProGrok 和网络连接。',
  'Grok Imagine 2.0 is unavailable for this account.': '当前账号无法使用 Grok Imagine 2.0。',
  'Grok returned no usable image. Try a different edit.':
    'Grok 没有返回可用的图片。请换个描述再试。',
  'Google connected': '已连接 Google',
  'ChatGPT connected': '已连接 ChatGPT',
  Reconnect: '重新连接',
  'Open photo': '打开照片',
  'Save PNG': '保存 PNG',
  'Photo workspace': '照片编辑区',
  'Paint on the photo to mark the edit area': '在照片上涂出要修改的区域',
  'Drop a photo here': '把照片拖到这里',
  'Paint to edit one area, or leave it blank to edit the whole photo.':
    '涂抹可限定修改范围，留空可编辑整张照片。',
  'Choose photo': '选择照片',
  'JPEG, PNG or WebP': '支持 JPEG、PNG 和 WebP',
  Before: '修改前',
  After: '修改后',
  Original: '原图',
  Composite: '合成图',
  Connecting: '正在连接',
  Cancel: '取消',
  'No photo open': '尚未打开照片',
  'Zoom out': '缩小',
  'Zoom in': '放大',
  'Fit photo to window': '让照片适应窗口大小',
  Fit: '适应窗口',
  Edit: '编辑',
  Layers: '图层',
  'Undo layer change': '撤销图层操作',
  'Redo layer change': '重做图层操作',
  'Choose Edit, generate a preview and keep it as your first layer.':
    '选择“编辑”，生成预览后，把结果保留为第一个图层。',
  'Original photo': '原始照片',
  'Layer name': '图层名称',
  'Move layer up': '上移图层',
  'Move layer down': '下移图层',
  'Delete layer': '删除图层',
  Opacity: '不透明度',
  Hidden: '已隐藏',
  'Show {n}': '显示{n}',
  'Hide {n}': '隐藏{n}',
  'Keep or discard this preview first': '请先保留或放弃本次预览',
  'Manage kept edits': '管理已保留的修改',
  'Layers stay in this tab until you reload or open another photo. Save PNG exports the visible layers as one image.':
    '刷新页面或打开另一张照片会清空图层。“保存 PNG”会把可见图层合成一张图。',
  'These adjustments affect only the selected layer.': '这些设置只影响选中的图层。',
  'Show this layer to see your adjustments.': '显示这个图层即可查看调整效果。',
  Mask: '蒙版',
  Auto: '自动',
  'Undo stroke': '撤销笔画',
  'Redo stroke': '重做笔画',
  Clear: '清空',
  Discard: '放弃本次修改',
  'Brush (B)': '画笔 (B)',
  'Eraser (E)': '橡皮擦 (E)',
  Brush: '画笔',
  Eraser: '橡皮擦',
  'Brush size': '画笔大小',
  'Pen pressure': '笔压控制粗细',
  'Finger drawing': '手指绘制',
  'Use two fingers to pan and zoom.': '双指拖动或捏合缩放画布。',
  'Draw with Apple Pencil. Drag with a finger to pan or pinch to zoom.':
    '用 Apple Pencil 绘制，单指移动画布，双指捏合缩放。',
  'Paint over ghost outlines inside the mask.': '在蒙版内涂掉残留的轮廓。',
  'Only the painted area will change.': '只修改涂过的区域。',
  'Open a PNG saved from this original and blend its edges locally':
    '打开用这张原图导出的 PNG，在本机调整边缘',
  'Blend saved PNG…': '调整已保存的 PNG…',
  'Blend edges': '调整边缘',
  Feather: '羽化',
  Inset: '边缘内缩',
  'Match surrounding color': '匹配周围颜色',
  'Local feather': '局部羽化',
  'Undo brush stroke': '撤销笔画',
  'Redo brush stroke': '重做笔画',
  'Undo edge stroke': '撤销局部羽化笔画',
  'Redo edge stroke': '重做局部羽化笔画',
  'Keep edit': '保留生成效果',
  Erase: '擦除',
  'Switch back to the edited view to paint.': '切回修改后或合成图即可涂抹。',
  'Show the selected layer and raise opacity to paint.': '请先显示选中的图层，并调高不透明度。',
  'Brush over a correction to restore the regular feather.': '擦掉局部调整，恢复原来的羽化效果。',
  'Paint over ghost outlines inside the mask. Hold Space to pan.':
    '涂掉蒙版内的重影。按住空格键拖动画面。',
  'Original showing through? Brush with Keep edit to remove feather locally.':
    '原图露出来了？用“保留生成效果”涂掉重影。',
  'Adjust the edge inside your mask. No new generation needed.': '在蒙版内调整边缘，无需重新生成。',
  'Blending the differences between the two photos locally. No images are uploaded.':
    '在本机调整两张照片之间的差异，不上传图片。',
  'Feather softens the edge. Inset brings back the original along the border. Both stay inside the mask.':
    '羽化让边缘过渡更柔和。边缘内缩可以露出更多原图。两者只影响蒙版内的区域。',
  'Reference photos': '参考图',
  'Attach up to three photos': '最多添加 3 张参考图',
  Add: '添加',
  'Optional · Add or drop up to 3 photos here.': '可选，最多添加或拖入 3 张参考图。',
  'Use prompt': '按描述使用',
  Face: '脸部',
  Makeup: '妆容',
  'Contact lenses': '美瞳',
  Hairstyle: '发型',
  'Hair color': '发色',
  Accessories: '饰品',
  Lighting: '光影',
  'Color grading': '色调',
  'Edit preset': '编辑预设',
  'Edit preset for Reference {n}': '编辑参考图 {n} 的预设',
  Edited: '已修改',
  'Reference prompt': '参考图提示词',
  Reset: '恢复默认',
  'This text goes with this reference when you generate. Add any extra requests in the main description.':
    '生成时会把这段提示词和这张参考图一起发送。其他要求可以写在主界面的修改描述里。',
  'Paint only where you want makeup, like the eyelids or lips. Use Face to change identity.':
    '只涂想改妆的部位，比如眼皮或嘴唇。想换长相时再选“脸部”。',
  'Zoom in and paint just the irises. Keep the whites of the eyes outside the mask.':
    '放大后只涂虹膜，避开眼白。',
  'Enter a preset of 1 to 1,200 characters.': '提示词长度应为 1 到 1200 个字符。',
  'Body shape': '体型',
  Outfit: '服装',
  Pose: '姿势',
  Style: '风格',
  'Describe the edit': '描述想要的修改',
  'Remove the object and fill in the background…': '移除这个物体，补全背景…',
  'Choose a role or mention Reference {n} in the prompt.':
    '选择参考用途，或在描述里写明如何使用参考图 {n}。',
  'The prompt is optional with a role selected.': '已选择参考用途，可以不填描述。',
  'Paint over the face. Leave hair outside the mask to keep it.':
    '涂抹脸部。如果要保留头发，请避开头发。',
  'Paint the original outline and leave room inside the mask for the new shape.':
    '涂满原来的身体轮廓，并为新轮廓多留一些空间。',
  'Optional details, such as “keep the original lighting”…': '可以补充要求，例如“保留原来的光线”…',
  'Use the jacket from Reference {n}…': '换成参考图 {n} 里的外套…',
  'Reference {n}': '参考图 {n}',
  'Remove reference {n}': '移除参考图 {n}',
  Provider: '服务商',
  'Provider settings': '服务商设置',
  'Automatic detection': '自动检测',
  'Custom path': '自定义路径',
  'No program detected': '未检测到程序',
  'Browse…': '浏览…',
  'Reset to automatic': '恢复自动检测',
  'Test connection': '测试连接',
  Connected: '已连接',
  'Choose a program on this computer…': '请在本机选择程序…',
  'Choose a trusted {n} file. Inpaint remembers it on this computer and tests it right away.':
    '请选择可信的 {n} 文件。Inpaint 会在本机记住路径并立即测试连接。',
  'Change program paths on the computer running Inpaint.':
    '请在运行 Inpaint 的电脑上修改程序路径。',
  'Could not open the file picker on this computer.': '无法在本机打开文件选择窗口。',
  'Select the matching provider executable.': '请选择对应服务商的可执行文件。',
  'The selected program is unavailable. Browse again or reset to automatic.':
    '所选程序不可用。请重新浏览或恢复自动检测。',
  'Select the command-line helper, not the desktop window.':
    '请选择命令行辅助程序，避免选到桌面应用。',
  'Could not read the provider path. Reset to automatic.': '无法读取程序路径，请恢复自动检测。',
  'Wait for the current operation to finish.': '请等待当前操作完成。',
  'Edit whole photo': '编辑整张照片',
  'Edit whole photo again': '重新编辑整张照片',
  'Whole photo': '整张照片',
  'No mask. The whole photo can change. Paint to limit the edit.':
    '未涂抹时会编辑整张照片。涂抹可限定修改范围。',
  'Paint an area or leave the mask empty to edit the whole photo.':
    '涂抹可限定修改范围，留空可编辑整张照片。',
  'Generate edit': '生成',
  'Generate again': '重新生成',
  'Keep as layer & paint again': '保留为图层，继续编辑',
  'Saved PNG': '已保存的 PNG',
  'Scroll to zoom · Hold Space to pan': '滚轮缩放 · 按住空格键拖动画面',
  'Use [ and ] to resize the brush': '按 [ 和 ] 调整画笔大小',
  'The crop or whole photo, mask, prompt and references go to Google through Antigravity when you generate. Google usage limits apply.':
    '生成时会通过 Antigravity 把裁剪区域或整张照片、蒙版、描述和参考图发给 Google，使用你的 Google 额度。',
  'The crop or whole photo, mask, prompt and references go to OpenAI when you generate. This uses your ChatGPT allowance.':
    '生成时会把裁剪区域或整张照片、蒙版、描述和参考图发给 OpenAI，使用你的 ChatGPT 额度。',
  'Connect another device': '连接其他设备',
  'For encrypted access, open this link on a device signed into your Tailscale account.':
    '在登录了同一 Tailscale 账号的设备上打开此链接，即可加密访问。',
  'Local network': '局域网',
  'Use a trusted LAN only. Photos and pairing details travel over unencrypted HTTP.':
    '仅在可信的局域网内使用。HTTP 不会加密照片和配对信息。',
  'One use within five minutes. Only pair devices you trust to use your connected accounts.':
    '配对码 5 分钟内有效，只能使用一次。配对设备可使用你已连接的账号，请只连接可信设备。',
  Done: '完成',
  'Pair with Inpaint': '与 Inpaint 配对',
  'On the Mac, open Inpaint and select Devices. Enter the eight-digit code shown there.':
    '在 Mac 上打开 Inpaint，点击“连接设备”，再把显示的 8 位配对码填在这里。',
  'Pairing code': '配对码',
  Connect: '连接',
  'Use this HTTP link only on a trusted LAN. For encrypted access, use Tailscale.':
    '仅在可信的局域网内使用此 HTTP 链接。需要加密时，请使用 Tailscale。',
  'Open another photo and discard unsaved edits?': '打开另一张照片并放弃未保存的修改吗？',
  'Choose a JPEG, PNG or WebP photo.': '请选择 JPEG、PNG 或 WebP 照片。',
  'This photo is too large for the editor. Try a smaller copy.': '照片太大，请先缩小尺寸。',
  'Attach up to three reference photos.': '最多可以添加 3 张参考图。',
  'Could not prepare that reference.': '无法读取这张参考图。',
  'No differences found. Open the original first, then select the saved edit.':
    '两张图片相同。请先打开原图，再选择已保存的修改版。',
  'Nearly every pixel differs. Use the same original and the unmodified Inpaint PNG.':
    '两张图片差异太大。请使用同一张原图和 Inpaint 直接导出的 PNG。',
  'Select the PNG exported by Inpaint.': '请选择 Inpaint 导出的 PNG。',
  'The edited PNG must have the same dimensions as the original.': 'PNG 的尺寸必须与原图一致。',
  'Paint over the part you want to change first.': '请先涂出要修改的区域。',
  'Could not export this photo.': '无法导出这张照片。',
  'Preparing the crop': '正在裁剪图片',
  'Preparing your crop': '正在裁剪图片',
  'Connecting to Codex': '正在连接 Codex',
  'Connecting to Antigravity': '正在连接 Antigravity',
  'Sending crop, mask and references': '正在发送裁剪区域、蒙版和参考图',
  'Sending the crop and mask': '正在发送裁剪区域和蒙版',
  'Editing with GPT Image': 'GPT Image 正在修改图片',
  'Editing with Google Antigravity': 'Google Antigravity 正在修改图片',
  'Install Codex CLI and run codex login with ChatGPT, then restart Inpaint.':
    '请安装 Codex CLI，运行 codex login 并用 ChatGPT 登录，然后重启 Inpaint。',
  'Install Antigravity CLI and run agy login, then restart Inpaint.':
    '请安装 Antigravity CLI，运行 agy login 登录，然后重启 Inpaint。',
  'Sign in to Codex with ChatGPT to continue. API keys are disabled.':
    '请用 ChatGPT 登录 Codex。这里不支持 API 密钥。',
  'Codex timed out. Your original is unchanged.': 'Codex 超时了。原图没有变化。',
  'Stopped.': '已停止。',
  'Codex disconnected. Check your ChatGPT login and Codex version.':
    'Codex 连接已断开。请检查 ChatGPT 登录状态和 Codex 版本。',
  'No image was returned. Try another description.': '没有收到图片，请换个描述再试。',
  'Unexpected image output folder.': '图片输出位置不正确。',
  'Expected a PNG result.': '返回的图片不是 PNG。',
  'Install the Antigravity CLI on this computer to use Google.':
    '请在这台电脑上安装 Antigravity CLI 后再使用 Google。',
  'Could not verify Antigravity. Check the connection and run agy login on this computer.':
    '无法验证 Antigravity。请检查网络并在这台电脑上运行 agy login。',
  'Antigravity timed out. Your original is unchanged.': 'Antigravity 超时了。原图没有变化。',
  'Antigravity CLI unavailable on this computer.': '这台电脑无法使用 Antigravity CLI。',
  'Google edit failed. Check Antigravity sign-in and usage on this computer.':
    'Google 生成失败。请检查 Antigravity 登录状态和剩余额度。',
  'Antigravity could not complete this edit. Check your Google usage and connection.':
    'Antigravity 未能完成修改。请检查 Google 额度和网络。',
  'Antigravity returned no usable image. Try a different edit or check your Google usage.':
    'Antigravity 没有返回可用的图片。请换个描述或检查 Google 额度。',
  'Request a new code from Devices on the Mac.': '请在 Mac 的“连接设备”中获取新配对码。',
  'Incorrect code. Please try again.': '配对码有误，请重试。',
  'Pair this device.': '请先配对这台设备。',
  'Open this page from the Inpaint launcher.': '请用 Inpaint 启动器打开此页面。',
  'Use the Inpaint editor.': '请使用 Inpaint 编辑器。',
  'Network sharing is disabled.': '未开启网络共享。',
  'Expected a PNG image.': '请选择 PNG 图片。',
  'Invalid PNG crop.': '无法读取裁剪的 PNG 图片。',
  'Invalid reference number or role.': '参考图编号或用途有误。',
  'Invalid reference photo dimensions.': '参考图尺寸有误。',
  Forbidden: '无权访问',
  'Unknown provider.': '未知的服务商。',
  'Not found': '找不到页面',
  'Use a smaller mask.': '请缩小涂抹区域。',
  'Describe the edit or choose a reference role.': '请填写修改描述或选择参考图用途。',
  'Keep the description under 1,801 characters.': '描述不能超过 1800 个字符。',
  'Crop size mismatch.': '裁剪区域与蒙版尺寸不一致。',
  'An edit is already in progress.': '已有修改正在进行，请稍候。',
  'Failed to fetch': '连接失败，请确认 Inpaint 仍在运行。',
  'Load failed': '加载失败，请确认 Inpaint 仍在运行。',
  'Could not start Codex.': '无法启动 Codex。',
  'Loading…': '正在加载…',
};

export function t(text, value) {
  const chinese = document.documentElement.lang === 'zh-CN';
  let label = chinese && Object.hasOwn(zh, text) ? zh[text] : text;
  if (chinese && text.startsWith('Could not start Codex. '))
    label = zh['Could not start Codex.'] + text.slice('Could not start Codex.'.length);
  return value === undefined ? label : label.replace('{n}', () => value);
}

// Bind only the original page and template nodes, before the user opens
// a file. This preserves icons and keeps user content out of the dictionary.
export function setupLanguage(onChange) {
  const bindings = [];
  for (const root of [
    document.body,
    ...Array.from(document.querySelectorAll('template'), (el) => el.content),
  ]) {
    const nodes = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (nodes.nextNode()) {
      const node = nodes.currentNode;
      const key = node.data.trim().replace(/\s+/g, ' ');
      if (Object.hasOwn(zh, key))
        bindings.push(() => {
          node.data = t(key);
        });
    }
    for (const el of root.querySelectorAll('[title], [aria-label]')) {
      for (const attr of ['title', 'aria-label']) {
        const key = el.getAttribute(attr);
        if (key) bindings.push(() => el.setAttribute(attr, t(key)));
      }
    }
  }
  const selectors = document.querySelectorAll('.language');
  function setLanguage(lang) {
    document.documentElement.lang = lang;
    for (const select of selectors) select.value = lang;
    for (const update of bindings) update();
    onChange();
  }
  for (const select of selectors)
    select.onchange = () => {
      sessionStorage.setItem('inpaint-language', select.value);
      setLanguage(select.value);
    };
  const preferred = sessionStorage.getItem('inpaint-language') ?? navigator.language;
  setLanguage(/^zh\b/i.test(preferred) ? 'zh-CN' : 'en');
}
