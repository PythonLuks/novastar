$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
$tools = "$env:LOCALAPPDATA\enterprise-saas-tools"
$env:JAVA_HOME = (Get-ChildItem $tools -Directory -Filter 'jdk-21*')[0].FullName
$bin = "$tools\pg\node_modules\@embedded-postgres\windows-x64\native\bin"
$data = "$tools\data"
if (!(Test-Path .env)) {
    "DB_PASSWORD=$([guid]::NewGuid().ToString('N'))" | Set-Content .env
    "LOCAL_PASSWORD=$([guid]::NewGuid().ToString('N'))" | Add-Content .env
}
Get-Content .env | ForEach-Object {
    $name, $value = $_ -split '=',2
    if ($name -in 'DB_PASSWORD','LOCAL_PASSWORD','RUNTIME_PASSWORD') { Set-Item "Env:$name" $value }
}
if (!(Test-Path "$data\PG_VERSION")) {
    $env:DB_PASSWORD | Set-Content "$tools\pw" -Encoding ascii
    try {
        & "$bin\initdb.exe" -D $data -U postgres -A scram-sha-256 --encoding=UTF8 --locale=C "--pwfile=$tools\pw"
        if ($LASTEXITCODE) { throw "Database initialization failed" }
    } finally { Remove-Item -LiteralPath "$tools\pw" }
}
& "$bin\pg_ctl.exe" -D $data status
if ($LASTEXITCODE) {
    & "$bin\pg_ctl.exe" -D $data -l "$tools\db.log" -o "-p 55432 -h 127.0.0.1" -w start
    if ($LASTEXITCODE) { throw "Database startup failed" }
}
if ($args -contains 'db') {return}
$env:SECURE_COOKIE="false"
if ($env:RUNTIME_PASSWORD -and !$env:SPRING_DATASOURCE_URL) {
    $env:SPRING_DATASOURCE_USERNAME='enterprise_runtime'
    $env:SPRING_DATASOURCE_PASSWORD=$env:RUNTIME_PASSWORD
    $env:SPRING_FLYWAY_ENABLED='false'
}
Set-Location backend
.\mvnw.cmd spring-boot:run

