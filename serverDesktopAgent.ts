import JSZip from 'jszip';

export type DesktopAgentOs = 'all' | 'windows' | 'mac' | 'linux';

/**
 * Pure built-in Windows 10/11 PowerShell JARVIS Agent (Zero Python / Zero Paid Tools / Zero Installs).
 * Uses .NET HttpListener on http://127.0.0.1:9099/ and http://localhost:9099/
 * with full CORS + Private Network Access headers so HTTPS cloud apps & localhost can connect seamlessly.
 */
export function getWindowsPowerShellAgentScript(): string {
  return String.raw`# ============================================================================
# NEXA / JARVIS Free Desktop Agent for Windows 10 & 11 (Zero Dependencies)
# Runs 100% natively using built-in Windows PowerShell 5.1+ & .NET Framework.
# ============================================================================

$ErrorActionPreference = "SilentlyContinue"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName Microsoft.VisualBasic

# Win32 Native Helpers for Volume, Media Keys, and Window Control
$win32Source = @"
using System;
using System.Runtime.InteropServices;

public class NexaWin32 {
    [DllImport("user32.dll")]
    public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);

    [DllImport("user32.dll")]
    public static extern bool LockWorkStation();

    public const uint KEYEVENTF_KEYUP = 0x0002;
    public const byte VK_VOLUME_MUTE = 0xAD;
    public const byte VK_VOLUME_DOWN = 0xAE;
    public const byte VK_VOLUME_UP = 0xAF;
    public const byte VK_MEDIA_NEXT_TRACK = 0xB0;
    public const byte VK_MEDIA_PREV_TRACK = 0xB1;
    public const byte VK_MEDIA_PLAY_PAUSE = 0xB3;

    public static void TapKey(byte vk) {
        keybd_event(vk, 0, 0, UIntPtr.Zero);
        keybd_event(vk, 0, KEYEVENTF_KEYUP, UIntPtr.Zero);
    }
}
"@
Add-Type -TypeDefinition $win32Source -Language CSharp

$Port = 9099
$AgentVersion = "2.0.0-win-native"

function Get-JsonProp($Obj, [string]$Name, $Default = $null) {
    if ($null -eq $Obj) { return $Default }
    if ($Obj -is [System.Collections.IDictionary]) {
        if ($Obj.Contains($Name) -and $null -ne $Obj[$Name]) {
            return $Obj[$Name]
        }
        return $Default
    }
    $prop = $Obj.PSObject.Properties[$Name]
    if ($null -ne $prop -and $null -ne $prop.Value) {
        return $prop.Value
    }
    return $Default
}

function Resolve-KnownFolder([string]$InputPath) {
    if ([string]::IsNullOrWhiteSpace($InputPath)) {
        return [Environment]::GetFolderPath("Desktop")
    }
    $clean = $InputPath.Trim()
    $lower = $clean.ToLower()
    switch ($lower) {
        "desktop"   { return [Environment]::GetFolderPath("Desktop") }
        "downloads" { return (Join-Path $env:USERPROFILE "Downloads") }
        "documents" { return [Environment]::GetFolderPath("MyDocuments") }
        "pictures"  { return [Environment]::GetFolderPath("MyPictures") }
        "music"     { return [Environment]::GetFolderPath("MyMusic") }
        "videos"    { return [Environment]::GetFolderPath("MyVideos") }
        "home"      { return $env:USERPROFILE }
        "user"      { return $env:USERPROFILE }
        default {
            if ($lower -match '^(desktop|downloads|documents|pictures|music|videos)[\\/](.+)$') {
                $base = Resolve-KnownFolder $Matches[1]
                return (Join-Path $base $Matches[2])
            }
            return $clean
        }
    }
}

function Get-LiveTelemetry {
    $osInfo = Get-CimInstance Win32_OperatingSystem
    $cpuInfo = Get-CimInstance Win32_Processor | Select-Object -First 1
    $diskInfo = Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'" | Select-Object -First 1
    $battery = Get-CimInstance Win32_Battery | Select-Object -First 1

    $totalRamGB = [math]::Round(($osInfo.TotalVisibleMemorySize / 1MB), 1)
    $freeRamGB  = [math]::Round(($osInfo.FreePhysicalMemory / 1MB), 1)
    $usedRamGB  = [math]::Round(($totalRamGB - $freeRamGB), 1)
    $ramPercent = if ($totalRamGB -gt 0) { [math]::Round(($usedRamGB / $totalRamGB) * 100, 1) } else { 0 }

    $cpuLoad = if ($null -ne $cpuInfo -and $null -ne $cpuInfo.LoadPercentage) { [int]$cpuInfo.LoadPercentage } else { 15 }
    $cpuCores = if ($null -ne $cpuInfo -and $cpuInfo.NumberOfLogicalProcessors) { [int]$cpuInfo.NumberOfLogicalProcessors } else { [Environment]::ProcessorCount }

    $diskTotalGB = if ($null -ne $diskInfo -and $diskInfo.Size) { [math]::Round($diskInfo.Size / 1GB, 1) } else { 0 }
    $diskFreeGB  = if ($null -ne $diskInfo -and $diskInfo.FreeSpace) { [math]::Round($diskInfo.FreeSpace / 1GB, 1) } else { 0 }

    $uptimeSpan = (Get-Date) - $osInfo.LastBootUpTime
    $uptimeSec  = [int]$uptimeSpan.TotalSeconds
    $uptimeFmt  = "{0}h {1}m" -f [int]$uptimeSpan.TotalHours, $uptimeSpan.Minutes

    $procs = Get-Process | Sort-Object WorkingSet64 -Descending | Select-Object -First 12 | ForEach-Object {
        $cpuTime = if ($null -ne $_.CPU) { [math]::Round($_.CPU, 1) } else { 0 }
        @{
            pid    = $_.Id
            name   = $_.ProcessName
            cpu    = $cpuTime
            memory = [math]::Round($_.WorkingSet64 / 1MB, 1)
            status = "running"
        }
    }

    $result = @{
        os                = $osInfo.Caption
        platform          = "win32"
        arch              = $env:PROCESSOR_ARCHITECTURE
        hostname          = $env:COMPUTERNAME
        uptimeSeconds     = $uptimeSec
        uptimeFormatted   = $uptimeFmt
        cpuModel          = if ($null -ne $cpuInfo) { $cpuInfo.Name } else { "Windows CPU" }
        cpuCores          = $cpuCores
        cpuUsagePercent   = $cpuLoad
        memoryTotalGB     = $totalRamGB
        memoryUsedGB      = $usedRamGB
        memoryFreeGB      = $freeRamGB
        memoryPercent     = $ramPercent
        diskTotalGB       = $diskTotalGB
        diskFreeGB        = $diskFreeGB
        activeProcesses   = @($procs)
        topProcesses      = @($procs)
        connected         = $true
        daemonVersion     = $AgentVersion
        lastPing          = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    }

    if ($battery) {
        $result["batteryPercent"] = [int]$battery.EstimatedChargeRemaining
        $result["isCharging"] = ($battery.BatteryStatus -eq 2 -or $battery.BatteryStatus -eq 6 -or $battery.BatteryStatus -eq 7)
    }
    return $result
}

function Launch-DesktopApp([string]$AppName) {
    $raw = if ($null -ne $AppName) { $AppName.Trim() } else { "" }
    $key = $raw.ToLower()

    $appMap = @{
        "calculator"      = "calc.exe"
        "calc"            = "calc.exe"
        "notepad"         = "notepad.exe"
        "paint"           = "mspaint.exe"
        "mspaint"         = "mspaint.exe"
        "explorer"        = "explorer.exe"
        "file explorer"   = "explorer.exe"
        "files"           = "explorer.exe"
        "task manager"    = "taskmgr.exe"
        "taskmgr"         = "taskmgr.exe"
        "cmd"             = "cmd.exe"
        "command prompt"  = "cmd.exe"
        "powershell"      = "powershell.exe"
        "terminal"        = "wt.exe"
        "settings"        = "ms-settings:"
        "control panel"   = "control.exe"
        "chrome"          = "chrome.exe"
        "google chrome"   = "chrome.exe"
        "edge"            = "msedge.exe"
        "microsoft edge"  = "msedge.exe"
        "vscode"          = "code"
        "vs code"         = "code"
        "code"            = "code"
        "word"            = "winword.exe"
        "excel"           = "excel.exe"
        "powerpoint"      = "powerpnt.exe"
        "spotify"         = "spotify:"
        "whatsapp"        = "whatsapp:"
        "store"           = "ms-windows-store:"
        "snipping tool"   = "snippingtool.exe"
    }

    $target = if ($appMap.ContainsKey($key)) { $appMap[$key] } else { $raw }
    if ([string]::IsNullOrWhiteSpace($target)) {
        return @{ ok = $false; message = "No app name was provided." }
    }

    try {
        Start-Process $target -ErrorAction Stop
        return @{ ok = $true; message = "Launched $raw on your Windows PC." }
    } catch {
        # Fallback: search Start Menu shortcuts (.lnk)
        $startDirs = @(
            "$env:ProgramData\Microsoft\Windows\Start Menu\Programs",
            "$env:APPDATA\Microsoft\Windows\Start Menu\Programs"
        )
        foreach ($dir in $startDirs) {
            if (Test-Path $dir) {
                $match = Get-ChildItem -Path $dir -Recurse -Filter "*.lnk" | Where-Object { $_.BaseName -like "*$raw*" } | Select-Object -First 1
                if ($match) {
                    Start-Process $match.FullName
                    return @{ ok = $true; message = "Launched $($match.BaseName) from Start Menu." }
                }
            }
        }
        # Fallback: Windows Terminal -> powershell if wt.exe missing
        if ($key -eq "terminal") {
            Start-Process "powershell.exe"
            return @{ ok = $true; message = "Launched Windows PowerShell." }
        }
        return @{ ok = $false; message = "Could not find app '$raw' installed on this PC." }
    }
}

function Invoke-Action($Body) {
    $action = [string](Get-JsonProp $Body "action" "")
    $params = Get-JsonProp $Body "params" $null

    switch ($action) {
        "launch_app" {
            $appName = [string](Get-JsonProp $params "appName" (Get-JsonProp $Body "appName" ""))
            return Launch-DesktopApp $appName
        }
        "kill_process" {
            $target = [string](Get-JsonProp $params "target" (Get-JsonProp $Body "target" ""))
            if ($target -match '^\d+$') {
                Stop-Process -Id ([int]$target) -Force -ErrorAction Stop
                return @{ ok = $true; message = "Closed process PID $target." }
            } else {
                $clean = $target -replace '\.exe$',''
                $procs = Get-Process | Where-Object { $_.ProcessName -like "*$clean*" }
                if ($procs) {
                    $procs | Stop-Process -Force
                    return @{ ok = $true; message = "Closed $clean on your PC." }
                }
                return @{ ok = $false; message = "No running process matched '$target'." }
            }
        }
        "execute_cli" {
            $cmd = [string](Get-JsonProp $params "command" (Get-JsonProp $Body "command" ""))
            $encoded = [Convert]::ToBase64String([System.Text.Encoding]::Unicode.GetBytes($cmd))
            $psi = New-Object System.Diagnostics.ProcessStartInfo
            $psi.FileName = "powershell.exe"
            $psi.Arguments = "-NoProfile -EncodedCommand $encoded"
            $psi.RedirectStandardOutput = $true
            $psi.RedirectStandardError = $true
            $psi.UseShellExecute = $false
            $psi.CreateNoWindow = $true
            $proc = [System.Diagnostics.Process]::Start($psi)
            $stdout = $proc.StandardOutput.ReadToEnd()
            $stderr = $proc.StandardError.ReadToEnd()
            $proc.WaitForExit(15000) | Out-Null
            return @{
                ok       = ($proc.ExitCode -eq 0)
                command  = $cmd
                exitCode = $proc.ExitCode
                stdout   = $stdout
                stderr   = $stderr
            }
        }
        "volume" {
            $sub = ([string](Get-JsonProp $params "subAction" "up")).ToLower()
            $stepsVal = Get-JsonProp $params "steps" 5
            $steps = [int]$stepsVal
            if ($sub -eq "up") {
                for ($i = 0; $i -lt $steps; $i++) { [NexaWin32]::TapKey([NexaWin32]::VK_VOLUME_UP) }
                return @{ ok = $true; message = "Increased PC volume." }
            } elseif ($sub -eq "down") {
                for ($i = 0; $i -lt $steps; $i++) { [NexaWin32]::TapKey([NexaWin32]::VK_VOLUME_DOWN) }
                return @{ ok = $true; message = "Decreased PC volume." }
            } elseif ($sub -eq "mute" -or $sub -eq "unmute" -or $sub -eq "toggle_mute") {
                [NexaWin32]::TapKey([NexaWin32]::VK_VOLUME_MUTE)
                return @{ ok = $true; message = "Toggled PC audio mute." }
            } elseif ($sub -eq "set" -and $null -ne (Get-JsonProp $params "level" $null)) {
                $targetLvl = [math]::Max(0, [math]::Min(100, [int](Get-JsonProp $params "level" 50)))
                for ($i = 0; $i -lt 50; $i++) { [NexaWin32]::TapKey([NexaWin32]::VK_VOLUME_DOWN) }
                $upTaps = [math]::Round($targetLvl / 2)
                for ($i = 0; $i -lt $upTaps; $i++) { [NexaWin32]::TapKey([NexaWin32]::VK_VOLUME_UP) }
                return @{ ok = $true; message = "Set PC volume to approximately $targetLvl%." }
            }
            return @{ ok = $false; message = "Unknown volume action '$sub'." }
        }
        "media" {
            $sub = ([string](Get-JsonProp $params "subAction" "play_pause")).ToLower()
            if ($sub -eq "next") { [NexaWin32]::TapKey([NexaWin32]::VK_MEDIA_NEXT_TRACK); return @{ ok = $true; message = "Skipped to next media track." } }
            if ($sub -eq "prev" -or $sub -eq "previous") { [NexaWin32]::TapKey([NexaWin32]::VK_MEDIA_PREV_TRACK); return @{ ok = $true; message = "Switched to previous media track." } }
            [NexaWin32]::TapKey([NexaWin32]::VK_MEDIA_PLAY_PAUSE)
            return @{ ok = $true; message = "Toggled media play/pause." }
        }
        "window" {
            $sub = ([string](Get-JsonProp $params "subAction" "minimize_all")).ToLower()
            if ($sub -eq "minimize_all" -or $sub -eq "show_desktop") {
                $shell = New-Object -ComObject Shell.Application
                $shell.MinimizeAll()
                return @{ ok = $true; message = "Minimized all windows to show your desktop." }
            } elseif ($sub -eq "undo_minimize") {
                $shell = New-Object -ComObject Shell.Application
                $shell.UndoMinimizeALL()
                return @{ ok = $true; message = "Restored minimized windows." }
            } elseif ($sub -eq "alt_tab") {
                [System.Windows.Forms.SendKeys]::SendWait("%{TAB}")
                return @{ ok = $true; message = "Switched active window." }
            } elseif ($sub -eq "close_active") {
                [System.Windows.Forms.SendKeys]::SendWait("%{F4}")
                return @{ ok = $true; message = "Closed the active window." }
            }
            return @{ ok = $false; message = "Unknown window action '$sub'." }
        }
        "power" {
            $sub = ([string](Get-JsonProp $params "subAction" "lock")).ToLower()
            if ($sub -eq "lock") {
                [NexaWin32]::LockWorkStation() | Out-Null
                return @{ ok = $true; message = "Locked your Windows PC." }
            }
            return @{ ok = $false; message = "Unsupported power action '$sub'." }
        }
        "screenshot" {
            $bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
            $bmp = New-Object System.Drawing.Bitmap $bounds.Width, $bounds.Height
            $g = [System.Drawing.Graphics]::FromImage($bmp)
            $g.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size)
            $ms = New-Object System.IO.MemoryStream
            $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
            $b64 = [Convert]::ToBase64String($ms.ToArray())
            $ms.Dispose(); $g.Dispose(); $bmp.Dispose()
            return @{
                ok          = $true
                imageBase64 = $b64
                mimeType    = "image/png"
                width       = $bounds.Width
                height      = $bounds.Height
                message     = "Captured primary desktop screenshot ($($bounds.Width)x$($bounds.Height))."
            }
        }
        "open_path" {
            $resolved = Resolve-KnownFolder ([string](Get-JsonProp $params "path" "desktop"))
            if (Test-Path $resolved) {
                Start-Process explorer.exe -ArgumentList @($resolved)
                return @{ ok = $true; path = $resolved; message = "Opened '$resolved' in File Explorer." }
            }
            return @{ ok = $false; message = "Path not found: $resolved" }
        }
        "list_dir" {
            $resolved = Resolve-KnownFolder ([string](Get-JsonProp $params "path" "desktop"))
            if (-not (Test-Path $resolved)) {
                return @{ ok = $false; message = "Folder not found: $resolved" }
            }
            $items = Get-ChildItem -Path $resolved | Select-Object -First 80 | ForEach-Object {
                @{
                    name         = $_.Name
                    path         = $_.FullName
                    isDirectory  = $_.PSIsContainer
                    sizeBytes    = if ($_.PSIsContainer) { 0 } else { $_.Length }
                    lastModified = ([DateTimeOffset]$_.LastWriteTime).ToUnixTimeMilliseconds()
                }
            }
            return @{ ok = $true; path = $resolved; items = @($items); message = "Listed $(@($items).Count) items in $resolved." }
        }
        "create_folder" {
            $resolved = Resolve-KnownFolder ([string](Get-JsonProp $params "path" ""))
            if ([string]::IsNullOrWhiteSpace($resolved)) { return @{ ok = $false; message = "Folder path is empty." } }
            New-Item -ItemType Directory -Path $resolved -Force | Out-Null
            return @{ ok = $true; path = $resolved; message = "Created folder at $resolved." }
        }
        "write_file" {
            $resolved = Resolve-KnownFolder ([string](Get-JsonProp $params "path" ""))
            if ([string]::IsNullOrWhiteSpace($resolved)) { return @{ ok = $false; message = "File path is empty." } }
            $parent = Split-Path -Parent $resolved
            if ($parent -and -not (Test-Path $parent)) { New-Item -ItemType Directory -Path $parent -Force | Out-Null }
            [System.IO.File]::WriteAllText($resolved, [string](Get-JsonProp $params "content" ""), [System.Text.Encoding]::UTF8)
            return @{ ok = $true; path = $resolved; message = "Saved file $resolved." }
        }
        "read_file" {
            $resolved = Resolve-KnownFolder ([string](Get-JsonProp $params "path" ""))
            if (-not (Test-Path $resolved)) { return @{ ok = $false; message = "File not found: $resolved" } }
            $txt = Get-Content -Path $resolved -Raw -ErrorAction Stop
            if ($null -eq $txt) { $txt = "" }
            if ($txt.Length -gt 20000) { $txt = $txt.Substring(0, 20000) + [Environment]::NewLine + "...[truncated]" }
            return @{ ok = $true; path = $resolved; content = $txt; message = "Read file $resolved." }
        }
        "search_files" {
            $query = [string](Get-JsonProp $params "query" "")
            $root = Resolve-KnownFolder ([string](Get-JsonProp $params "root" "home"))
            $found = Get-ChildItem -Path $root -Recurse -Filter "*$query*" -ErrorAction SilentlyContinue | Select-Object -First 25 | ForEach-Object {
                @{ name = $_.Name; path = $_.FullName; isDirectory = $_.PSIsContainer }
            }
            return @{ ok = $true; root = $root; matches = @($found); message = "Found $(@($found).Count) match(es) for '$query'." }
        }
        "open_url" {
            $url = [string](Get-JsonProp $params "url" "https://www.google.com")
            Start-Process $url
            return @{ ok = $true; message = "Opened $url in your default PC browser." }
        }
        "type_text" {
            $txt = [string](Get-JsonProp $params "text" "")
            # Escape SendKeys special chars
            $escaped = $txt -replace '([+^%~(){}[\]])', '{$1}'
            [System.Windows.Forms.SendKeys]::SendWait($escaped)
            if ((Get-JsonProp $params "pressEnter" $false) -eq $true) {
                [System.Windows.Forms.SendKeys]::SendWait("{ENTER}")
            }
            return @{ ok = $true; message = "Typed text on your PC." }
        }
        "hotkey" {
            $keys = ([string](Get-JsonProp $params "keys" "")).ToLower().Trim()
            $map = @{
                "ctrl+c" = "^c"; "ctrl+v" = "^v"; "ctrl+x" = "^x"; "ctrl+a" = "^a";
                "ctrl+z" = "^z"; "ctrl+s" = "^s"; "alt+tab" = "%{TAB}"; "alt+f4" = "%{F4}";
                "enter"  = "{ENTER}"; "esc" = "{ESC}"; "escape" = "{ESC}"; "tab" = "{TAB}"
            }
            if ($map.ContainsKey($keys)) {
                [System.Windows.Forms.SendKeys]::SendWait($map[$keys])
                return @{ ok = $true; message = "Pressed hotkey $keys." }
            }
            return @{ ok = $false; message = "Unsupported hotkey '$keys'." }
        }
        "clipboard_get" {
            $clip = Get-Clipboard -Raw
            if ($null -eq $clip) { $clip = "" }
            return @{ ok = $true; text = [string]$clip; message = "Read PC clipboard." }
        }
        "clipboard_set" {
            Set-Clipboard -Value ([string](Get-JsonProp $params "text" ""))
            return @{ ok = $true; message = "Updated PC clipboard." }
        }
        "write_binary_file" {
            $resolved = Resolve-KnownFolder ([string](Get-JsonProp $params "path" ""))
            $b64 = [string](Get-JsonProp $params "base64" "")
            if ([string]::IsNullOrWhiteSpace($resolved) -or [string]::IsNullOrWhiteSpace($b64)) {
                return @{ ok = $false; message = "Path and base64 content are required." }
            }
            $parent = Split-Path -Parent $resolved
            if ($parent -and -not (Test-Path $parent)) { New-Item -ItemType Directory -Path $parent -Force | Out-Null }
            $bytes = [Convert]::FromBase64String($b64)
            [System.IO.File]::WriteAllBytes($resolved, $bytes)
            return @{ ok = $true; path = $resolved; sizeBytes = $bytes.Length; message = "Saved file to $resolved." }
        }
        default {
            return @{ ok = $false; message = "Unknown action '$action'." }
        }
    }
}

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://127.0.0.1:$Port/")
$listener.Prefixes.Add("http://localhost:$Port/")

try {
    $listener.Start()
} catch {
    Write-Host "[ERROR] Could not start on port $Port. Another instance may already be running." -ForegroundColor Red
    Write-Host $_.Exception.Message
    Read-Host "Press Enter to exit"
    exit 1
}

Clear-Host
Write-Host "==================================================================" -ForegroundColor Cyan
Write-Host "   NEXA / JARVIS Desktop Agent is LIVE and READY! (100% Free)" -ForegroundColor Green
Write-Host "==================================================================" -ForegroundColor Cyan
Write-Host "   Listening on: http://127.0.0.1:$Port" -ForegroundColor White
Write-Host "   Your PC Name: $env:COMPUTERNAME" -ForegroundColor White
Write-Host ""
Write-Host "   Go back to your browser where NEXA is open." -ForegroundColor Yellow
Write-Host "   NEXA will connect AUTOMATICALLY in 2-4 seconds!" -ForegroundColor Yellow
Write-Host ""
Write-Host "   Keep this window open while using NEXA (you can minimize it)." -ForegroundColor Gray
Write-Host "   Press Ctrl+C or close this window to disconnect." -ForegroundColor Gray
Write-Host "==================================================================" -ForegroundColor Cyan

while ($listener.IsListening) {
    try {
        $context = $listener.GetContext()
        $req = $context.Request
        $res = $context.Response

        $origin = $req.Headers["Origin"]
        if ([string]::IsNullOrWhiteSpace($origin)) { $origin = "*" }

        $res.Headers.Add("Access-Control-Allow-Origin", $origin)
        $res.Headers.Add("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        $res.Headers.Add("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Nexa-Token")
        $res.Headers.Add("Access-Control-Allow-Private-Network", "true")
        $res.Headers.Add("Vary", "Origin")

        if ($req.HttpMethod -eq "OPTIONS") {
            $res.StatusCode = 204
            $res.Close()
            continue
        }

        $path = $req.Url.AbsolutePath.ToLower()
        $payloadObj = @{ ok = $false; message = "Not found" }
        $statusCode = 200

        if ($path -eq "/api/health" -or $path -eq "/") {
            $payloadObj = @{
                ok       = $true
                agent    = "nexa-jarvis-desktop"
                version  = $AgentVersion
                os       = "Windows"
                hostname = $env:COMPUTERNAME
            }
        }
        elseif ($path -eq "/api/telemetry") {
            $payloadObj = Get-LiveTelemetry
        }
        elseif ($path -eq "/api/action" -and $req.HttpMethod -eq "POST") {
            $enc = if ($null -ne $req.ContentEncoding) { $req.ContentEncoding } else { [System.Text.Encoding]::UTF8 }
            $reader = New-Object System.IO.StreamReader($req.InputStream, $enc)
            $rawBody = $reader.ReadToEnd()
            $reader.Close()

            $parsed = $null
            if (-not [string]::IsNullOrWhiteSpace($rawBody)) {
                $parsed = ConvertFrom-Json $rawBody
            }
            if ($null -eq $parsed) { $parsed = @{} }
            $actionName = [string](Get-JsonProp $parsed "action" "")
            Write-Host "[JARVIS] Executing: $actionName" -ForegroundColor Cyan
            $payloadObj = Invoke-Action $parsed
        }
        else {
            $statusCode = 404
        }

        $json = $payloadObj | ConvertTo-Json -Depth 6 -Compress
        $buffer = [System.Text.Encoding]::UTF8.GetBytes($json)
        $res.StatusCode = $statusCode
        $res.ContentType = "application/json; charset=utf-8"
        $res.ContentLength64 = $buffer.Length
        $res.OutputStream.Write($buffer, 0, $buffer.Length)
        $res.Close()
    } catch {
        # Keep listener resilient across transient client disconnects
    }
}
`;
}

