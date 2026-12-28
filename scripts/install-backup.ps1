#requires -Version 7.3
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
if (!$IsWindows) { throw 'Windows required' }
$name = 'Taskly-Backup'
$script = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot 'backup-taskly.ps1')).Path
$exe = Join-Path $PSHOME 'pwsh.exe'
$arguments = '-NoProfile -NonInteractive -File "' + $script + '"'
$existing = Get-ScheduledTask -TaskPath '\' -TaskName $name -ErrorAction SilentlyContinue
if ($existing) {
    if ($existing.Actions.Count -ne 1 -or $existing.Actions[0].Execute -ne $exe -or $existing.Actions[0].Arguments -ne $arguments) {
        throw 'A different Taskly-Backup task already exists.'
    }
} else {
    $action = New-ScheduledTaskAction -Execute $exe -Argument $arguments
    $trigger = New-ScheduledTaskTrigger -Daily -At '20:00'
    $user = [Security.Principal.WindowsIdentity]::GetCurrent().Name
    $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -RestartCount 2 -RestartInterval (New-TimeSpan -Minutes 20) -ExecutionTimeLimit (New-TimeSpan -Minutes 45)
    $null = Register-ScheduledTask -TaskName $name -TaskPath '\' -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Description 'Taskly - backup cifrato giornaliero delle tabelle Supabase in LocalAppData, ultime 14 copie.'
}
Get-ScheduledTaskInfo -TaskPath '\' -TaskName $name | Select-Object TaskName, NextRunTime, LastTaskResult
