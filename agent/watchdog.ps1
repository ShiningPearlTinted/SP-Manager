$ErrorActionPreference = 'SilentlyContinue'
$AgentDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$AgentScript = Join-Path $AgentDir 'agent.ps1'
$PowerShell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$Port = 18765
$StatusUrl = "http://127.0.0.1:$Port/status"
$LogDir = Join-Path $env:LOCALAPPDATA 'SP-Manager'
$LogFile = Join-Path $LogDir 'agent-watchdog.log'

if(-not (Test-Path $LogDir)){ New-Item -ItemType Directory -Path $LogDir -Force | Out-Null }

function Log($Message){
  try { "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') $Message" | Add-Content -LiteralPath $LogFile -Encoding UTF8 } catch {}
}

# ok = answered; busy = running but did not answer in time (it serves one request at a time); down = not running.
function Get-AgentState {
  try {
    $tokenPath=Join-Path $env:LOCALAPPDATA 'SP-Manager\agent-pairing-token.txt';$token=Get-Content -LiteralPath $tokenPath -Raw -ErrorAction Stop
    $r = Invoke-RestMethod -Uri $StatusUrl -Method Get -TimeoutSec 5 -Headers @{Authorization=('Bearer '+$token.Trim())}
    if($r.connected -eq $true -and $r.agentDetected -eq $true -and [version]$r.version -ge [version]'1.2.0'){ return 'ok' }
    return 'down'
  } catch {
    if([string]$_.Exception.Status -eq 'Timeout' -or $_.Exception.Message -match 'timed out'){ return 'busy' }
    return 'down'
  }
}
function Test-Agent { return ((Get-AgentState) -eq 'ok') }

function Stop-StaleAgent {
  try {
    $procs = Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -and ($_.CommandLine -match [regex]::Escape($AgentScript)) }
    foreach($proc in $procs){
      try { Stop-Process -Id ([int]$proc.ProcessId) -Force -ErrorAction SilentlyContinue; Log "Stopped stale Local Agent PID $($proc.ProcessId)." } catch {}
    }
  } catch {}
}

function Start-Agent {
  if(-not (Test-Path $AgentScript)){
    Log "ERROR: agent.ps1 not found at $AgentScript"
    return
  }
  try {
    $p = Start-Process -FilePath $PowerShell -ArgumentList @('-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-WindowStyle','Hidden','-File',('"' + $AgentScript + '"')) -WindowStyle Hidden -PassThru
    Log "Started Local Agent PID $($p.Id)"
  } catch {
    Log "ERROR: failed to start Local Agent: $($_.Exception.Message)"
  }
}

# One watchdog per Windows logon session; old scheduled tasks may still exist.
$mutex=New-Object Threading.Mutex($false,'Local\SPManagerLocalAgentWatchdog')
try {$ownsMutex=$mutex.WaitOne(0)} catch [Threading.AbandonedMutexException] {$ownsMutex=$true}
if(-not $ownsMutex){$mutex.Dispose();exit}
Log "Watchdog started. Agent path: $AgentScript"
$busyChecks=0
while($true){
  $state=Get-AgentState
  if($state -eq 'ok'){ $busyChecks=0 }
  elseif($state -eq 'busy' -and $busyChecks -lt 2){ $busyChecks++; Log "Local Agent is busy (check $busyChecks of 3); waiting." }
  else{
    $busyChecks=0
    Log "Local Agent is not responding ($state); restarting it."
    Stop-StaleAgent
    Start-Sleep -Milliseconds 500
    Start-Agent
    for($i=0;$i -lt 10;$i++){
      Start-Sleep -Seconds 1
      if(Test-Agent){ Log 'Local Agent is online.'; break }
    }
  }
  Start-Sleep -Seconds 10
}