/**
 * Windows 1-Click Batch Launcher (creates Desktop shortcut & runs native PowerShell agent).
 */
export function getWindowsStarterBat(): string {
  return `@echo off
title NEXA / JARVIS Desktop Agent Launcher
color 0B
cd /d "%~dp0"

echo ==================================================================
echo    NEXA / JARVIS Free PC Control Agent - Zero Coding Required
echo ==================================================================
echo.
echo [1/2] Creating a Desktop Shortcut ("Nexa JARVIS Agent")...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ws = New-Object -ComObject WScript.Shell; $sc = $ws.CreateShortcut([Environment]::GetFolderPath('Desktop') + '\\Nexa JARVIS Agent.lnk'); $sc.TargetPath = '%~f0'; $sc.WorkingDirectory = '%~dp0'; $sc.IconLocation = 'shell32.dll,21'; $sc.Save()" >nul 2>&1

echo [2/2] Starting NEXA / JARVIS Desktop Bridge on port 9099...
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0nexa_jarvis_agent.ps1"

if %ERRORLEVEL% NEQ 0 (
  echo.
  echo [!] Agent stopped. Press any key to close...
  pause >nul
)
`;
}

export function getWindowsEnableAutoStartBat(): string {
  return `@echo off
title Enable Auto-Start for NEXA / JARVIS Agent
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ws = New-Object -ComObject WScript.Shell; $startup = [Environment]::GetFolderPath('Startup'); $sc = $ws.CreateShortcut($startup + '\\NexaJARVISAgent.lnk'); $sc.TargetPath = 'powershell.exe'; $sc.Arguments = '-WindowStyle Minimized -NoProfile -ExecutionPolicy Bypass -File ' + [char]34 + '%~dp0nexa_jarvis_agent.ps1' + [char]34; $sc.WorkingDirectory = '%~dp0'; $sc.Save()"
echo.
echo [SUCCESS] NEXA / JARVIS Desktop Agent will now start automatically whenever Windows boots!
echo You can disable this anytime by double-clicking Disable_Auto_Start.bat.
echo.
pause
`;
}

