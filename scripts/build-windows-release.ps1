$ErrorActionPreference = 'Stop'

$projectRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$previousFlags = $env:CARGO_ENCODED_RUSTFLAGS
$separator = [string][char]31
$pathFlags = @(
    "--remap-path-prefix=$env:USERPROFILE=/rust-user"
    "--remap-path-prefix=$projectRoot=/workspace/ChessLab"
) -join $separator

if ([string]::IsNullOrEmpty($previousFlags)) {
    $env:CARGO_ENCODED_RUSTFLAGS = $pathFlags
} else {
    $env:CARGO_ENCODED_RUSTFLAGS = "$previousFlags$separator$pathFlags"
}

$buildExitCode = 1
Push-Location -LiteralPath $projectRoot
try {
    npm.cmd run tauri -- build --bundles nsis
    $buildExitCode = $LASTEXITCODE
} finally {
    if ($null -eq $previousFlags) {
        Remove-Item Env:CARGO_ENCODED_RUSTFLAGS -ErrorAction SilentlyContinue
    } else {
        $env:CARGO_ENCODED_RUSTFLAGS = $previousFlags
    }
    Pop-Location
}

exit $buildExitCode
