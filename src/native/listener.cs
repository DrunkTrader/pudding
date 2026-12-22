// Watches the talk key, records the microphone, and pastes. Started by src/listener.js, which documents the protocol.
//   listener.exe <virtual key codes, comma separated> <wav path> <microphone name, or "default">
// Built by `npm run native` with the C# 5 compiler that comes with Windows, so there is nothing to install.
using System; using System.Collections.Concurrent; using System.Collections.Generic; using System.Diagnostics; using System.Globalization; using System.Reflection; using System.Runtime.InteropServices; using System.Text; using System.Threading;
[assembly: AssemblyTitle("Pudding key listener")] [assembly: AssemblyProduct("Pudding")]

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
  // Sets the recording up ahead of time. Windows still needs about 0.2 s to start the microphone once the key goes down.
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

// ---------- the clipboard, borrowed and given back ----------
// Win32 calls with no owner window. .NET's Clipboard makes this process the owner, and an owner that does not answer
// window messages freezes the next app that copies.
public static class Clip {
  [DllImport("user32.dll")] static extern bool OpenClipboard(IntPtr owner);
  [DllImport("user32.dll")] static extern bool CloseClipboard();
  [DllImport("user32.dll")] static extern bool EmptyClipboard();
  [DllImport("user32.dll")] static extern uint EnumClipboardFormats(uint format);
  [DllImport("user32.dll")] static extern IntPtr GetClipboardData(uint format);
  [DllImport("user32.dll")] static extern IntPtr SetClipboardData(uint format, IntPtr data);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern uint RegisterClipboardFormat(string name);
  [DllImport("user32.dll", EntryPoint = "GetClipboardSequenceNumber")] public static extern uint Version();
  [DllImport("kernel32.dll")] static extern IntPtr GlobalAlloc(uint flags, UIntPtr size);
  [DllImport("kernel32.dll")] static extern IntPtr GlobalLock(IntPtr h);
  [DllImport("kernel32.dll")] static extern bool GlobalUnlock(IntPtr h);
  [DllImport("kernel32.dll")] static extern UIntPtr GlobalSize(IntPtr h);
  [DllImport("kernel32.dll")] static extern IntPtr GlobalFree(IntPtr h);
  const uint TEXT = 13; // CF_UNICODETEXT
  // Keeps our writes out of clipboard history (Win+V), the cloud clipboard and clipboard managers.
  static readonly uint HIDDEN = RegisterClipboardFormat("ExcludeClipboardContentFromMonitorProcessing");
  // Live links to the app that copied. They mean nothing once it is no longer the owner.
  static readonly uint LINK = RegisterClipboardFormat("DataObject"), LINK2 = RegisterClipboardFormat("Ole Private Data");
  // Handles rather than memory. Windows rebuilds the common ones (a bitmap, say) from the formats we do keep.
  static bool IsHandle(uint f) { return f == 2 || f == 3 || f == 9 || f == 14 || (f >= 0x80 && f < 0x400); }

  static void Open() {
    for (int i = 0; i < 10; i++) { if (OpenClipboard(IntPtr.Zero)) return; Thread.Sleep(30); }
    throw new Exception("Another app is using the clipboard.");
  }
  // Everything on the clipboard, or just one format.
  public static Dictionary<uint, byte[]> Save(uint only = 0) {
    Dictionary<uint, byte[]> all = new Dictionary<uint, byte[]>();
    Open();
    try {
      for (uint f = 0; (f = EnumClipboardFormats(f)) != 0; ) {
        if (only != 0 ? f != only : IsHandle(f) || f == LINK || f == LINK2) continue;
        IntPtr h = GetClipboardData(f), p = h == IntPtr.Zero ? h : GlobalLock(h);
        if (p == IntPtr.Zero) continue;
        byte[] b = new byte[(int)GlobalSize(h)]; Marshal.Copy(p, b, 0, b.Length); GlobalUnlock(h);
        all[f] = b;
      }
    } finally { CloseClipboard(); }
    return all;
  }
  public static void Put(Dictionary<uint, byte[]> all) {
    Open();
    try {
      EmptyClipboard();
      if (all.Count > 0) all[HIDDEN] = new byte[1];
      foreach (KeyValuePair<uint, byte[]> x in all) {
        IntPtr h = GlobalAlloc(2, (UIntPtr)(uint)Math.Max(1, x.Value.Length)), p = GlobalLock(h);
        if (p == IntPtr.Zero) continue;
        Marshal.Copy(x.Value, 0, p, x.Value.Length); GlobalUnlock(h);
        if (SetClipboardData(x.Key, h) == IntPtr.Zero) GlobalFree(h);
      }
    } finally { CloseClipboard(); }
  }
  public static void PutText(string s) { Dictionary<uint, byte[]> d = new Dictionary<uint, byte[]>(); d[TEXT] = Encoding.Unicode.GetBytes(s + "\0"); Put(d); }
  public static string Text() { byte[] b; return Save(TEXT).TryGetValue(TEXT, out b) ? Encoding.Unicode.GetString(b).Split('\0')[0] : ""; }
}

