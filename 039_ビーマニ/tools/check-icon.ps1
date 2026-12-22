# Run from the 039 project directory after publishing win-x64.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.IO;
using System.Drawing;
using System.Linq;
using System.Runtime.InteropServices;
public static class LabIconTest {
    delegate bool EnumName(IntPtr m,IntPtr type,IntPtr name,IntPtr user);
    [DllImport("kernel32",CharSet=CharSet.Unicode)] static extern IntPtr LoadLibraryEx(string file,IntPtr zero,int flags);
    [DllImport("kernel32")] static extern bool FreeLibrary(IntPtr m);
    [DllImport("kernel32",CharSet=CharSet.Unicode)] static extern bool EnumResourceNames(IntPtr m,IntPtr type,EnumName action,IntPtr data);
    [DllImport("kernel32",CharSet=CharSet.Unicode)] static extern IntPtr FindResource(IntPtr m,IntPtr name,IntPtr type);
    [DllImport("kernel32")] static extern int SizeofResource(IntPtr m,IntPtr info);
    [DllImport("kernel32")] static extern IntPtr LoadResource(IntPtr m,IntPtr info);
    [DllImport("kernel32")] static extern IntPtr LockResource(IntPtr r);
    [DllImport("user32", CharSet=CharSet.Unicode)] static extern uint PrivateExtractIcons(string path,int index,int w,int h,out IntPtr icon,out uint id,int n,int flags);
    [DllImport("user32")] static extern bool DestroyIcon(IntPtr icon);
    static byte[] Data(IntPtr m,IntPtr name,int kind) {
        IntPtr info=FindResource(m,name,(IntPtr)kind);
        var bytes=new byte[SizeofResource(m,info)];
        Marshal.Copy(LockResource(LoadResource(m,info)),bytes,0,bytes.Length);
        return bytes;
    }
    public static void Check(string path,string source) {
        var ico=File.ReadAllBytes(source);
        var module=LoadLibraryEx(path,IntPtr.Zero,2);
        if(module==IntPtr.Zero) throw new IOException(path);
        try {
            byte[] group=null;
            EnumResourceNames(module,(IntPtr)14,delegate(IntPtr m,IntPtr type,IntPtr name,IntPtr u) {
                group=Data(m,name,14);return false;
            },IntPtr.Zero);
            int[] sizes={16,24,32,48,64,128,256};
            if(group==null || BitConverter.ToUInt16(group,4)!=sizes.Length) throw new Exception("Invalid icon group");
            for(int i=0;i<sizes.Length;i++) {
                int a=6+i*14,b=6+i*16,s=sizes[i];
                var png=Data(module,(IntPtr)BitConverter.ToUInt16(group,a+12),3);
                if(group[a]!=s%256 || group[a+1]!=s%256 || BitConverter.ToUInt16(group,a+6)!=32 ||
                   png[24]!=8 || png[25]!=6 || !png.SequenceEqual(ico.Skip(BitConverter.ToInt32(ico,b+12)).Take(BitConverter.ToInt32(ico,b+8))))
                    throw new Exception("Bad resource at "+s);
            }
        } finally {FreeLibrary(module);}
    }
    public static void Render(string path,string export) {
        using(var image=new Bitmap(420,210))
        using(var g=Graphics.FromImage(image))
        using(var font=new Font("Segoe UI",11)) {
            g.Clear(Color.FromArgb(231,238,248));
            for(int i=0;i<3;i++) {
                g.DrawString((100+i*25)+" %",font,Brushes.MidnightBlue,28,24+i*64);
                for(int j=1;j<=2;j++) {
                    int size=(16+4*i)*j;
                    IntPtr handle;uint id;
                    if(PrivateExtractIcons(path,0,size,size,out handle,out id,1,0)!=1 || handle==IntPtr.Zero)
                        throw new Exception("Extraction failed");
                    try {
                        using(var icon=Icon.FromHandle(handle)) {
                            if(icon.Width!=size || icon.Height!=size) throw new Exception("Size mismatch");
                            g.DrawIcon(icon,140*j-size/2,34+i*64-size/2);
                            g.DrawString(size+" px",font,Brushes.MidnightBlue,140*j+32,24+i*64);
                        }
                    } finally {DestroyIcon(handle);}
                }
            }
            image.Save(export,System.Drawing.Imaging.ImageFormat.Png);
        }
    }
}
'@
$ico=(Resolve-Path editor/WinForms/Assets/RhythmAudioLab.ico).Path
$exe=(Resolve-Path editor/publish/win-x64/RhythmAudioLab.Editor.exe).Path
$release=(Resolve-Path editor/WinForms/bin/Release/net10.0-windows/RhythmAudioLab.Editor.exe).Path
foreach($file in @($release,$exe)) {
    [LabIconTest]::Check($file,$ico)
    Write-Output "PASS native 16/24/32/48/64/128/256 RGBA32 matching ICO bytes in $file"
}
[LabIconTest]::Render($exe,(Join-Path $PWD 'reports/v0.9.4.7/dpi.png'))
Write-Output 'PASS Windows icon extraction 16/20/24 and 32/40/48 px'
$shortcut=(New-Object -ComObject WScript.Shell).CreateShortcut((Resolve-Path 'editor/publish/RHYTHM AUDIO LAB (win-x64).lnk').Path)
if($shortcut.TargetPath -ne $exe -or $shortcut.IconLocation -notlike "$exe,*0") { throw 'Unexpected shortcut' }
Write-Output "PASS shortcut $($shortcut.IconLocation)"