export function getWindowsDisableAutoStartBat(): string {
  return `@echo off
title Disable Auto-Start for NEXA / JARVIS Agent
del /f /q "%APPDATA%\\Microsoft\\Windows\\Start Menu\\Programs\\Startup\\NexaJARVISAgent.lnk" >nul 2>&1
echo.
echo [DONE] Removed NEXA / JARVIS Desktop Agent from Windows Startup.
echo.
pause
`;
}

/**
 * Cross-platform Python 3 JARVIS Desktop Agent (Pure stdlib HTTP server + optional psutil/PIL upgrades).
 * Works on Windows, macOS, and Linux with zero mandatory external pip packages!
 */
export function getUniversalPythonAgentScript(): string {
  return `#!/usr/bin/env python3
"""
NEXA / JARVIS Universal Desktop Agent (100% Free, Zero Mandatory Dependencies)
Listens on http://127.0.0.1:9099 with CORS + Private Network Access headers.
Works on macOS, Linux, and Windows using Python 3 standard library + native OS tools.
"""

import base64
import json
import os
import platform
import shutil
import subprocess
import sys
import tempfile
import time
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

try:
    import psutil
    HAS_PSUTIL = True
except ImportError:
    HAS_PSUTIL = False

PORT = 9099
HOST = "127.0.0.1"
AGENT_VERSION = "2.0.0-universal-py"
START_TIME = time.time()


def resolve_known_folder(raw_path: str) -> str:
    home = os.path.expanduser("~")
    if not raw_path or not raw_path.strip():
        return os.path.join(home, "Desktop")
    clean = raw_path.strip()
    lower = clean.lower()
    mapping = {
        "desktop": os.path.join(home, "Desktop"),
        "downloads": os.path.join(home, "Downloads"),
        "documents": os.path.join(home, "Documents"),
        "pictures": os.path.join(home, "Pictures"),
        "music": os.path.join(home, "Music"),
        "videos": os.path.join(home, "Movies" if sys.platform == "darwin" else "Videos"),
        "home": home,
        "user": home,
    }
    if lower in mapping:
        return mapping[lower]
    for prefix, base in mapping.items():
        if lower.startswith(prefix + "/") or lower.startswith(prefix + "\\\\"):
            rest = clean[len(prefix) + 1 :]
            return os.path.join(base, rest)
    return os.path.expanduser(clean)


def get_telemetry():
    os_name = f"{platform.system()} {platform.release()}"
    cores = os.cpu_count() or 4
    cpu_pct = 15.0
    mem_total_gb = 8.0
    mem_used_gb = 4.0
    mem_free_gb = 4.0
    mem_pct = 50.0
    procs = []
    battery_pct = None
    is_charging = None

    disk = shutil.disk_usage(os.path.expanduser("~"))
    disk_total_gb = round(disk.total / (1024 ** 3), 1)
    disk_free_gb = round(disk.free / (1024 ** 3), 1)

    if HAS_PSUTIL:
        cpu_pct = round(psutil.cpu_percent(interval=0.1), 1)
        mem = psutil.virtual_memory()
        mem_total_gb = round(mem.total / (1024 ** 3), 1)
        mem_used_gb = round(mem.used / (1024 ** 3), 1)
        mem_free_gb = round(mem.available / (1024 ** 3), 1)
        mem_pct = round(mem.percent, 1)
        bat = getattr(psutil, "sensors_battery", lambda: None)()
        if bat:
            battery_pct = round(bat.percent)
            is_charging = bool(bat.power_plugged)
        for p in psutil.process_iter(["pid", "name", "cpu_percent", "memory_info", "status"]):
            try:
                info = p.info
                mem_mb = round(info["memory_info"].rss / (1024 * 1024), 1) if info.get("memory_info") else 0.0
                procs.append({
                    "pid": info["pid"],
                    "name": info["name"],
                    "cpu": round(info.get("cpu_percent") or 0.0, 1),
                    "memory": mem_mb,
                    "status": info.get("status") or "running",
                })
            except Exception:
                pass
        procs.sort(key=lambda x: x["memory"], reverse=True)
        procs = procs[:12]

    uptime_sec = int(time.time() - START_TIME)
    data = {
        "os": os_name,
        "platform": sys.platform,
        "arch": platform.machine(),
        "hostname": platform.node(),
        "uptimeSeconds": uptime_sec,
        "cpuModel": platform.processor() or "Multi-Core Processor",
        "cpuCores": cores,
        "cpuUsagePercent": cpu_pct,
        "memoryTotalGB": mem_total_gb,
        "memoryUsedGB": mem_used_gb,
        "memoryFreeGB": mem_free_gb,
        "memoryPercent": mem_pct,
        "diskTotalGB": disk_total_gb,
        "diskFreeGB": disk_free_gb,
        "activeProcesses": procs,
        "topProcesses": procs,
        "connected": True,
        "daemonVersion": AGENT_VERSION,
        "lastPing": int(time.time() * 1000),
    }
    if battery_pct is not None:
        data["batteryPercent"] = battery_pct
        data["isCharging"] = is_charging
    return data


def launch_app(app_name: str):
    raw = (app_name or "").strip()
    key = raw.lower()
    if sys.platform == "darwin":
        mac_map = {
            "calculator": "Calculator",
            "notepad": "TextEdit",
            "notes": "Notes",
            "files": "Finder",
            "file explorer": "Finder",
            "finder": "Finder",
            "terminal": "Terminal",
            "chrome": "Google Chrome",
            "google chrome": "Google Chrome",
            "safari": "Safari",
            "vscode": "Visual Studio Code",
            "vs code": "Visual Studio Code",
            "spotify": "Spotify",
            "settings": "System Settings",
        }
        target = mac_map.get(key, raw)
        subprocess.Popen(["open", "-a", target])
        return {"ok": True, "message": f"Launched {target} on your Mac."}
    elif sys.platform == "win32":
        subprocess.Popen(["cmd", "/c", "start", "", raw], shell=False)
        return {"ok": True, "message": f"Launched {raw} on Windows."}
    else:
        linux_map = {
            "calculator": "gnome-calculator",
            "files": "xdg-open ~",
            "terminal": "x-terminal-emulator",
            "chrome": "google-chrome",
            "vscode": "code",
        }
        cmd = linux_map.get(key, raw)
        subprocess.Popen(cmd, shell=True)
        return {"ok": True, "message": f"Launched {raw} on Linux."}


def capture_screenshot():
    fd, tmp_path = tempfile.mkstemp(suffix=".png")
    os.close(fd)
    try:
        if sys.platform == "darwin":
            subprocess.run(["screencapture", "-x", tmp_path], check=True)
        elif sys.platform.startswith("linux"):
            if shutil.which("gnome-screenshot"):
                subprocess.run(["gnome-screenshot", "-f", tmp_path], check=True)
            elif shutil.which("scrot"):
                subprocess.run(["scrot", tmp_path], check=True)
            else:
                return {"ok": False, "message": "Install gnome-screenshot or scrot for Linux screenshots."}
        else:
            from PIL import ImageGrab
            img = ImageGrab.grab()
            img.save(tmp_path)
        with open(tmp_path, "rb") as f:
            b64 = base64.b64encode(f.read()).decode("utf-8")
        return {
            "ok": True,
            "imageBase64": b64,
            "mimeType": "image/png",
            "message": "Captured desktop screenshot.",
        }
    except Exception as e:
        return {"ok": False, "message": f"Screenshot failed: {e}"}
    finally:
        if os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except Exception:
                pass


def handle_action(body: dict):
    action = body.get("action", "")
    params = body.get("params") or {}

    if action == "launch_app":
        return launch_app(params.get("appName") or body.get("appName") or "")

    if action == "kill_process":
        target = str(params.get("target") or body.get("target") or "")
        if HAS_PSUTIL:
            try:
                pid = int(target)
                psutil.Process(pid).terminate()
                return {"ok": True, "message": f"Closed PID {pid}."}
            except ValueError:
                killed = 0
                for p in psutil.process_iter(["name"]):
                    if target.lower() in (p.info.get("name") or "").lower():
                        p.terminate()
                        killed += 1
                return {"ok": killed > 0, "message": f"Terminated {killed} process(es) matching {target}."}
        subprocess.run(["pkill", "-f", target])
        return {"ok": True, "message": f"Sent termination signal for {target}."}

    if action == "execute_cli":
        cmd = str(params.get("command") or body.get("command") or "")
        proc = subprocess.run(cmd, shell=True, capture_output=True, text=True, timeout=20)
        return {
            "ok": proc.returncode == 0,
            "command": cmd,
            "exitCode": proc.returncode,
            "stdout": proc.stdout,
            "stderr": proc.stderr,
        }

    if action == "volume":
        sub = str(params.get("subAction") or "up").lower()
        if sys.platform == "darwin":
            if sub == "mute":
                subprocess.run(["osascript", "-e", "set volume with output muted"])
            elif sub == "unmute":
                subprocess.run(["osascript", "-e", "set volume without output muted"])
            elif sub == "up":
                subprocess.run(["osascript", "-e", "set volume output volume ((output volume of (get volume settings)) + 12)"])
            elif sub == "down":
                subprocess.run(["osascript", "-e", "set volume output volume ((output volume of (get volume settings)) - 12)"])
            elif sub == "set" and params.get("level") is not None:
                lvl = max(0, min(100, int(params["level"])))
                subprocess.run(["osascript", "-e", f"set volume output volume {lvl}"])
            return {"ok": True, "message": f"Updated Mac volume ({sub})."}
        else:
            if sub == "up":
                subprocess.run("pactl set-sink-volume @DEFAULT_SINK@ +10% || amixer sset Master 10%+", shell=True)
            elif sub == "down":
                subprocess.run("pactl set-sink-volume @DEFAULT_SINK@ -10% || amixer sset Master 10%-", shell=True)
            else:
                subprocess.run("pactl set-sink-mute @DEFAULT_SINK@ toggle || amixer sset Master toggle", shell=True)
            return {"ok": True, "message": f"Updated Linux volume ({sub})."}

    if action == "window":
        sub = str(params.get("subAction") or "minimize_all").lower()
        if sys.platform == "darwin" and sub in ("minimize_all", "show_desktop"):
            subprocess.run(["osascript", "-e", 'tell application "Finder" to set visible of every process whose visible is true and name is not "Finder" to false'])
            return {"ok": True, "message": "Minimized windows on your Mac."}
        return {"ok": False, "message": f"Window action '{sub}' not supported on this platform."}

    if action == "power":
        sub = str(params.get("subAction") or "lock").lower()
        if sub == "lock":
            if sys.platform == "darwin":
                subprocess.run(["pmset", "displaysleepnow"])
            elif sys.platform.startswith("linux"):
                subprocess.run("loginctl lock-session || gnome-screensaver-command -l", shell=True)
            return {"ok": True, "message": "Locked screen."}

    if action == "screenshot":
        return capture_screenshot()

    if action == "open_path":
        resolved = resolve_known_folder(params.get("path", ""))
        if not os.path.exists(resolved):
            return {"ok": False, "message": f"Path not found: {resolved}"}
        if sys.platform == "darwin":
            subprocess.Popen(["open", resolved])
        elif sys.platform == "win32":
            os.startfile(resolved)
        else:
            subprocess.Popen(["xdg-open", resolved])
        return {"ok": True, "path": resolved, "message": f"Opened {resolved}."}

    if action == "list_dir":
        resolved = resolve_known_folder(params.get("path", ""))
        if not os.path.isdir(resolved):
            return {"ok": False, "message": f"Folder not found: {resolved}"}
        items = []
        for name in sorted(os.listdir(resolved))[:80]:
            full = os.path.join(resolved, name)
            try:
                st = os.stat(full)
                items.append({
                    "name": name,
                    "path": full,
                    "isDirectory": os.path.isdir(full),
                    "sizeBytes": 0 if os.path.isdir(full) else st.st_size,
                    "lastModified": int(st.st_mtime * 1000),
                })
            except Exception:
                pass
        return {"ok": True, "path": resolved, "items": items, "message": f"Listed {len(items)} items in {resolved}."}

    if action == "create_folder":
        resolved = resolve_known_folder(params.get("path", ""))
        os.makedirs(resolved, exist_ok=True)
        return {"ok": True, "path": resolved, "message": f"Created folder {resolved}."}

    if action == "write_file":
        resolved = resolve_known_folder(params.get("path", ""))
        os.makedirs(os.path.dirname(resolved) or ".", exist_ok=True)
        with open(resolved, "w", encoding="utf-8") as f:
            f.write(str(params.get("content") or ""))
        return {"ok": True, "path": resolved, "message": f"Saved file {resolved}."}

    if action == "read_file":
        resolved = resolve_known_folder(params.get("path", ""))
        if not os.path.isfile(resolved):
            return {"ok": False, "message": f"File not found: {resolved}"}
        with open(resolved, "r", encoding="utf-8", errors="replace") as f:
            txt = f.read(20000)
        return {"ok": True, "path": resolved, "content": txt, "message": f"Read file {resolved}."}

    if action == "search_files":
        query = str(params.get("query") or "").lower()
        root = resolve_known_folder(params.get("root") or "home")
        matches = []
        for dirpath, dirnames, filenames in os.walk(root):
            dirnames[:] = [d for d in dirnames if not d.startswith(".") and d not in ("node_modules", "Library")]
            for name in filenames + dirnames:
                if query in name.lower():
                    full = os.path.join(dirpath, name)
                    matches.append({"name": name, "path": full, "isDirectory": os.path.isdir(full)})
                    if len(matches) >= 25:
                        break
            if len(matches) >= 25:
                break
        return {"ok": True, "root": root, "matches": matches, "message": f"Found {len(matches)} match(es) for '{query}'."}

    if action == "open_url":
        url = str(params.get("url") or "https://www.google.com")
        webbrowser.open(url)
        return {"ok": True, "message": f"Opened {url} in default browser."}

    if action == "type_text":
        txt = str(params.get("text") or "")
        if sys.platform == "darwin":
            safe = txt.replace('"', '\\\\"')
            subprocess.run(["osascript", "-e", f'tell application "System Events" to keystroke "{safe}"'])
            if params.get("pressEnter"):
                subprocess.run(["osascript", "-e", 'tell application "System Events" to key code 36'])
            return {"ok": True, "message": "Typed text on Mac."}
        elif shutil.which("xdotool"):
            subprocess.run(["xdotool", "type", "--", txt])
            if params.get("pressEnter"):
                subprocess.run(["xdotool", "key", "Return"])
            return {"ok": True, "message": "Typed text on Linux."}
        return {"ok": False, "message": "Install xdotool on Linux for keyboard typing."}

    if action == "write_binary_file":
        resolved = resolve_known_folder(params.get("path", ""))
        b64 = str(params.get("base64") or "")
        if not resolved or not b64:
            return {"ok": False, "message": "Path and base64 content are required."}
        os.makedirs(os.path.dirname(resolved) or ".", exist_ok=True)
        raw_bytes = base64.b64decode(b64)
        with open(resolved, "wb") as f:
            f.write(raw_bytes)
        return {"ok": True, "path": resolved, "sizeBytes": len(raw_bytes), "message": f"Saved file to {resolved}."}

    return {"ok": False, "message": f"Unsupported action '{action}'."}


class NexaHandler(BaseHTTPRequestHandler):
    def _send_cors(self):
        origin = self.headers.get("Origin") or "*"
        self.send_header("Access-Control-Allow-Origin", origin)
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Nexa-Token")
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Vary", "Origin")

    def _send_json(self, code: int, obj: dict):
        data = json.dumps(obj).encode("utf-8")
        self.send_response(code)
        self._send_cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_OPTIONS(self):
        self.send_response(204)
        self._send_cors()
        self.end_headers()

    def do_GET(self):
        path = self.path.split("?")[0].lower()
        if path in ("/", "/api/health"):
            self._send_json(200, {
                "ok": True,
                "agent": "nexa-jarvis-desktop",
                "version": AGENT_VERSION,
                "os": platform.system(),
                "hostname": platform.node(),
            })
        elif path == "/api/telemetry":
            self._send_json(200, get_telemetry())
        else:
            self._send_json(404, {"ok": False, "message": "Not found"})

    def do_POST(self):
        path = self.path.split("?")[0].lower()
        if path != "/api/action":
            self._send_json(404, {"ok": False, "message": "Not found"})
            return
        length = int(self.headers.get("Content-Length", "0") or 0)
        raw = self.rfile.read(length).decode("utf-8") if length > 0 else "{}"
        try:
            body = json.loads(raw)
        except Exception:
            body = {}
        print(f"[JARVIS] Action: {body.get('action')}")
        res = handle_action(body)
        self._send_json(200, res)

    def log_message(self, format, *args):
        pass


if __name__ == "__main__":
    print("=" * 64)
    print("   NEXA / JARVIS Desktop Agent is LIVE and READY! (100% Free)")
    print(f"   Listening on http://{HOST}:{PORT}")
    print("   Go back to NEXA in your browser - it connects automatically!")
    print("=" * 64)
    server = ThreadingHTTPServer((HOST, PORT), NexaHandler)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\\nStopped NEXA Desktop Agent.")
`;
}

