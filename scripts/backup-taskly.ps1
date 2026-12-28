#requires -Version 7.3
[CmdletBinding()]
param(
    [string]$Verify,
    [string]$ExportTo
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$root = Split-Path -Parent $PSScriptRoot
$folder = Join-Path $env:LOCALAPPDATA 'Taskly\Backups'
$project = 'nlobrgmhxcqelaxxbmtx'
$tables = [ordered]@{
    profiles = 'id'; workspaces = 'id'; workspace_members = 'workspace_id,user_id'
    tasks = 'id'; documents = 'id'; doc_versions = 'id'; pages = 'user_id,id'
    ideas = 'user_id,id'; goals = 'user_id,id'; templates = 'id'; notifications = 'id'
    workspace_comments = 'id'; workspace_document_mentions = 'document_id,user_id'
    activity = 'id'; analytics = 'id'; meetings = 'id'; integrations = 'id'; analytics_events = 'id'
}
$scope = [Security.Cryptography.DataProtectionScope]::CurrentUser
$utf8 = [Text.UTF8Encoding]::new($false, $true)
$stage = 'initialization'
$pending = $null
$lock = $null

function Read-TasklySetting([string]$Key) {
    foreach ($file in '.env.local', '.env') {
        $path = Join-Path $root $file
        if (![IO.File]::Exists($path)) { continue }
        foreach ($line in [IO.File]::ReadLines($path)) {
            if ($line -match ("^\s*(?:export\s+)?" + $Key + "\s*=\s*(.+)$")) {
                return $Matches[1].Trim().Trim('"').Trim("'")
            }
        }
    }
    throw 'Missing server settings'
}

function Read-TasklyArchive([string]$Path) {
    $cipher = [IO.File]::ReadAllBytes($Path)
    $packed = [Security.Cryptography.ProtectedData]::Unprotect($cipher, $null, $scope)
    $inStream = [IO.MemoryStream]::new($packed)
    $gzip = [IO.Compression.GZipStream]::new($inStream, [IO.Compression.CompressionMode]::Decompress)
    $reader = [IO.StreamReader]::new($gzip, $utf8)
    try { $json = [Text.Json.JsonDocument]::Parse([string]$reader.ReadToEnd()) }
    finally { $reader.Dispose(); $gzip.Dispose(); $inStream.Dispose() }
    $item = $json.RootElement
    if ($item.GetProperty('project').GetString() -ne $project -or $item.GetProperty('format').GetInt32() -ne 1) {
        throw 'Invalid archive'
    }
    if (!$item.GetProperty('schema').GetString() -or !$item.GetProperty('analyticsEventsFrom').GetString()) {
        throw 'Missing archive metadata'
    }
    foreach ($table in $tables.Keys) {
        $rows = $item.GetProperty('tables').GetProperty($table)
        if ($rows.GetArrayLength() -ne $item.GetProperty('counts').GetProperty($table).GetInt64()) {
            throw 'Invalid table count'
        }
    }
    return $json
}

try {
    if (!$IsWindows) { throw 'Windows required' }
    if ($Verify) {
        $stage = 'verify encrypted archive'
        $checked = Read-TasklyArchive $Verify
        if ($ExportTo) {
            $stage = 'write new recovery directory'
            $target = [IO.Path]::GetFullPath($ExportTo)
            if (Test-Path -LiteralPath $target) { throw 'Use a new directory' }
            $null = [IO.Directory]::CreateDirectory($target)
            foreach ($table in $tables.Keys) {
                $rows = $checked.RootElement.GetProperty('tables').GetProperty($table)
                [IO.File]::WriteAllText((Join-Path $target "$table.json"), $rows.GetRawText(), $utf8)
            }
            [IO.File]::WriteAllText((Join-Path $target 'schema.sql'), $checked.RootElement.GetProperty('schema').GetString(), $utf8)
        }
        $checked.Dispose()
        Write-Output 'OK - decrypted and verified all 18 tables.'
        exit 0
    }
    if ($ExportTo) { throw 'An archive is required' }
    $null = [IO.Directory]::CreateDirectory($folder)
    $lock = [IO.File]::Open((Join-Path $folder 'backup.lock'), 'OpenOrCreate', 'ReadWrite', 'None')
    $base = (Read-TasklySetting 'SUPABASE_URL').TrimEnd('/')
    if ($base -cne "https://$project.supabase.co") { throw 'Unexpected project' }
    $key = Read-TasklySetting 'SUPABASE_SERVICE_ROLE_KEY'
    $headers = @{ apikey = $key; Prefer = 'count=exact'; Accept = 'application/json' }
    if (!$key.StartsWith('sb_secret_')) { $headers.Authorization = "Bearer $key" }
    $now = [DateTime]::UtcNow
    $data = [IO.MemoryStream]::new()
    $zip = [IO.Compression.GZipStream]::new($data, [IO.Compression.CompressionLevel]::Optimal, $true)
    $writer = [Text.Json.Utf8JsonWriter]::new($zip)
    $writer.WriteStartObject()
    $writer.WriteNumber('format', [int]1)
    $writer.WriteString('project', $project)
    $writer.WriteString('startedAt', $now.ToString('o'))
    $logStart = $now.AddDays(-30).ToString('o')
    $writer.WriteString('analyticsEventsFrom', $logStart)
    $writer.WriteString('schema', [IO.File]::ReadAllText((Join-Path $root 'supabase/schema.sql')))
    $writer.WriteStartObject('tables')
    $counts = @{}
    foreach ($table in $tables.Keys) {
        $stage = "export $table"
        $filter = ''
        if ($table -eq 'analytics_events') {
            # Bound traffic on the Free plan. Ignore records written during this export.
            $filter = "&created_at=gte.$logStart&created_at=lt.$($now.ToString('o'))"
        }
        $writer.WriteStartArray([string]$table)
        $total = -1
        $seen = [Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
        do {
            $offset = $seen.Count
            $uri = "$base/rest/v1/${table}?select=*&order=$($tables[$table])&limit=1000&offset=$offset$filter"
            $response = Invoke-WebRequest -Uri $uri -Headers $headers -MaximumRedirection 0 -TimeoutSec 60 -MaximumRetryCount 2 -RetryIntervalSec 4
            $range = [string]($response.Headers['Content-Range'] -join '')
            if ($range -notmatch '/(\d+)$') { throw 'Missing row count' }
            if ($total -eq -1) { $total = [long]$Matches[1] }
            if ($total -ne [long]$Matches[1]) { throw 'Table changed during export' }
            $page = [Text.Json.JsonDocument]::Parse([string]$response.Content)
            foreach ($row in $page.RootElement.EnumerateArray()) {
                $parts = foreach ($column in $tables[$table].Split(',')) { $row.GetProperty([string]$column).GetRawText() }
                if (!$seen.Add(($parts -join '|'))) { throw 'Overlapping pages' }
                $row.WriteTo($writer)
            }
            $page.Dispose()
            $writer.Flush()
            if ($seen.Count -eq $offset -and $total -gt $offset) { throw 'Truncated export' }
        } while ($seen.Count -lt $total)
        if ($seen.Count -ne $total) { throw 'Invalid count' }
        $counts[$table] = $total
        $writer.WriteEndArray()
    }
    $writer.WriteEndObject()
    $writer.WriteStartObject('counts')
    foreach ($table in $tables.Keys) { $writer.WriteNumber([string]$table, [long]$counts[$table]) }
    $writer.WriteEndObject()
    $writer.WriteEndObject()
    $writer.Dispose()
    $zip.Dispose()
    $stage = 'encrypt'
    $protected = [Security.Cryptography.ProtectedData]::Protect($data.ToArray(), $null, $scope)
    $data.Dispose()
    $name = 'taskly-' + $now.ToString('yyyyMMdd-HHmmssfff') + '.json.gz.dpapi'
    $path = Join-Path $folder $name
    $pending = $path + '.pending'
    [IO.File]::WriteAllBytes($pending, $protected)
    $stage = 'verify'
    $checked = Read-TasklyArchive $pending
    $checked.Dispose()
    [IO.File]::Move($pending, $path)
    $pending = $null
    $stage = 'retention'
    $old = Get-ChildItem -LiteralPath $folder -File | Where-Object { $_.Name -match '^taskly-\d{8}-\d{9}\.json\.gz\.dpapi$' } | Sort-Object Name -Descending | Select-Object -Skip 14
    foreach ($file in $old) { Remove-Item -LiteralPath $file.FullName }
    Write-Output "OK - 18 tables encrypted and verified in $path"
} catch {
    [Console]::Error.WriteLine("Taskly backup failed during $stage ($($_.Exception.GetType().Name), line $($_.InvocationInfo.ScriptLineNumber)).")
    exit 1
} finally {
    if ($pending -and [IO.File]::Exists($pending)) { [IO.File]::Delete($pending) }
    if ($lock) { $lock.Dispose() }
}
