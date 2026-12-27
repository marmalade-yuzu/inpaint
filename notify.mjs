import { spawn } from 'node:child_process';
import { win32 } from 'node:path';

// Only fixed messages reach the desktop, including on a locked screen.
export function notifyCompletion(
  status,
  language,
  { platform = process.platform, systemRoot = process.env.SystemRoot, launch = spawn } = {},
) {
  if (status !== 'completed' && status !== 'failed') return;
  const chinese = language === 'zh-CN';
  const message =
    status === 'completed'
      ? chinese
        ? '图片已生成。打开「任务」查看结果。'
        : 'Edit complete. Open Tasks to see the result.'
      : chinese
        ? '图片生成失败。打开「任务」查看详情。'
        : 'Edit failed. Open Tasks for details.';
  let command, args;
  if (platform === 'darwin') {
    command = '/usr/bin/osascript';
    args = ['-e', `display notification "${message}" with title "Inpaint"`];
  } else if (platform === 'win32') {
    if (!systemRoot || !win32.isAbsolute(systemRoot)) return;
    command = win32.join(systemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const script = `
      Add-Type -AssemblyName System.Windows.Forms
      Add-Type -AssemblyName System.Drawing
      $icon = New-Object System.Windows.Forms.NotifyIcon
      try {
        $icon.Icon = [System.Drawing.SystemIcons]::Information
        $icon.Text = 'Inpaint'
        $icon.Visible = $true
        $icon.ShowBalloonTip(5000, 'Inpaint', '${message}', [System.Windows.Forms.ToolTipIcon]::Info)
        Start-Sleep -Seconds 5
      } finally { $icon.Dispose() }
    `;
    args = ['-NoProfile', '-NonInteractive', '-STA', '-Command', script];
  } else if (platform === 'linux') {
    command = '/usr/bin/notify-send';
    args = ['Inpaint', message];
  } else return;

  try {
    const child = launch(command, args, {
      // Let the Windows launcher remove its temporary directory on exit.
      cwd: platform === 'win32' ? systemRoot : undefined,
      stdio: 'ignore',
      windowsHide: true,
      signal: AbortSignal.timeout(12000),
    });
    child.on('error', () => {});
    child.unref();
  } catch {
    // Desktop notifications are optional. A launch failure cannot undo an edit.
  }
}