export function getMacCommandLauncher(): string {
  return `#!/bin/bash
cd "$(dirname "$0")"
clear
echo "=================================================================="
echo "   NEXA / JARVIS Free PC Control Agent for macOS"
echo "=================================================================="
echo ""
if ! command -v python3 >/dev/null 2>&1; then
  echo "[!] Python 3 was not found. Installing via Xcode Command Line Tools..."
  xcode-select --install
  exit 1
fi
python3 -m pip install --quiet psutil >/dev/null 2>&1 || true
python3 "$(dirname "$0")/nexa_jarvis_agent.py"
`;
}

export function getLinuxShellLauncher(): string {
  return `#!/bin/bash
cd "$(dirname "$0")"
echo "=================================================================="
echo "   NEXA / JARVIS Free PC Control Agent for Linux"
echo "=================================================================="
python3 -m pip install --quiet psutil >/dev/null 2>&1 || true
python3 "$(dirname "$0")/nexa_jarvis_agent.py"
`;
}

export function getPlainEnglishReadme(): string {
  return `====================================================================
NEXA / JARVIS FREE DESKTOP CONTROL PACKAGE (NO CODING NEEDED!)
====================================================================

100% Free Forever • Runs Privately on Your Own PC • Zero Subscriptions

--------------------------------------------------------------------
HOW TO INSTALL & START ON WINDOWS 10 / 11 (30 SECONDS):
--------------------------------------------------------------------
1. Right-click this downloaded .zip file and click "Extract All...".
   (Important: Do NOT run directly from inside the zipped folder!)
2. Open the extracted folder and double-click:
      Start_Nexa_JARVIS.bat
   - If Windows SmartScreen says "Windows protected your PC", click
     "More info" -> "Run anyway" (this only appears because the script
     was generated locally for you without a paid Microsoft certificate).
3. Keep that black/cyan window minimized in the background.
4. Go back to NEXA in your browser — it will show:
      "PC CONNECTED" automatically within 2-4 seconds!

OPTIONAL (Auto-Start Whenever You Turn On Your PC):
- Double-click: Enable_Auto_Start.bat
- To turn off auto-start later, double-click: Disable_Auto_Start.bat

--------------------------------------------------------------------
HOW TO START ON macOS:
--------------------------------------------------------------------
1. Unzip the downloaded file.
2. Double-click: Start_Nexa_JARVIS_Mac.command
   (If macOS blocks it the first time: Right-click -> Open -> Open).

--------------------------------------------------------------------
HOW TO START ON LINUX:
--------------------------------------------------------------------
1. Unzip the downloaded file.
2. Open terminal in the folder and run:
      chmod +x start_nexa_jarvis_linux.sh && ./start_nexa_jarvis_linux.sh

--------------------------------------------------------------------
WHAT YOU CAN ASK NEXA TO DO ONCE CONNECTED:
--------------------------------------------------------------------
- "Nexa, open Calculator / Notepad / Chrome / File Explorer / VS Code"
- "Nexa, open my Downloads folder" / "Open my Desktop folder"
- "Nexa, list files on my Desktop" / "Create folder Projects on Desktop"
- "Nexa, find resume on my PC"
- "Nexa, increase volume" / "Mute my PC" / "Set volume to 50%"
- "Nexa, take a screenshot of my PC"
- "Nexa, minimize all windows" / "Lock my PC"
- "Nexa, check my PC CPU and RAM"
`;
}

