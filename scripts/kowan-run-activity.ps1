param(
    [ValidateRange(1, 90)]
    [int] $Days = 30,
    [uri] $Site = 'https://13thoni.com/',
    [switch] $AsJson
)

$ErrorActionPreference = 'Stop'
$keyPath = Join-Path $env:LOCALAPPDATA 'KowanDrift/run-activity-key.clixml'
if (-not (Test-Path -LiteralPath $keyPath)) { throw 'The Kōwan Drift report key is missing from this Windows account.' }
if ($Site.GetLeftPart([UriPartial]::Authority) -ne 'https://13thoni.com' -and
    -not ($Site.Scheme -eq 'http' -and $Site.IsLoopback)) { throw 'Use the 13th Oni HTTPS site or a loopback test server.' }
$key = [System.Net.NetworkCredential]::new('', (Import-Clixml -LiteralPath $keyPath)).Password
$url = [uri]::new($Site, "/thumb-drift/api/run-activity?days=$Days")
$report = Invoke-RestMethod -Uri $url -Headers @{ Authorization = "Bearer $key" } -MaximumRedirection 0
if ($AsJson) { $report | ConvertTo-Json -Depth 4; return }
"UTC dates $($report.from) through $($report.through)"
"Started runs: $($report.total.runs)"
"Distinct browsers: $($report.total.browsers)"
if ($report.modes) { $report.modes | Format-Table mode, runs, browsers }
if ($report.daily) { $report.daily | Format-Table day, runs, browsers }
