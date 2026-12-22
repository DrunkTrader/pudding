# Rebuilds every icon and web image from assets/logo.png. Run it after changing the logo: npm run images
Add-Type -AssemblyName System.Drawing
$root = Split-Path $PSScriptRoot
$logo = [Drawing.Image]::FromFile("$root\assets\logo.png")

# The logo mark on a black rounded tile. $crop is the part of logo.png to use.
function New-Tile([int]$size, [Drawing.RectangleF]$crop) {
  $tile = New-Object Drawing.Bitmap $size, $size
  $g = [Drawing.Graphics]::FromImage($tile)
  $g.SmoothingMode = 'AntiAlias'; $g.InterpolationMode = 'HighQualityBicubic'; $g.PixelOffsetMode = 'HighQuality'
  # Paint the art on a square first, then use it as a brush: filling keeps the corners smooth, clipping does not.
  $art = New-Object Drawing.Bitmap $size, $size
  $a = [Drawing.Graphics]::FromImage($art); $a.InterpolationMode = 'HighQualityBicubic'; $a.PixelOffsetMode = 'HighQuality'; $a.Clear('Black')
  $scale = $size * 0.86 / [Math]::Max($crop.Width, $crop.Height); $w = $crop.Width * $scale; $h = $crop.Height * $scale
  $a.DrawImage($logo, (New-Object Drawing.RectangleF (($size - $w) / 2), (($size - $h) / 2), $w, $h), $crop, 'Pixel'); $a.Dispose()
  $d = $size * 0.44; $e = $size - $d
  $path = New-Object Drawing.Drawing2D.GraphicsPath
  $path.AddArc(0, 0, $d, $d, 180, 90); $path.AddArc($e, 0, $d, $d, 270, 90); $path.AddArc($e, $e, $d, $d, 0, 90); $path.AddArc(0, $e, $d, $d, 90, 90); $path.CloseFigure()
  $g.FillPath((New-Object Drawing.TextureBrush $art), $path); $g.Dispose(); $art.Dispose()
  $tile
}
function Get-Png($image) { $m = New-Object IO.MemoryStream; $image.Save($m, [Drawing.Imaging.ImageFormat]::Png); , $m.ToArray() }

$whole = New-Object Drawing.RectangleF 450, 120, 610, 540
$blob = New-Object Drawing.RectangleF 488, 200, 572, 440 # small sizes drop the corner brackets, which would turn to mush

(New-Tile 128 $whole).Save("$root\assets\mark.png")
(New-Tile 128 $whole).Save("$root\docs\mark.png")

# icon.ico: a header, one 16-byte entry per size, then the PNGs
$sizes = 256, 128, 64, 48, 32, 24, 20, 16
$pngs = $sizes | ForEach-Object { , (Get-Png (New-Tile $_ $(if ($_ -gt 48) { $whole } else { $blob }))) }
$out = New-Object IO.BinaryWriter ([IO.File]::Create("$root\assets\icon.ico"))
0, 1, $sizes.Count | ForEach-Object { $out.Write([uint16]$_) }
$offset = 6 + 16 * $sizes.Count
for ($i = 0; $i -lt $sizes.Count; $i++) {
  $side = [byte]($sizes[$i] % 256) # 256 is written as 0
  $out.Write($side); $out.Write($side); $out.Write([uint16]0); $out.Write([uint16]1); $out.Write([uint16]32)
  $out.Write([uint32]$pngs[$i].Length); $out.Write([uint32]$offset); $offset += $pngs[$i].Length
}
$pngs | ForEach-Object { $out.Write([byte[]]$_) }
$out.Close(); $logo.Dispose()
