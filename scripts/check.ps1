# 照片自動檢查：用 Windows 內建的人臉偵測與 OCR（繁體中文）找出照片裡的人臉與文字，給 scripts/lib/check.mjs 用
#   powershell -ExecutionPolicy Bypass -File scripts/check.ps1 -List <圖片清單.txt> -Out <結果.jsonl>
# 清單每行一個完整路徑（JPG/PNG）；結果每行一筆 JSON：{ file, w, h, faces: [{ x, y, w, h }], lines: [{ t, x, y, w, h }] }
param([Parameter(Mandatory = $true)][string]$List, [Parameter(Mandatory = $true)][string]$Out)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.SoftwareBitmap, Windows.Graphics.Imaging, ContentType = WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Media.FaceAnalysis.FaceDetector, Windows.Media.FaceAnalysis, ContentType = WindowsRuntime]

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
  })[0]
function Wait-Op($op, [Type]$type) {
  $t = $asTaskGeneric.MakeGenericMethod($type).Invoke($null, @($op))
  $null = $t.Wait(-1)
  $t.Result
}

$null = [Windows.Globalization.Language, Windows.Globalization, ContentType = WindowsRuntime]
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage([Windows.Globalization.Language]::new('zh-Hant-TW'))
if ($null -eq $engine) { throw '找不到繁體中文 OCR' }
$faceType = [Windows.Media.FaceAnalysis.FaceDetector]
$detector = Wait-Op ($faceType::CreateAsync()) ($faceType)
# 預設最小臉部尺寸是 0，會讓偵測失敗；設成 24px（約 1200px 圖的 2%）
$minSize = New-Object Windows.Graphics.Imaging.BitmapSize; $minSize.Width = 20; $minSize.Height = 20
$detector.MinDetectableFaceSize = $minSize
$listType = [System.Collections.Generic.IList[Windows.Media.FaceAnalysis.DetectedFace]]

$files = [IO.File]::ReadAllLines($List) | Where-Object { $_ }
$sw = New-Object IO.StreamWriter($Out, $false, (New-Object Text.UTF8Encoding($false)))
foreach ($f in $files) {
  try {
    $file = Wait-Op ([Windows.Storage.StorageFile]::GetFileFromPathAsync($f)) ([Windows.Storage.StorageFile])
    $stream = Wait-Op ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
    $dec = Wait-Op ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $bmp = Wait-Op ($dec.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    # 文字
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
    # 人臉（偵測器只吃灰階）；檔名結尾 i／c 的是給文字辨識用的反相／對比加強版本，不做人臉
    $faces = @()
    if (-not ($f -match '[ic]\.jpg$')) {
      $gray = [Windows.Graphics.Imaging.SoftwareBitmap]::Convert($bmp, [Windows.Graphics.Imaging.BitmapPixelFormat]::Gray8)
      $found = Wait-Op ($detector.DetectFacesAsync($gray)) ($listType)
      foreach ($fc in $found) { $b = $fc.FaceBox; $faces += [ordered]@{ x = [int]$b.X; y = [int]$b.Y; w = [int]$b.Width; h = [int]$b.Height } }
      $gray.Dispose()
    }
    $obj = [ordered]@{ file = $f; w = $dec.PixelWidth; h = $dec.PixelHeight; faces = $faces; lines = $lines }
    $bmp.Dispose(); $stream.Dispose()
  } catch {
    $obj = [ordered]@{ file = $f; error = $_.Exception.Message; faces = @(); lines = @() }
  }
  $sw.WriteLine(($obj | ConvertTo-Json -Compress -Depth 5))
}
$sw.Close()
