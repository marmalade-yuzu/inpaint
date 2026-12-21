param([switch]$CheckProviders)

# Use the caller's PowerShell environment, including its Node version manager.
$node = Join-Path $PSScriptRoot 'runtime\node.exe'
if (-not (Test-Path -LiteralPath $node -PathType Leaf)) {
    if (Get-Command node -ErrorAction SilentlyContinue) {
        $node = 'node'
    } else {
        $node = @(
            "$env:ProgramFiles\nodejs\node.exe"
            "$env:LOCALAPPDATA\Programs\nodejs\node.exe"
            "$env:LOCALAPPDATA\Volta\bin\node.exe"
            "$env:USERPROFILE\scoop\shims\node.exe"
        ) | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
    }
}
if (-not $node) {
    throw 'Node.js was not found. Download Inpaint.exe from https://github.com/marmalade-yuzu/inpaint/releases/latest'
}
if ($CheckProviders) {
    & $node (Join-Path $PSScriptRoot 'scripts\check-providers.mjs')
} else {
    & $node (Join-Path $PSScriptRoot 'server.mjs') --open
}
exit $LASTEXITCODE