// ---------- the keyboard hook, and typing on the user's behalf ----------
public static class Keyboard {
  delegate IntPtr Proc(int n, IntPtr w, IntPtr l);
  [StructLayout(LayoutKind.Sequential)] struct MSG { public IntPtr h; public uint m; public IntPtr w, l; public uint t; public int x, y; }
  [DllImport("user32.dll")] static extern IntPtr SetWindowsHookEx(int id, Proc p, IntPtr module, uint thread);
  [DllImport("user32.dll")] static extern IntPtr CallNextHookEx(IntPtr h, int n, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern int GetMessage(out MSG m, IntPtr h, uint a, uint b);
  [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr GetModuleHandle(string n);
  const uint MINE = 0x50554444; // marks our own key presses so the hook ignores them
  static Proc proc; static IntPtr hook; static long last;
  static readonly HashSet<int> keys = new HashSet<int>(), down = new HashSet<int>(), swallowed = new HashSet<int>();
  public struct Move { public bool Down; public long At; }
  // Presses and releases of the talk key, with their times. A queue, so a quick tap is not missed while a recording is being saved.
  public static readonly BlockingCollection<Move> Moves = new BlockingCollection<Move>();
  public static readonly Stopwatch Clock = Stopwatch.StartNew(); // not TickCount, which turns negative after 25 days
  static bool held; static volatile bool ready;
  public static long IdleMs() { return Clock.ElapsedMilliseconds - Interlocked.Read(ref last); }
  static void Track() { bool now = down.IsSupersetOf(keys); if (now != held) { held = now; Moves.Add(new Move { Down = now, At = Clock.ElapsedMilliseconds }); } }
  public static void Reset() { lock (keys) { down.Clear(); swallowed.Clear(); Track(); } }
  static bool IsModifier(int v) { return (v >= 0xA0 && v <= 0xA5) || v == 0x5B || v == 0x5C; }

  static IntPtr OnKey(int n, IntPtr w, IntPtr l) {
    try {
      int vk = Marshal.ReadInt32(l), msg = (int)w;
      if (n >= 0 && keys.Contains(vk) && (uint)Marshal.ReadIntPtr(l, 16).ToInt64() != MINE) {
        bool swallow = false;
        lock (keys) {
          if (msg == 0x100 || msg == 0x104) {
            Interlocked.Exchange(ref last, Clock.ElapsedMilliseconds); down.Add(vk);
            // Modifiers still work as usual. A normal talk key does not type.
            if (!IsModifier(vk) && down.IsSupersetOf(keys)) { swallowed.Add(vk); swallow = true; }
          } else { down.Remove(vk); swallow = swallowed.Remove(vk); }
          Track();
        }
        if (swallow) return (IntPtr)1;
      }
    } catch (Exception) {}
    return CallNextHookEx(hook, n, w, l);
  }
  public static bool Watch(int[] codes) {
    keys.UnionWith(codes);
    ManualResetEvent set = new ManualResetEvent(false);
    Thread t = new Thread(delegate() {
      proc = OnKey; hook = SetWindowsHookEx(13, proc, GetModuleHandle(Process.GetCurrentProcess().MainModule.ModuleName), 0); ready = hook != IntPtr.Zero; set.Set();
      MSG m; while (GetMessage(out m, IntPtr.Zero, 0, 0) > 0) {}
    });
    t.IsBackground = true; t.Start(); set.WaitOne(2000);
    return ready;
  }

  static void Press(byte vk, bool ctrl) {
    UIntPtr mine = new UIntPtr(MINE);
    if (ctrl) keybd_event(0x11, 0, 0, mine);
    keybd_event(vk, 0, 0, mine); keybd_event(vk, 0, 2, mine);
    if (ctrl) keybd_event(0x11, 0, 2, mine);
  }
  static Dictionary<uint, byte[]> borrowed; static uint ours; // what the user had copied, and the clipboard as we left it
  static void Paste(bool enter, string text) {
    if (text.Length > 0) { borrowed = Clip.Save(); Clip.PutText(text); ours = Clip.Version(); Thread.Sleep(30); Press(0x56, true); }
    if (enter) { Thread.Sleep(60); Press(0x0D, false); }
  }
  // Apps read the clipboard a moment after Ctrl+V, and nothing says when. Too early would paste the user's old copy.
  static void GiveBack() {
    if (borrowed == null) return;
    Thread.Sleep(1000);
    try { if (Clip.Version() == ours) Clip.Put(borrowed); } catch (Exception) {} finally { borrowed = null; } // unless they copied something since
  }
  static string Copy() {
    Dictionary<uint, byte[]> old = Clip.Save();
    Clip.Put(new Dictionary<uint, byte[]>());
    try {
      uint before = Clip.Version();
      Press(0x43, true);
      for (int i = 0; i < 40 && Clip.Version() == before; i++) Thread.Sleep(20); // some apps are slow to copy
      return Clip.Text();
    } finally { Clip.Put(old); }
  }
  static string Answer(string line) {
    string[] ask = line.Split(' ');
    if (ask[0] == "paste") { Paste(ask[1] == "1", Encoding.UTF8.GetString(Convert.FromBase64String(ask[2]))); return ""; }
    if (ask[0] == "copy") return Copy();
    if (ask[0] == "mics") return string.Join("\n", Recorder.Mics());
    throw new Exception("unknown request");
  }
  public static void Serve() {
    Thread t = new Thread(delegate() {
      string line;
      while ((line = Console.In.ReadLine()) != null) {
        try { Console.WriteLine("ok " + Convert.ToBase64String(Encoding.UTF8.GetBytes(Answer(line)))); }
        catch (Exception e) { Console.WriteLine("err " + e.Message.Replace('\r', ' ').Replace('\n', ' ')); }
        GiveBack(); // after answering, so nobody waits for it
      }
      Environment.Exit(0); // the app closed our input, or crashed: never strand a keyboard hook
    });
    t.IsBackground = true; t.Start();
  }
}

// ---------- hold, double-tap, release ----------
static class Program {
  static bool recording, locked;
  static void Say(string line) { Console.WriteLine(line); }
  static void Finish(string path, string mic) { Recorder.Save(path); recording = locked = false; Say("saved"); Recorder.Open(mic); }

  static void Main(string[] args) {
    string path = args[1], mic = args[2];
    Keyboard.Serve();
    if (!Recorder.Open(mic)) Say("warn Your microphone is not connected. Using the default one.");
    if (!Keyboard.Watch(Array.ConvertAll(args[0].Split(','), int.Parse))) Environment.Exit(1);
    Say("ready");

    long pressed = 0, lastTap = -1000; int tick = 0; Keyboard.Move key;
    while (true) {
      if (Keyboard.Moves.TryTake(out key, recording ? 15 : Timeout.Infinite)) { // asleep until the talk key moves
        if (key.Down && recording) locked = false;                             // a press while locked: its release will stop
        else if (key.Down) { Recorder.Start(); Meter.Reset(); recording = true; pressed = key.At; Say("down"); }
        else if (recording) {
          bool isTap = key.At - pressed < 300;
          if (isTap && key.At - lastTap < 700) { locked = true; lastTap = -1000; Say("locked"); } // double-tap: hands-free
          else { if (isTap) lastTap = key.At; Finish(path, mic); }
        }
      }
      else if (locked && Keyboard.Clock.ElapsedMilliseconds - pressed > 600000) Finish(path, mic); // ten minutes is plenty
      // Windows repeats a held key. If the repeats stop, we missed the release (the lock screen does this).
      else if (!locked && Keyboard.IdleMs() > 2500) Keyboard.Reset();

      if (recording && ++tick % 2 == 0) Say("level " + Math.Min(1, Math.Sqrt(Meter.Peak()) * 1.5).ToString("0.00", CultureInfo.InvariantCulture));
    }
  }
}
