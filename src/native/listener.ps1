# Watches the talk key, records the microphone, and pastes. Started by src/listener.js, which documents the protocol.
param([string]$Keys, [string]$Out, [string]$Mic, [int]$Parent)

Add-Type -ReferencedAssemblies System.Windows.Forms -TypeDefinition @'
using System; using System.Collections.Generic; using System.Diagnostics; using System.Runtime.InteropServices; using System.Text; using System.Threading; using System.Windows.Forms;

// ---------- Core Audio: how loud is the microphone right now ----------
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class DeviceEnumerator {}
[ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IDeviceEnumerator { [PreserveSig] int EnumAudioEndpoints(int flow, int mask, out IDeviceCollection devices); }
[ComImport, Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IDeviceCollection { [PreserveSig] int GetCount(out uint n); [PreserveSig] int Item(uint i, out IDevice device); }
[ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IDevice { [PreserveSig] int Activate(ref Guid id, int context, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
[ComImport, Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMeter { [PreserveSig] int GetPeakValue(out float peak); }

public static class Meter {
  static List<IMeter> meters;
  public static void Reset() { meters = null; }
  public static float Peak() {
    try {
      if (meters == null) {
        meters = new List<IMeter>();
        IDeviceCollection all; uint n; Guid id = typeof(IMeter).GUID;
        ((IDeviceEnumerator)new DeviceEnumerator()).EnumAudioEndpoints(1, 1, out all); all.GetCount(out n);
        for (uint i = 0; i < n; i++) { IDevice d; object o; all.Item(i, out d); if (d.Activate(ref id, 23, IntPtr.Zero, out o) == 0) meters.Add((IMeter)o); }
      }
      float best = 0, p; foreach (IMeter m in meters) if (m.GetPeakValue(out p) == 0 && p > best) best = p;
      return best;
    } catch (Exception) { meters = null; return 0; }
  }
}

// ---------- the recorder (winmm) ----------
public static class Recorder {
  [DllImport("winmm.dll", CharSet = CharSet.Unicode)] static extern int mciSendString(string command, StringBuilder r, int n, IntPtr h);
  [DllImport("winmm.dll")] static extern int waveInGetNumDevs();
  [DllImport("winmm.dll", CharSet = CharSet.Unicode)] static extern int waveInGetDevCaps(IntPtr id, byte[] caps, int size);
  static int Do(string command) { return mciSendString(command, null, 0, IntPtr.Zero); }
  public static string[] Mics() {
    string[] names = new string[waveInGetNumDevs()];
    for (int i = 0; i < names.Length; i++) { byte[] b = new byte[80]; waveInGetDevCaps((IntPtr)i, b, 80); names[i] = Encoding.Unicode.GetString(b, 8, 64).Split('\0')[0]; }
    return names;
  }
  // Opens the device ahead of time, so recording starts the moment the key goes down.
  public static bool Open(string mic) {
    int id = Array.IndexOf(Mics(), mic);
    Do("open new type waveaudio alias h");
    Do("set h time format ms bitspersample 16 channels 1 samplespersec 16000 alignment 2 bytespersec 32000");
    return id < 0 ? mic == "default" : Do("set h input " + id) == 0;
  }
  public static void Start() { Do("record h"); }
  // The old file goes first, so a failed save (no microphone, or a path over 128 characters) can never replay it.
  public static void Save(string path) { System.IO.File.Delete(path); Do("stop h"); Do("save h \"" + path + "\""); Do("close h"); }
}

// ---------- the keyboard hook, and typing on the user's behalf ----------
public static class Keyboard {
  delegate IntPtr Proc(int n, IntPtr w, IntPtr l);
  [StructLayout(LayoutKind.Sequential)] struct MSG { public IntPtr h; public uint m; public IntPtr w, l; public uint t; public int x, y; }
  [DllImport("user32.dll")] static extern IntPtr SetWindowsHookEx(int id, Proc p, IntPtr module, uint thread);
  [DllImport("user32.dll")] static extern IntPtr CallNextHookEx(IntPtr h, int n, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern int GetMessage(out MSG m, IntPtr h, uint a, uint b);
  [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
  [DllImport("user32.dll")] static extern uint GetClipboardSequenceNumber();
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr GetModuleHandle(string n);
  const uint MINE = 0x50554444; // marks our own key presses so the hook ignores them
  static Proc proc; static IntPtr hook; static int last = Environment.TickCount;
  static readonly HashSet<int> keys = new HashSet<int>(), down = new HashSet<int>(), swallowed = new HashSet<int>();
  public static volatile bool Held, Ready;
  public static int IdleMs() { return unchecked(Environment.TickCount - last); }
  public static void Reset() { down.Clear(); swallowed.Clear(); Held = false; }
  static bool IsModifier(int v) { return (v >= 0xA0 && v <= 0xA5) || v == 0x5B || v == 0x5C; }

  static IntPtr OnKey(int n, IntPtr w, IntPtr l) {
    try {
      int vk = Marshal.ReadInt32(l), msg = (int)w;
      if (n >= 0 && keys.Contains(vk) && (uint)Marshal.ReadIntPtr(l, 16).ToInt64() != MINE) {
        bool swallow = false;
        if (msg == 0x100 || msg == 0x104) {
          last = Environment.TickCount; down.Add(vk);
          // Modifiers still work as usual. A normal talk key does not type.
          if (!IsModifier(vk) && down.IsSupersetOf(keys)) { swallowed.Add(vk); swallow = true; }
        } else { down.Remove(vk); swallow = swallowed.Remove(vk); }
        Held = down.IsSupersetOf(keys);
        if (swallow) return (IntPtr)1;
      }
    } catch (Exception) {}
    return CallNextHookEx(hook, n, w, l);
  }
  public static bool Watch(int[] codes) {
    keys.UnionWith(codes);
    ManualResetEvent set = new ManualResetEvent(false);
    Thread t = new Thread(delegate() {
      proc = OnKey; hook = SetWindowsHookEx(13, proc, GetModuleHandle(Process.GetCurrentProcess().MainModule.ModuleName), 0); Ready = hook != IntPtr.Zero; set.Set();
      MSG m; while (GetMessage(out m, IntPtr.Zero, 0, 0) > 0) {}
    });
    t.IsBackground = true; t.Start(); set.WaitOne(2000);
    return Ready;
  }

  static void Press(byte vk, bool ctrl) {
    UIntPtr mine = new UIntPtr(MINE);
    if (ctrl) keybd_event(0x11, 0, 0, mine);
    keybd_event(vk, 0, 0, mine); keybd_event(vk, 0, 2, mine);
    if (ctrl) keybd_event(0x11, 0, 2, mine);
  }
  // Each clipboard call gets its own short-lived thread. A thread that lingers stays the clipboard's owner, and since ours
  // does not answer window messages, the next app to copy something would freeze. Retries cover another app holding it.
  static string Clip(Func<string> action) {
    string result = ""; Exception error = null;
    Thread t = new Thread(delegate() {
      for (int i = 0; i < 6; i++) { try { result = action(); error = null; return; } catch (Exception e) { error = e; Thread.Sleep(40); } }
    });
    t.SetApartmentState(ApartmentState.STA); t.Start(); t.Join();
    if (error != null) throw error;
    return result;
  }
  static string Read() { return Clip(delegate() { return Clipboard.GetText(); }); }
  static void Write(string text) { Clip(delegate() { if (text.Length > 0) Clipboard.SetText(text); else Clipboard.Clear(); return ""; }); }
  static string Copy() {
    string old = Read();
    Write("");
    uint before = GetClipboardSequenceNumber();
    Press(0x43, true);
    for (int i = 0; i < 40 && GetClipboardSequenceNumber() == before; i++) Thread.Sleep(20); // some apps are slow to copy
    string selected = Read();
    Write(old);
    return selected;
  }
  static string Answer(string line) {
    if (line.StartsWith("paste ")) { Write(Encoding.UTF8.GetString(Convert.FromBase64String(line.Substring(6)))); Thread.Sleep(30); Press(0x56, true); return ""; }
    if (line == "enter") { Thread.Sleep(60); Press(0x0D, false); return ""; }
    if (line == "copy") return Copy();
    if (line == "mics") return string.Join("\n", Recorder.Mics());
    throw new Exception("unknown request");
  }
  public static void Serve() {
    Thread t = new Thread(delegate() {
      string line;
      while ((line = Console.In.ReadLine()) != null) {
        try { Console.WriteLine("ok " + Convert.ToBase64String(Encoding.UTF8.GetBytes(Answer(line)))); }
        catch (Exception e) { Console.WriteLine("err " + e.Message.Replace('\r', ' ').Replace('\n', ' ')); }
      }
      Environment.Exit(0);
    });
    t.IsBackground = true; t.Start();
  }
}
'@

function Say($line) { [Console]::Out.WriteLine($line) }

[Keyboard]::Serve()
if (-not [Recorder]::Open($Mic)) { Say 'warn Your microphone is not connected. Using the default one.' }
if (-not [Keyboard]::Watch([int[]]$Keys.Split(','))) { exit 1 }
Say 'ready'

$recording = $locked = $wasHeld = $false
$pressed = 0; $lastTap = -1000; $tick = 0
$clock = [Diagnostics.Stopwatch]::StartNew() # not TickCount, which turns negative after 25 days
function Finish { [Recorder]::Save($Out); $script:recording = $script:locked = $false; Say 'saved'; [void][Recorder]::Open($Mic) }

while ($true) {
  $now = $clock.ElapsedMilliseconds; $held = [Keyboard]::Held
  # Windows repeats a held key. If the repeats stop, we missed the release (the lock screen does this).
  if ($held -and $recording -and -not $locked -and [Keyboard]::IdleMs() -gt 2500) { [Keyboard]::Reset(); $held = $false }

  if ($held -and -not $wasHeld -and -not $recording) { [Recorder]::Start(); [Meter]::Reset(); $recording = $true; $pressed = $now; Say 'down' }
  elseif ($held -and -not $wasHeld) { $locked = $false }                      # a press while locked: its release will stop
  elseif ($wasHeld -and -not $held -and $recording -and -not $locked) {
    $isTap = $now - $pressed -lt 300
    if ($isTap -and $now - $lastTap -lt 700) { $locked = $true; $lastTap = -1000; Say 'locked' }  # double-tap: hands-free
    else { if ($isTap) { $lastTap = $now }; Finish }
  }
  elseif ($locked -and $now - $pressed -gt 600000) { Finish }                 # ten minutes is plenty
  $wasHeld = $held

  $tick++
  if ($recording -and $tick % 3 -eq 0) { Say ('level ' + [Math]::Min(1, [Math]::Sqrt([Meter]::Peak()) * 1.5).ToString('0.00', [cultureinfo]::InvariantCulture)) }
  # Leave with the app, so a crash cannot strand a keyboard hook.
  if ($tick % 60 -eq 0 -and -not (Get-Process -Id $Parent -ErrorAction SilentlyContinue)) { exit }
  Start-Sleep -Milliseconds 15
}