export async function buildDesktopAgentZipBytes(osTarget: DesktopAgentOs = 'all'): Promise<Uint8Array> {
  const zip = new JSZip();
  const root = zip.folder('Nexa-JARVIS-Desktop-Agent')!;

  root.file('README_OPEN_ME.txt', getPlainEnglishReadme());

  if (osTarget === 'all' || osTarget === 'windows') {
    root.file('Start_Nexa_JARVIS.bat', getWindowsStarterBat());
    root.file('nexa_jarvis_agent.ps1', getWindowsPowerShellAgentScript());
    root.file('Enable_Auto_Start.bat', getWindowsEnableAutoStartBat());
    root.file('Disable_Auto_Start.bat', getWindowsDisableAutoStartBat());
  }

  if (osTarget === 'all' || osTarget === 'mac') {
    root.file('Start_Nexa_JARVIS_Mac.command', getMacCommandLauncher(), { unixPermissions: '755' });
    root.file('nexa_jarvis_agent.py', getUniversalPythonAgentScript(), { unixPermissions: '755' });
  }

  if (osTarget === 'all' || osTarget === 'linux') {
    root.file('start_nexa_jarvis_linux.sh', getLinuxShellLauncher(), { unixPermissions: '755' });
    root.file('nexa_jarvis_agent.py', getUniversalPythonAgentScript(), { unixPermissions: '755' });
  }

  return await zip.generateAsync({
    type: 'uint8array',
    platform: osTarget === 'windows' ? 'DOS' : 'UNIX',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}

export async function buildDesktopAgentZip(osTarget: DesktopAgentOs = 'all'): Promise<Buffer> {
  const bytes = await buildDesktopAgentZipBytes(osTarget);
  return Buffer.from(bytes);
}
