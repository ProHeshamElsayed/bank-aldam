# سيرفر ويب محلي بسيط (بدون Node) لمعاينة الموقع على http://localhost:8080
param([int]$Port = 8080)

$root = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\public'))
$listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $Port)
$listener.Start()
Write-Host "Serving $root at http://localhost:$Port"

$mime = @{
  '.html'='text/html; charset=utf-8'; '.css'='text/css; charset=utf-8';
  '.js'='application/javascript; charset=utf-8'; '.json'='application/json; charset=utf-8';
  '.png'='image/png'; '.jpg'='image/jpeg'; '.jpeg'='image/jpeg'; '.gif'='image/gif';
  '.svg'='image/svg+xml'; '.mp3'='audio/mpeg'; '.wav'='audio/wav'; '.ico'='image/x-icon'
}

while ($true) {
  try {
    $client = $listener.AcceptTcpClient()
    $client.ReceiveTimeout = 2500
    $stream = $client.GetStream()
    $buffer = New-Object byte[] 8192
    $bytesRead = $stream.Read($buffer, 0, $buffer.Length)
    $req = [System.Text.Encoding]::ASCII.GetString($buffer, 0, $bytesRead)
    $parts = $req -split ' '
    $rawPath = if ($parts.Count -gt 1) { $parts[1] } else { '/' }
    $rel = [Uri]::UnescapeDataString(($rawPath -split '\?')[0]).TrimStart('/')
    if ([string]::IsNullOrWhiteSpace($rel)) { $rel = 'index.html' }
    $full = [System.IO.Path]::GetFullPath((Join-Path $root ($rel -replace '/', '\')))

    if ($full.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase) -and [System.IO.File]::Exists($full)) {
      $data = [System.IO.File]::ReadAllBytes($full)
      $ext = [System.IO.Path]::GetExtension($full).ToLowerInvariant()
      $type = if ($mime.ContainsKey($ext)) { $mime[$ext] } else { 'application/octet-stream' }
      $head = "HTTP/1.1 200 OK`r`nContent-Type: $type`r`nContent-Length: $($data.Length)`r`nCache-Control: no-cache`r`nConnection: close`r`n`r`n"
    } else {
      $data = [System.Text.Encoding]::UTF8.GetBytes('404 Not Found')
      $head = "HTTP/1.1 404 Not Found`r`nContent-Type: text/plain; charset=utf-8`r`nContent-Length: $($data.Length)`r`nConnection: close`r`n`r`n"
    }
    $headBytes = [System.Text.Encoding]::ASCII.GetBytes($head)
    $stream.Write($headBytes, 0, $headBytes.Length)
    $stream.Write($data, 0, $data.Length)
    $stream.Flush()
    $client.Close()
  } catch {
    Write-Host "Error: $($_.Exception.Message)"
  }
}
