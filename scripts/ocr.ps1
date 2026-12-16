# 用 Windows 內建 OCR（繁體中文）找出照片上的文字位置，給 import-renders.mjs 避開舊浮水印用
#   powershell -ExecutionPolicy Bypass -File scripts/ocr.ps1 -List <圖片清單.txt> -Out <結果.jsonl>
# 清單每行一個完整路徑；結果每行一筆 JSON：{ file, w, h, lines: [{ t, x, y, w, h }] }
# 已在結果檔裡的圖片會略過（可中斷後續跑）。
param([Parameter(Mandatory = $true)][string]$List, [Parameter(Mandatory = $true)][string]$Out)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType = WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
  })[0]
function Wait-Op($op, [Type]$type) {
  $t = $asTaskGeneric.MakeGenericMethod($type).Invoke($null, @($op))
  $null = $t.Wait(-1)
  $t.Result
}

$null = [Windows.Globalization.Language, Windows.Globalization, ContentType = WindowsRuntime]
$lang = [Windows.Globalization.Language]::new('zh-Hant-TW')
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($lang)
if ($null -eq $engine) { throw '找不到繁體中文 OCR' }

$done = @{}
if (Test-Path -LiteralPath $Out) {
  foreach ($l in [IO.File]::ReadAllLines($Out)) {
    if ($l) { try { $done[($l | ConvertFrom-Json).file] = 1 } catch {} }
  }
}
$files = [IO.File]::ReadAllLines($List) | Where-Object { $_ -and -not $done.ContainsKey($_) }
$sw = New-Object IO.StreamWriter($Out, $true, (New-Object Text.UTF8Encoding($false)))
$n = 0
foreach ($f in $files) {
  $n++
  try {
    $file = Wait-Op ([Windows.Storage.StorageFile]::GetFileFromPathAsync($f)) ([Windows.Storage.StorageFile])
    $stream = Wait-Op ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
    $dec = Wait-Op ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $bmp = Wait-Op ($dec.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    $res = Wait-Op ($engine.RecognizeAsync($bmp)) ([Windows.Media.Ocr.OcrResult])
    $lines = @()
    foreach ($ln in $res.Lines) {
      $x1 = 1e9; $y1 = 1e9; $x2 = 0; $y2 = 0
      foreach ($w in $ln.Words) {
        $r = $w.BoundingRect
        $x1 = [Math]::Min($x1, $r.X); $y1 = [Math]::Min($y1, $r.Y)
        $x2 = [Math]::Max($x2, $r.X + $r.Width); $y2 = [Math]::Max($y2, $r.Y + $r.Height)
      }
      $lines += [ordered]@{ t = $ln.Text; x = [int]$x1; y = [int]$y1; w = [int]($x2 - $x1); h = [int]($y2 - $y1) }
    }
    $obj = [ordered]@{ file = $f; w = $dec.PixelWidth; h = $dec.PixelHeight; lines = $lines }
    $bmp.Dispose(); $stream.Dispose()
  } catch {
    $obj = [ordered]@{ file = $f; error = $_.Exception.Message; lines = @() }
  }
  $sw.WriteLine(($obj | ConvertTo-Json -Compress -Depth 5))
  if ($n % 50 -eq 0) { $sw.Flush(); Write-Host "$n / $($files.Count)" }
}
$sw.Close()
Write-Host "OCR 完成：$n 張"
