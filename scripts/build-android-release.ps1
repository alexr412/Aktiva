param([switch]$InitializeUploadKey)
$ErrorActionPreference = 'Stop'
$repoRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$secretRoot = [IO.Path]::GetFullPath((Join-Path $repoRoot '.release-secrets'))
if (-not $secretRoot.StartsWith($repoRoot + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) { throw 'Invalid signing directory.' }
$storeFile = Join-Path $secretRoot 'activa-upload.keystore'
$passwordFile = Join-Path $secretRoot 'upload-signing.private.json'
$javaRoot = if ($env:JAVA_HOME) { $env:JAVA_HOME } else { 'C:\Program Files\Microsoft\jdk-21.0.11.10-hotspot' }
$keytool = Join-Path $javaRoot 'bin\keytool.exe'
$jarsigner = Join-Path $javaRoot 'bin\jarsigner.exe'
if (-not (Test-Path -LiteralPath $keytool)) { throw 'Set JAVA_HOME to JDK 17 or later.' }
$env:JAVA_HOME = $javaRoot

if ($InitializeUploadKey) {
    if ((Test-Path -LiteralPath $storeFile) -or (Test-Path -LiteralPath $passwordFile)) { throw 'Signing files already exist; refusing to replace the upload key.' }
    New-Item -ItemType Directory -Path $secretRoot -Force | Out-Null
    # Keep the upload identity out of Git and restrict local access to this user.
    $acl = New-Object Security.AccessControl.DirectorySecurity
    $acl.SetAccessRuleProtection($true, $false)
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent().Name
    $rule = New-Object Security.AccessControl.FileSystemAccessRule($identity, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')
    $acl.AddAccessRule($rule)
    Set-Acl -LiteralPath $secretRoot -AclObject $acl
    $bytes = New-Object byte[] 36
    [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    $password = [Convert]::ToBase64String($bytes)
    @{ storePassword = $password; keyPassword = $password } | ConvertTo-Json | Set-Content -LiteralPath $passwordFile -Encoding utf8
    $env:ACTIVA_UPLOAD_STORE_PASSWORD = $password
    $env:ACTIVA_UPLOAD_KEY_PASSWORD = $password
    & $keytool -genkeypair -keystore $storeFile -storetype PKCS12 -alias activa-upload -keyalg RSA -keysize 4096 -validity 10000 -dname 'CN=Activa Upload, O=Activa' -storepass:env ACTIVA_UPLOAD_STORE_PASSWORD -keypass:env ACTIVA_UPLOAD_KEY_PASSWORD
    if ($LASTEXITCODE -ne 0) { throw 'Upload key generation failed.' }
}
if (-not (Test-Path -LiteralPath $storeFile) -or -not (Test-Path -LiteralPath $passwordFile)) { throw 'Initialize the upload key once using -InitializeUploadKey.' }
$passwords = Get-Content -LiteralPath $passwordFile -Raw | ConvertFrom-Json
$env:ACTIVA_UPLOAD_STORE_FILE = $storeFile
$env:ACTIVA_UPLOAD_STORE_PASSWORD = $passwords.storePassword
$env:ACTIVA_UPLOAD_KEY_PASSWORD = $passwords.keyPassword
try {
    Push-Location (Join-Path $repoRoot 'android')
    try {
        & .\gradlew.bat --no-daemon bundleRelease assembleRelease lintRelease
        if ($LASTEXITCODE -ne 0) { throw 'Android build or lint failed.' }
    } finally { Pop-Location }
    $bundle = Join-Path $repoRoot 'android\app\build\outputs\bundle\release\app-release.aab'
    & $jarsigner -verify $bundle
    if ($LASTEXITCODE -ne 0) { throw 'Bundle signature verification failed.' }
    $certificateOutput = & $keytool -list -v -keystore $storeFile -alias activa-upload -storepass:env ACTIVA_UPLOAD_STORE_PASSWORD
    if ($LASTEXITCODE -ne 0) { throw 'Cannot read upload certificate.' }
    $fingerprint = [regex]::Match(($certificateOutput -join "`n"), 'SHA256:\s*([A-F0-9:]{95})').Groups[1].Value
    if (-not $fingerprint) { throw 'Upload certificate fingerprint missing.' }
    $assetDir = Join-Path $repoRoot 'public\.well-known'
    New-Item -ItemType Directory -Path $assetDir -Force | Out-Null
    $assetFile = Join-Path $assetDir 'assetlinks.json'
    $statements = if (Test-Path -LiteralPath $assetFile) { @(Get-Content -LiteralPath $assetFile -Raw | ConvertFrom-Json) } else { @() }
    $entry = $statements | Where-Object { $_.target.package_name -eq 'app.activa.social' } | Select-Object -First 1
    if ($entry) {
        $entry.target.sha256_cert_fingerprints = @($entry.target.sha256_cert_fingerprints + $fingerprint | Select-Object -Unique)
    } else {
        $statements += @{ relation = @('delegate_permission/common.handle_all_urls'); target = @{ namespace = 'android_app'; package_name = 'app.activa.social'; sha256_cert_fingerprints = @($fingerprint) } }
    }
    [IO.File]::WriteAllText($assetFile, (ConvertTo-Json -InputObject @($statements) -Depth 8), (New-Object Text.UTF8Encoding($false)))
    Write-Output "Signed bundle: $bundle"
    Write-Output "Upload certificate SHA-256: $fingerprint"
    Write-Output 'Back up both files in .release-secrets securely. Never upload that folder or commit it.'
    Write-Output 'After Play App Signing is enabled, add its distinct app-signing SHA-256 certificate to assetlinks.json.'
} finally {
    Remove-Item Env:ACTIVA_UPLOAD_STORE_PASSWORD -ErrorAction SilentlyContinue
    Remove-Item Env:ACTIVA_UPLOAD_KEY_PASSWORD -ErrorAction SilentlyContinue
    Remove-Item Env:ACTIVA_UPLOAD_STORE_FILE -ErrorAction SilentlyContinue
}
