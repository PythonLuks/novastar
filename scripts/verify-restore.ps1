param([ValidateSet('public','browser_test')][string]$Schema='browser_test')
$ErrorActionPreference='Stop'
$bin="$env:LOCALAPPDATA\enterprise-saas-tools\client\pgsql\bin"
$target='verify_'+[guid]::NewGuid().ToString('N')
$folder=Join-Path $env:LOCALAPPDATA "enterprise-saas-tools\backups"
New-Item -ItemType Directory -Force -Path $folder | Out-Null
$file=Join-Path $folder "$Schema-$target.dump"
$connection=@('-h','127.0.0.1','-p','55432','-U','postgres')
$originalPassword=$env:PGPASSWORD
$created=$false
function Get-DatabaseDigest([string]$Database) {
    $sql="select tablename from pg_tables where schemaname='$Schema' order by tablename"
    $tables=& "$bin\psql.exe" @connection -d $Database -XAt -v ON_ERROR_STOP=1 -c $sql
    if ($LASTEXITCODE -or !$tables) {throw 'Missing schema'}
    foreach ($table in $tables) {
        if ($table -notmatch '^[a-z_]+$') {throw 'Unexpected table identifier'}
        $sql="select '$table',count(*),md5(string_agg(md5(row_to_json(r)::text),'' order by md5(row_to_json(r)::text))) from $Schema.$table r"
        & "$bin\psql.exe" @connection -d $Database -XAt -v ON_ERROR_STOP=1 -c $sql
        if ($LASTEXITCODE) { throw "Read failed for $table" }
    }
}
try {
    $env:PGPASSWORD=((Get-Content "$PSScriptRoot\..\.env" | Where-Object { $_ -like 'DB_PASSWORD=*' }) -split '=',2)[1]
    $expected=Get-DatabaseDigest 'postgres'
    & "$bin\pg_dump.exe" @connection -d postgres -n $Schema -Fc -f $file
    if ($LASTEXITCODE) {throw 'Backup failed'}
    & "$bin\createdb.exe" @connection $target
    if ($LASTEXITCODE) {throw 'Could not create verification database'}
    $created=$true
    & "$bin\pg_restore.exe" @connection -d $target --exit-on-error --clean --if-exists --no-owner --no-acl $file
    if ($LASTEXITCODE) {throw 'Restore failed'}
    $actual=Get-DatabaseDigest $target
    if (Compare-Object $expected $actual) {throw 'Digest mismatch. Check concurrent writes.'}
    Write-Output "Verified $($actual.Count) tables in $Schema. Backup at $file"
} finally {
    if ($created -and $target -match '^verify_[a-f0-9]{32}$') {
        & "$bin\dropdb.exe" @connection $target
        if ($LASTEXITCODE) {Write-Warning "Temporary database retained: $target"}
    }
    $env:PGPASSWORD=$originalPassword
}

