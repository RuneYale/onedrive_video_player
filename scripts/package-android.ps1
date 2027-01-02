<#
.SYNOPSIS
    Builds an installable Android arm64-v8a APK with libmpv.so bundled and signed.

.DESCRIPTION
    1. Runs `nsh package --target android --abi arm64-v8a` with Android NDK, LLVM, and JDK configured.
    2. Injects `assets/native/android/arm64-v8a/libmpv.so` into `lib/arm64-v8a/libmpv.so` inside the APK.
    3. Re-aligns with `zipalign -P 16 -f 4` and signs with `apksigner` (debug keystore by default, or custom keystore).
    4. Verifies the final APK signature and prints its path and size.

.EXAMPLE
    .\scripts\package-android.ps1
    .\scripts\package-android.ps1 -SkipNshBuild   # Reuse existing .nsh/out APK and only inject libmpv.so + resign
#>
[CmdletBinding()]
param(
    [string]$AndroidHome = $(if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { "$env:LOCALAPPDATA\Android\Sdk" }),
    [string]$Keystore = "",
    [string]$KeyAlias = "",
    [string]$KeystorePassword = "",
    [switch]$SkipNshBuild
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
Push-Location $RepoRoot

try {
    if (-not (Test-Path $AndroidHome)) {
        throw "Android SDK not found at '$AndroidHome'. Set -AndroidHome or `$env:ANDROID_HOME."
    }

    # Resolve latest installed NDK and build-tools.
    $ndkDir = Get-ChildItem "$AndroidHome\ndk" -Directory | Sort-Object Name -Descending | Select-Object -First 1
    if (-not $ndkDir) { throw "No Android NDK found under '$AndroidHome\ndk'." }
    $btDir = Get-ChildItem "$AndroidHome\build-tools" -Directory | Sort-Object Name -Descending | Select-Object -First 1
    if (-not $btDir) { throw "No Android build-tools found under '$AndroidHome\build-tools'." }

    $zipalign = Join-Path $btDir.FullName "zipalign.exe"
    $apksigner = Join-Path $btDir.FullName "apksigner.bat"

    # Resolve JAVA_HOME (existing env -> mise temurin-21 -> Android Studio JBR).
    if (-not $env:JAVA_HOME -or -not (Test-Path "$env:JAVA_HOME\bin\java.exe")) {
        $miseJava = (& mise where java@temurin-21 2>$null)
        if ($miseJava -and (Test-Path "$($miseJava.Trim())\bin\java.exe")) {
            $env:JAVA_HOME = $miseJava.Trim()
        } elseif (Test-Path "C:\Program Files\Android\Android Studio\jbr\bin\java.exe") {
            $env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
        } else {
            throw "JAVA_HOME not found. Install JDK 21 (e.g. `mise install java@temurin-21`)."
        }
    }
    $env:PATH = "$env:JAVA_HOME\bin;$env:PATH"

    # Resolve LIBCLANG_PATH for quickjs-jit-sys bindgen.
    if (-not $env:LIBCLANG_PATH -and (Test-Path "C:\Program Files\LLVM\bin\libclang.dll")) {
        $env:LIBCLANG_PATH = "C:\Program Files\LLVM\bin"
    }

    $env:ANDROID_HOME = $AndroidHome
    $env:ANDROID_NDK_HOME = $ndkDir.FullName
    $ndkBin = Join-Path $ndkDir.FullName "toolchains\llvm\prebuilt\windows-x86_64\bin"
    $env:CC_aarch64_linux_android = Join-Path $ndkBin "aarch64-linux-android28-clang.cmd"
    $env:AR_aarch64_linux_android = Join-Path $ndkBin "llvm-ar.exe"
    $env:CARGO_TARGET_AARCH64_LINUX_ANDROID_LINKER = Join-Path $ndkBin "aarch64-linux-android28-clang.cmd"
    $env:CARGO_TARGET_DIR = "$env:USERPROFILE\.nsh\target"

    $mpvSo = Join-Path $RepoRoot "assets\native\android\arm64-v8a\libmpv.so"
    if (-not (Test-Path $mpvSo)) {
        throw "Missing Android libmpv.so at '$mpvSo'."
    }

    if (-not $SkipNshBuild) {
        Write-Host ">> Running nsh package --target android --abi arm64-v8a ..." -ForegroundColor Cyan
        & nsh package --target android --abi arm64-v8a
        if ($LASTEXITCODE -ne 0) { throw "nsh package failed with exit code $LASTEXITCODE" }
    }

    $baseApk = Join-Path $RepoRoot ".nsh\out\OneDrive Video Player.apk"
    if (-not (Test-Path $baseApk)) {
        $fallbackAligned = Join-Path $RepoRoot ".nsh\out\OneDrive Video Player.apk-work\aligned.apk"
        if (Test-Path $fallbackAligned) {
            $baseApk = $fallbackAligned
        } else {
            throw "Base APK not found at '$baseApk'."
        }
    }

    $workDir = Join-Path $RepoRoot ".nsh\out\android-mpv-pack"
    New-Item -ItemType Directory -Force $workDir | Out-Null
    $injectedApk = Join-Path $workDir "injected.apk"
    $alignedApk = Join-Path $workDir "aligned.apk"
    $finalApk = Join-Path $RepoRoot ".nsh\out\OneDriveVideoPlayer-android-arm64.apk"

    Copy-Item $baseApk $injectedApk -Force

    # Strip previous signature entries and add lib/arm64-v8a/libmpv.so (stored uncompressed for fast mmap/16KB page align).
    Write-Host ">> Injecting lib/arm64-v8a/libmpv.so into APK ..." -ForegroundColor Cyan
    Add-Type -AssemblyName System.IO.Compression
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $zip = [System.IO.Compression.ZipFile]::Open($injectedApk, [System.IO.Compression.ZipArchiveMode]::Update)
    try {
        $toRemove = @($zip.Entries | Where-Object {
            $_.FullName -like "META-INF/*.SF" -or
            $_.FullName -like "META-INF/*.RSA" -or
            $_.FullName -like "META-INF/*.DSA" -or
            $_.FullName -like "META-INF/*.EC" -or
            $_.FullName -eq "META-INF/MANIFEST.MF" -or
            $_.FullName -eq "lib/arm64-v8a/libmpv.so"
        })
        foreach ($entry in $toRemove) { $entry.Delete() }

        $mpvEntry = $zip.CreateEntry("lib/arm64-v8a/libmpv.so", [System.IO.Compression.CompressionLevel]::NoCompression)
        $outStream = $mpvEntry.Open()
        $inStream = [System.IO.File]::OpenRead($mpvSo)
        try {
            $inStream.CopyTo($outStream)
        } finally {
            $inStream.Dispose()
            $outStream.Dispose()
        }
    } finally {
        $zip.Dispose()
    }

    Write-Host ">> Aligning APK (16KB page alignment) ..." -ForegroundColor Cyan
    & $zipalign -P 16 -f 4 $injectedApk $alignedApk
    if ($LASTEXITCODE -ne 0) { throw "zipalign failed with exit code $LASTEXITCODE" }

    # Resolve signing keystore (default: ~/.android/debug.keystore, auto-created if absent).
    if (-not $Keystore) {
        $debugDir = Join-Path $env:USERPROFILE ".android"
        New-Item -ItemType Directory -Force $debugDir | Out-Null
        $Keystore = Join-Path $debugDir "debug.keystore"
        $KeyAlias = "androiddebugkey"
        $KeystorePassword = "android"
        if (-not (Test-Path $Keystore)) {
            Write-Host ">> Generating Android debug keystore at $Keystore ..." -ForegroundColor Yellow
            & keytool -genkeypair -v -keystore $Keystore -storepass android -alias androiddebugkey -keypass android -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Android Debug,O=Android,C=US"
            if ($LASTEXITCODE -ne 0) { throw "keytool failed with exit code $LASTEXITCODE" }
        }
    }

    Write-Host ">> Signing APK ..." -ForegroundColor Cyan
    & $apksigner sign --ks $Keystore --ks-key-alias $KeyAlias --ks-pass "pass:$KeystorePassword" --key-pass "pass:$KeystorePassword" --out $finalApk $alignedApk
    if ($LASTEXITCODE -ne 0) { throw "apksigner sign failed with exit code $LASTEXITCODE" }

    Write-Host ">> Verifying APK signature ..." -ForegroundColor Cyan
    & $apksigner verify --print-certs $finalApk
    if ($LASTEXITCODE -ne 0) { throw "apksigner verify failed with exit code $LASTEXITCODE" }

    $sizeMb = [Math]::Round((Get-Item $finalApk).Length / 1MB, 2)
    Write-Host "OK: Built & signed $finalApk ($sizeMb MB)" -ForegroundColor Green
} finally {
    Pop-Location
}
